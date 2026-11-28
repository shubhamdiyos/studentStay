import type { Property, PropertyCardData } from './types';
import type { RankedProperty } from './ranking';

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
    verified: p.verified,
    rating: p.rating,
    reviewsCount: p.reviewsCount,
    matchScore: ranked ? Math.round(ranked.score * 100) : undefined,
    scoreBreakdown: ranked?.breakdown,
    aiHighlights: p.aiHighlights,
    isAiPowered: p.isAiPowered,
  };
}

export function formatINR(n: number): string {
  return `₹${n.toLocaleString('en-IN')}`;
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
