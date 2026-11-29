/**
 * StudentStay ranking engine (v2).
 *
 * A deterministic, fully explainable hybrid ranker. It replaces the previous
 * "random match score" approach: every score shown in the UI is computed
 * from listing attributes and the seeker's criteria, and every component of
 * the score is exposed in a `ScoreBreakdown` so the UI (and a reviewer) can
 * see *why* a listing ranked where it did.
 *
 * Pipeline:
 *   1. Hard constraints — a listing is either eligible or not:
 *      budget ceiling, gender policy, property type, maximum distance,
 *      required amenities, verified-only.
 *   2. Weighted soft score over the survivors, in [0, 1]:
 *        score = W_BUDGET   · budgetFit
 *              + W_DISTANCE · distanceScore
 *              + W_AMENITY  · amenityOverlap
 *              + W_RATING   · bayesianRating
 *              + W_VERIFIED · verifiedBoost
 *
 * The engine has no dependency on any external service or API key, which is
 * what makes the offline evaluation in scripts/evaluate.ts reproducible.
 * The optional Genkit/Gemini layer (src/ai) may *rephrase* a query into the
 * criteria below, but ranking itself always happens here.
 */

import type {
  FurnishingStatus,
  GenderPolicy,
  Property,
  PropertyType,
  ScoreBreakdown,
} from './types';

/* ------------------------------------------------------------------ */
/* Weights — named constants, tuned on the evaluation harness.         */
/* See docs/EVALUATION.md for the measured effect of this weighting.   */
/* ------------------------------------------------------------------ */

/** How much of the score comes from fitting the seeker's budget. */
export const W_BUDGET = 0.3;
/** How much comes from closeness to campus (exponential decay). */
export const W_DISTANCE = 0.25;
/** How much comes from overlap with the seeker's wanted amenities. */
export const W_AMENITY = 0.2;
/** How much comes from the Bayesian-averaged resident rating. */
export const W_RATING = 0.15;
/** How much comes from the listing being physically verified. */
export const W_VERIFIED = 0.1;

/** Distance decay constant (km): score = exp(-d / DISTANCE_DECAY_KM). */
export const DISTANCE_DECAY_KM = 2.0;
/** Bayesian prior strength: a listing needs ~this many ratings before its
 *  own mean dominates the dataset mean. */
export const RATING_PRIOR_COUNT = 10;

export interface RankCriteria {
  /** Hard ceiling, INR/month. Listings above it are excluded. */
  budgetMax?: number;
  /** Hard filter on property types. Empty/undefined = any. */
  types?: PropertyType[];
  /** The seeker's gender requirement. A 'Girls' seeker matches 'Girls' and
   *  'Co-ed' listings; a 'Co-ed' seeker matches everything. */
  gender?: GenderPolicy;
  /** Hard: listing must offer every one of these amenities. */
  requiredAmenities?: string[];
  /** Soft: fraction of these amenities offered feeds the score. */
  preferredAmenities?: string[];
  /** Hard maximum distance from campus, km. */
  maxDistanceKm?: number;
  /** Hard: only physically verified listings. */
  verifiedOnly?: boolean;
}

export interface RankedProperty {
  property: Property;
  /** Weighted score in [0, 1]; the UI presents it as a 0–100 match. */
  score: number;
  breakdown: ScoreBreakdown;
}

/* ------------------------------------------------------------------ */
/* Hard constraints                                                    */
/* ------------------------------------------------------------------ */

export function passesHardConstraints(p: Property, c: RankCriteria): boolean {
  if (c.budgetMax !== undefined && p.price > c.budgetMax) return false;
  if (c.types && c.types.length > 0 && !c.types.includes(p.type)) return false;
  if (c.gender && c.gender !== 'Co-ed' && p.gender !== c.gender && p.gender !== 'Co-ed') return false;
  if (c.maxDistanceKm !== undefined && p.distanceToCampusKm > c.maxDistanceKm) return false;
  if (c.verifiedOnly && !p.verified) return false;
  if (c.requiredAmenities && c.requiredAmenities.length > 0) {
    const offered = new Set(p.amenities);
    if (!c.requiredAmenities.every(a => offered.has(a))) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* Soft score components, each in [0, 1]                               */
/* ------------------------------------------------------------------ */

/** Cheaper within budget scores higher, but any in-budget listing keeps at
 *  least half credit — being affordable matters more than being cheapest.
 *  Neutral 0.5 when the seeker gave no budget. */
export function budgetFit(p: Property, c: RankCriteria): number {
  if (c.budgetMax === undefined) return 0.5;
  return 0.5 + 0.5 * (1 - p.price / c.budgetMax);
}

/** Exponential decay with distance: ~0.61 at 1 km, ~0.37 at 2 km. */
export function distanceScore(p: Property): number {
  return Math.exp(-p.distanceToCampusKm / DISTANCE_DECAY_KM);
}

/** Fraction of wanted amenities the listing offers. Neutral 0.5 when the
 *  seeker named none, so the factor neither helps nor hurts. */
export function amenityOverlap(p: Property, c: RankCriteria): number {
  const wanted = c.preferredAmenities;
  if (!wanted || wanted.length === 0) return 0.5;
  const offered = new Set(p.amenities);
  const hits = wanted.filter(a => offered.has(a)).length;
  return hits / wanted.length;
}

/** Bayesian average rating, normalised to [0, 1]:
 *    (v/(v+m))·R + (m/(v+m))·C
 *  where v = reviewsCount, R = listing rating, m = RATING_PRIOR_COUNT and
 *  C = dataset mean rating. A 4.9 from 3 reviews ranks below a 4.6 from 90. */
export function bayesianRating(p: Property, datasetMeanRating: number): number {
  const v = p.reviewsCount;
  const m = RATING_PRIOR_COUNT;
  const bayes = (v / (v + m)) * p.rating + (m / (v + m)) * datasetMeanRating;
  return bayes / 5;
}

export function scoreProperty(
  p: Property,
  c: RankCriteria,
  datasetMeanRating: number,
): { score: number; breakdown: ScoreBreakdown } {
  const breakdown: ScoreBreakdown = {
    budgetFit: budgetFit(p, c),
    distance: distanceScore(p),
    amenityOverlap: amenityOverlap(p, c),
    rating: bayesianRating(p, datasetMeanRating),
    verifiedBoost: p.verified ? 1 : 0,
  };
  const score =
    W_BUDGET * breakdown.budgetFit +
    W_DISTANCE * breakdown.distance +
    W_AMENITY * breakdown.amenityOverlap +
    W_RATING * breakdown.rating +
    W_VERIFIED * breakdown.verifiedBoost;
  return { score, breakdown };
}

/** Filter by hard constraints, score the survivors, sort best first. */
export function rankProperties(
  properties: Property[],
  criteria: RankCriteria,
): RankedProperty[] {
  const mean =
    properties.length === 0
      ? 0
      : properties.reduce((sum, p) => sum + p.rating, 0) / properties.length;
  return properties
    .filter(p => passesHardConstraints(p, criteria))
    .map(p => ({ property: p, ...scoreProperty(p, criteria, mean) }))
    .sort((a, b) => b.score - a.score || a.property.price - b.property.price);
}

/* ------------------------------------------------------------------ */
/* Structured listing filters (the Advanced Filters panel)             */
/* ------------------------------------------------------------------ */

export type SortKey = 'recommended' | 'price-asc' | 'price-desc' | 'distance' | 'rating';

export interface ListingFilters {
  types: PropertyType[];
  budget: [number, number];
  occupancy: number | null; // exact sharing, null = any
  gender: GenderPolicy | null;
  furnishing: FurnishingStatus[];
  amenities: string[]; // required amenities
  maxDistanceKm: number | null;
  verifiedOnly: boolean;
  /** Near transit: nearest station within 1.5 km (Phase 4, generic
   *  across modes — metro / rail / brt). */
  nearTransit?: boolean;
  sort: SortKey;
}

export const DEFAULT_FILTERS: ListingFilters = {
  types: [],
  budget: [3000, 30000],
  occupancy: null,
  gender: null,
  furnishing: [],
  amenities: [],
  maxDistanceKm: null,
  verifiedOnly: false,
  sort: 'recommended',
};

export function filterListings(properties: Property[], f: ListingFilters): Property[] {
  const filtered = properties.filter(p => {
    if (f.types.length > 0 && !f.types.includes(p.type)) return false;
    if (p.price < f.budget[0] || p.price > f.budget[1]) return false;
    if (f.occupancy !== null && p.occupancy !== f.occupancy) return false;
    if (f.gender && f.gender !== 'Co-ed' && p.gender !== f.gender && p.gender !== 'Co-ed') return false;
    if (f.furnishing.length > 0 && !f.furnishing.includes(p.furnishing)) return false;
    if (f.maxDistanceKm !== null && p.distanceToCampusKm > f.maxDistanceKm) return false;
    if (f.nearTransit && !(p.nearestTransit && p.nearestTransit.distanceKm <= 1.5)) return false;
    if (f.verifiedOnly && !p.verified) return false;
    if (f.amenities.length > 0) {
      const offered = new Set(p.amenities);
      if (!f.amenities.every(a => offered.has(a))) return false;
    }
    return true;
  });

  switch (f.sort) {
    case 'price-asc':
      return [...filtered].sort((a, b) => a.price - b.price);
    case 'price-desc':
      return [...filtered].sort((a, b) => b.price - a.price);
    case 'distance':
      return [...filtered].sort((a, b) => a.distanceToCampusKm - b.distanceToCampusKm);
    case 'rating':
      return [...filtered].sort((a, b) => b.rating - a.rating || b.reviewsCount - a.reviewsCount);
    case 'recommended':
    default:
      // "Recommended" = the ranking engine with the filter state expressed
      // as criteria, so the two surfaces can never disagree.
      return rankProperties(filtered, {
        budgetMax: f.budget[1],
        preferredAmenities: f.amenities,
      }).map(r => r.property);
  }
}

/* ------------------------------------------------------------------ */
/* Deterministic natural-language query parsing                        */
/* ------------------------------------------------------------------ */

const AMENITY_KEYWORDS: Record<string, string[]> = {
  wifi: ['wifi', 'wi-fi', 'internet'],
  ac: ['ac', 'a/c', 'air conditioning', 'air-conditioned'],
  food: ['food', 'meals', 'mess', 'tiffin'],
  laundry: ['laundry', 'washing'],
  'power backup': ['power backup', 'inverter', 'generator'],
  housekeeping: ['housekeeping', 'cleaning', 'maid'],
  gym: ['gym', 'fitness'],
  parking: ['parking'],
  'attached bathroom': ['attached bathroom', 'attached bath', 'ensuite'],
  kitchen: ['kitchen', 'cooking'],
  'study desk': ['study desk', 'study table', 'study'],
  cctv: ['cctv', 'security', 'safe'],
  'hot water': ['hot water', 'geyser'],
  tv: ['tv', 'television'],
  balcony: ['balcony'],
  fridge: ['fridge', 'refrigerator'],
};

const TYPE_KEYWORDS: Record<string, PropertyType> = {
  pg: 'PG',
  hostel: 'Hostel',
  studio: 'Apartment',
  flat: 'Apartment',
  apartment: 'Apartment',
  bhk: 'Apartment',
  room: 'Room',
  house: 'House',
};

/**
 * Parse a free-text student query ("quiet girls PG under 8000 with laundry
 * near campus") into structured RankCriteria — deterministically, with no
 * model call. This is the always-available interpretation layer; the
 * optional Gemini flow can only ever *add* nuance on top of it.
 */
export function parseNaturalQuery(query: string): RankCriteria {
  const q = ` ${query.toLowerCase()} `;
  const criteria: RankCriteria = {};

  // Budget: "under 8000", "below ₹10,000", "under 8k", "budget of 9000"
  const budgetMatch =
    q.match(/(?:under|below|less than|max|budget(?: of)?|within)\s*₹?\s*(\d[\d,]*(?:\.\d+)?)\s*(k)?/) ||
    q.match(/₹\s*(\d[\d,]*(?:\.\d+)?)\s*(k)?/);
  if (budgetMatch) {
    let value = parseFloat(budgetMatch[1].replace(/,/g, ''));
    if (budgetMatch[2] === 'k' || value < 100) value *= 1000;
    if (value >= 1000) criteria.budgetMax = Math.round(value);
  }

  // Distance: "within 2 km", or the qualitative "near campus"
  const distMatch = q.match(/within\s*(\d+(?:\.\d+)?)\s*km/);
  if (distMatch) criteria.maxDistanceKm = parseFloat(distMatch[1]);
  else if (q.includes('near campus') || q.includes('near the campus') || q.includes('walking distance')) {
    criteria.maxDistanceKm = 1.5;
  }

  // Gender
  if (/\b(girls?|female|women|ladies)\b/.test(q)) criteria.gender = 'Girls';
  else if (/\b(boys?|male|men|gents)\b/.test(q)) criteria.gender = 'Boys';
  else if (/\bco-?ed\b/.test(q)) criteria.gender = 'Co-ed';

  // Property type
  for (const [keyword, type] of Object.entries(TYPE_KEYWORDS)) {
    if (new RegExp(`\\b${keyword}\\b`).test(q)) {
      criteria.types = [type];
      break;
    }
  }

  // Amenities → soft preferences (ranked, not hard-filtered, so a query
  // like "with laundry and AC" still returns close misses ranked lower).
  const preferred: string[] = [];
  for (const [amenity, keywords] of Object.entries(AMENITY_KEYWORDS)) {
    if (keywords.some(k => q.includes(k))) preferred.push(amenity);
  }
  if (preferred.length > 0) criteria.preferredAmenities = preferred;

  if (q.includes('verified')) criteria.verifiedOnly = true;

  return criteria;
}
