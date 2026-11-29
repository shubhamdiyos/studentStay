import type { Property, PropertyCardData } from './types';
import type { RankedProperty } from './ranking';
import { formatMoney } from './currency';
import { getHub } from './hubs';

export { formatMoney };

export const FAVORITES_KEY = 'favoriteProperties';
export const COMPARE_KEY = 'compareProperties';
export const MAX_COMPARE = 3;

/** Map a dataset property (optionally with its ranking result) to the
 *  shape PropertyCard renders. One mapper for every surface — home,
 *  favourites, compare, similar stays — so cards can never drift apart. */
export function toCardData(p: Property, ranked?: RankedProperty): PropertyCardData {
  let hint = 'property photo';
  if (p.type === 'PG' || p.type === 'Hostel') hint = 'hostel building';
  else if (p.type === 'Apartment') hint = p.title.toLowerCase().includes('studio') ? 'studio apartment' : 'apartment building';
  else if (p.type === 'Room') hint = 'room interior';
  else if (p.type === 'House') hint = 'house exterior';

  return {
    id: p.id,
    title: p.title,
    description: p.description,
    amenities: p.amenities,
    price: p.price,
    locationText: p.location.address,
    imageUrl: p.photos[0],
    imageHint: hint,
    type: p.type,
    gender: p.gender,
    occupancy: p.occupancy,
    furnishing: p.furnishing,
    distanceKm: p.distanceToCampusKm,
    hubId: p.hubId,
    currency: getHub(p.hubId).currency,
    locale: getHub(p.hubId).locale,
    nearestTransit: p.nearestTransit ?? null,
    verified: p.verified,
    rating: p.rating,
    reviewsCount: p.reviewsCount,
    matchScore: ranked ? Math.round(ranked.score * 100) : undefined,
    scoreBreakdown: ranked?.breakdown,
    aiHighlights: p.aiHighlights,
    isAiPowered: p.isAiPowered,
  };
}

/** Legacy name kept for existing callers: formats through the
 *  currency-aware formatter (INR / en-IN defaults — the launch
 *  market). New code should call formatMoney with the hub's
 *  currency + locale. */
export function formatINR(n: number): string {
  return formatMoney(n, 'INR', 'en-IN');
}

/** Format a price in the currency of the given hub. */
export function formatHubMoney(n: number, hubId?: string): string {
  const hub = getHub(hubId);
  return formatMoney(n, hub.currency, hub.locale);
}

/* ------------------------------------------------------------------ */
/* Geo helpers — the campus gate is the fixed reference point for     */
/* every distance on the platform. CAMPUS_GATE must match `CAMPUS`    */
/* in src/lib/mock-data.ts (28.4733, 77.4822, Sharda main gate).      */
/* ------------------------------------------------------------------ */

export const CAMPUS_GATE = { lat: 28.4733, lng: 77.4822 };

/** Haversine distance in kilometres, rounded to 2 d.p. — the same
 *  formula the seed dataset was built with. */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(s)) * 100) / 100;
}

export function distanceFromCampusKm(lat: number, lng: number): number {
  return haversineKm(CAMPUS_GATE, { lat, lng });
}

const GEOHASH_BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

/** Standard base32 geohash, precision 9 — matches scripts/import-seed.ts. */
export function encodeGeohash(lat: number, lng: number, precision = 9): string {
  let latRange: [number, number] = [-90, 90];
  let lngRange: [number, number] = [-180, 180];
  let hash = '';
  let bit = 0;
  let ch = 0;
  let even = true;
  while (hash.length < precision) {
    const range = even ? lngRange : latRange;
    const value = even ? lng : lat;
    const mid = (range[0] + range[1]) / 2;
    if (value >= mid) {
      ch = (ch << 1) | 1;
      range[0] = mid;
    } else {
      ch = ch << 1;
      range[1] = mid;
    }
    even = !even;
    bit += 1;
    if (bit === 5) {
      hash += GEOHASH_BASE32[ch];
      bit = 0;
      ch = 0;
    }
  }
  return hash;
}

/* localStorage id-list helpers (favourites / compare tray). The manual
 * StorageEvent dispatch keeps other mounted components in sync within
 * the same tab, matching the behaviour the original card relied on. */
export function readIdList(key: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(x => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function writeIdList(key: string, ids: string[]): void {
  if (typeof window === 'undefined') return;
  const oldValue = localStorage.getItem(key);
  localStorage.setItem(key, JSON.stringify(ids));
  window.dispatchEvent(
    new StorageEvent('storage', { key, newValue: JSON.stringify(ids), oldValue, storageArea: localStorage }),
  );
}
