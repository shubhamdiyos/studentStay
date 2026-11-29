/**
 * Core domain types for StudentStay.
 *
 * The `Property` model is the single source of truth consumed by the UI,
 * the deterministic ranking engine (src/lib/ranking.ts), the roommate
 * matcher (src/lib/roommate.ts) and the offline evaluation harness
 * (scripts/evaluate.ts).
 */

export interface PropertyLocation {
  address: string;
  lat: number;
  lng: number;
}

export type PropertyType = 'PG' | 'Apartment' | 'Room' | 'House' | 'Hostel';
export type GenderPolicy = 'Boys' | 'Girls' | 'Co-ed';
export type FurnishingStatus = 'Fully Furnished' | 'Semi Furnished' | 'Unfurnished';

export interface PropertyReview {
  author: string;
  program: string;
  rating: number; // 1..5
  date: string; // ISO yyyy-mm
  text: string;
}

export interface PropertyHost {
  name: string;
  role: string; // e.g. "PG owner", "Hostel warden", "Flat owner"
  since: number; // year they started hosting on StudentStay
}

export interface Property {
  id: string;
  title: string;
  description: string;
  photos: string[]; // URLs to images (seed data uses Unsplash source photos)
  amenities: string[]; // canonical lower-case amenity ids, see ALL_AMENITIES
  price: number; // INR per month
  location: PropertyLocation;
  type: PropertyType;
  occupancy: number; // students sharing the room / unit
  gender: GenderPolicy;
  furnishing: FurnishingStatus;
  /** Kilometres from the Sharda University main gate, derived from the
   *  coordinates with the haversine formula when the dataset is built. */
  distanceToCampusKm: number;
  /** Optional commercial / availability fields (Phase 2 host listings).
   *  The seed dataset does not carry them; host-created Firestore
   *  listings may. */
  deposit?: number; // INR, refundable security deposit
  billsIncluded?: boolean;
  bedsAvailable?: number;
  moveInFrom?: string; // ISO date (yyyy-mm-dd) or 'Immediate'
  verified: boolean; // physically verified by the StudentStay team
  /** When the physical verification happened (ISO date). Set by the
   *  admin verify action on live listings; carried by the seed
   *  dataset for verified listings. Absent when never verified. */
  verifiedAt?: string;
  rating: number; // mean resident rating, 0..5
  reviewsCount: number;
  /** Geography (Phase 4): the hub this listing belongs to and its
   *  public area name. Listings inherit currency/locale from the hub. */
  hubId?: string;
  area?: string;
  /** Nearest transit station, computed at read time in the data
   *  layer from the per-hub stations dataset (src/lib/transit.ts). */
  nearestTransit?: {
    name: string;
    line: string;
    mode: 'metro' | 'rail' | 'brt';
    distanceKm: number;
  } | null;
  reviews: PropertyReview[];
  host: PropertyHost;
  aiHighlights?: string[];
  isAiPowered?: boolean;
}

/** Per-factor explanation of a ranking score, each component in [0, 1]. */
export interface ScoreBreakdown {
  budgetFit: number;
  distance: number;
  amenityOverlap: number;
  rating: number;
  verifiedBoost: number;
}

// Data structure expected by PropertyCard component
export interface PropertyCardData {
  id: string;
  title: string;
  description: string;
  amenities: string[];
  price: number;
  locationText: string;
  imageUrl: string; // Can be a URL or a Base64 Data URI
  imageHint?: string; // For placeholder images
  type: PropertyType;
  gender: GenderPolicy;
  occupancy: number;
  furnishing: FurnishingStatus;
  distanceKm: number;
  verified: boolean;
  rating: number;
  reviewsCount: number;
  hubId?: string;
  currency?: string;
  locale?: string;
  nearestTransit?: Property['nearestTransit'];
  matchScore?: number; // Deterministic ranker score (0-100), see src/lib/ranking.ts
  scoreBreakdown?: ScoreBreakdown;
  aiHighlights?: string[]; // Highlights surfaced on the card
  isAiPowered?: boolean; // Flag for listings returned by the optional AI layer
}

/* ------------------------------------------------------------------ */
/* Roommate matching                                                   */
/* ------------------------------------------------------------------ */

export type SleepSchedule = 'Early riser' | 'Night owl' | 'Flexible';
export type FoodPreference = 'Vegetarian' | 'Eggetarian' | 'Non-vegetarian' | 'No preference';
export type StudyHabit = 'Library regular' | 'Quiet room' | 'Music on' | 'Group study';
export type CleanlinessLevel = 'Relaxed' | 'Moderate' | 'Spotless';
export type GuestsPolicy = 'No guests' | 'Occasional guests' | 'Guests welcome';

export interface RoommatePreferences {
  budgetMax: number; // INR per month
  sleepSchedule: SleepSchedule;
  foodPreference: FoodPreference;
  studyHabits: StudyHabit;
  cleanliness: CleanlinessLevel;
  guestsPolicy: GuestsPolicy;
}

export interface RoommateProfile {
  id: string;
  name: string;
  program: string; // e.g. "B.Tech CSE, 2nd year"
  gender: 'Male' | 'Female';
  avatarUrl: string;
  area: string; // neighbourhood they want to live in
  bio: string;
  preferences: RoommatePreferences;
}
