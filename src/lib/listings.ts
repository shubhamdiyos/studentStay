/**
 * The listings data layer — the one place the UI reads stays from.
 *
 * Two modes, switched by `isFirebaseConfigured`:
 *
 * - Demo mode (no Firebase project configured): reads return the bundled
 *   seed dataset (`src/lib/mock-data.ts`) — exactly the behaviour the
 *   site has always had, and what the offline evaluation harness uses.
 *
 * - Live mode: the client fetches `/api/catalogue`, a route handler that
 *   reads the published listings from Firestore behind the Next.js Data
 *   Cache (tag `listings`, one-hour backstop revalidation —
 *   docs/ARCHITECTURE_V2.md §6.3). Filtering, sorting and ranking still
 *   run client-side over that payload with the published ranking engine,
 *   in both modes. Any failure of the live fetch falls back to the seed
 *   dataset so the board never renders empty because the backend hiccuped.
 *
 * Reviews live in a subcollection (`listings/{id}/reviews`), so they are
 * fetched separately per listing, cached 300 s server-side (§6.3).
 */

import { isFirebaseConfigured } from './firebase/config';
import { mockProperties } from './mock-data';
import { hubForArea, DEFAULT_HUB_SLUG } from './hubs';
import { nearestTransit } from './transit';
import type { Property, PropertyReview } from './types';

/** Enrich a UI property with its hub + nearest transit station,
 *  computed at read time (Phase 4). Distances stay in km. */
export function enrichProperty(p: Property): Property {
  const hubId = p.hubId ?? hubForArea(p.area ?? p.location.address.split(',')[0]).slug;
  const near = nearestTransit(p.location, hubId);
  return {
    ...p,
    hubId,
    area: p.area ?? p.location.address.split(',')[0].trim(),
    nearestTransit: near
      ? { name: near.station.name, line: near.station.line, mode: near.station.mode, distanceKm: near.distanceKm }
      : null,
  };
}

/* ------------------------------------------------------------------ */
/* Firestore document → UI model                                     */
/* ------------------------------------------------------------------ */

/** The `listings/{id}` document shape (ARCHITECTURE_V2 §5.1), plus two
 *  denormalised host fields the detail page needs (`hostRole`,
 *  `hostSince`) that the architecture table folds into the host copy. */
export interface ListingDoc {
  hostId: string;
  status: string;
  title: string;
  description: string;
  type: Property['type'];
  gender: Property['gender'];
  furnishing: Property['furnishing'];
  occupancy: number;
  price: number;
  deposit?: number;
  billsIncluded?: boolean;
  bedsAvailable?: number;
  moveInFrom?: string;
  amenities: string[];
  area: string;
  hubId?: string;
  location: { lat: number; lng: number; geohash?: string };
  distanceKm: number;
  photos: string[];
  hostDisplayName: string;
  hostAvatarUrl?: string;
  hostRole?: string;
  hostSince?: number;
  ratingAvg: number;
  ratingCount: number;
  ratingSum?: number;
  verified: boolean;
  /** Firestore Timestamp or ISO string, normalised by the mapper. */
  verifiedAt?: string | { toDate: () => Date } | null;
  reportCount?: number;
  rejectionReason?: string;
}

export function listingDocToProperty(id: string, d: ListingDoc): Property {
  const hubId = d.hubId ?? hubForArea(d.area).slug ?? DEFAULT_HUB_SLUG;
  const near = nearestTransit(d.location, hubId);
  return {
    id,
    hubId,
    area: d.area,
    nearestTransit: near
      ? { name: near.station.name, line: near.station.line, mode: near.station.mode, distanceKm: near.distanceKm }
      : null,
    title: d.title,
    description: d.description,
    photos: d.photos ?? [],
    amenities: d.amenities ?? [],
    price: d.price,
    // The public document stores only the area; the precise address lives
    // in listings/{id}/private/details and never reaches this payload.
    location: {
      address: `${d.area}, Greater Noida`,
      lat: d.location.lat,
      lng: d.location.lng,
    },
    type: d.type,
    occupancy: d.occupancy,
    gender: d.gender,
    furnishing: d.furnishing,
    distanceToCampusKm: d.distanceKm,
    deposit: d.deposit,
    billsIncluded: d.billsIncluded,
    bedsAvailable: d.bedsAvailable,
    moveInFrom: d.moveInFrom,
    verified: d.verified ?? false,
    verifiedAt:
      typeof d.verifiedAt === 'string'
        ? d.verifiedAt
        : d.verifiedAt && typeof d.verifiedAt === 'object'
          ? d.verifiedAt.toDate().toISOString()
          : undefined,
    rating: d.ratingAvg ?? 0,
    reviewsCount: d.ratingCount ?? 0,
    reviews: [],
    host: {
      name: d.hostDisplayName ?? 'StudentStay host',
      role: d.hostRole ?? 'Host',
      since: d.hostSince ?? new Date().getFullYear(),
    },
  };
}

/** The `listings/{id}/reviews/{authorUid}` document shape (§5.1). */
export interface ReviewDoc {
  authorName: string;
  programme?: string;
  rating: number;
  text: string;
  /** ISO timestamp string by the time it reaches the client. */
  createdAt?: string | null;
}

export function reviewDocToPropertyReview(d: ReviewDoc): PropertyReview {
  return {
    author: d.authorName,
    program: d.programme ?? '',
    rating: d.rating,
    // The UI displays review dates at month precision (yyyy-mm).
    date: d.createdAt ? d.createdAt.slice(0, 7) : '',
    text: d.text,
  };
}

/* ------------------------------------------------------------------ */
/* Client service                                                    */
/* ------------------------------------------------------------------ */

let cataloguePromise: Promise<Property[]> | null = null;

/** The published catalogue. Demo mode: the seed dataset, synchronously
 *  resolved. Live mode: one shared fetch of the cached API payload. */
export function getCatalogue(): Promise<Property[]> {
  if (!isFirebaseConfigured) return Promise.resolve(mockProperties.map(enrichProperty));
  cataloguePromise ??= fetch('/api/catalogue')
    .then(async res => {
      if (!res.ok) throw new Error(`catalogue ${res.status}`);
      const data = (await res.json()) as { listings?: Property[] };
      if (!Array.isArray(data.listings)) throw new Error('catalogue shape');
      return data.listings;
    })
    .catch(() => mockProperties.map(enrichProperty));
  return cataloguePromise;
}

export async function getListing(id: string): Promise<Property | null> {
  const catalogue = await getCatalogue();
  return catalogue.find(p => p.id === id) ?? null;
}

/** Published reviews for one listing. Demo mode: the reviews embedded in
 *  the seed dataset. Live mode: the reviews API route (300 s cache). */
export async function getListingReviews(id: string): Promise<PropertyReview[]> {
  if (!isFirebaseConfigured) {
    return mockProperties.find(p => p.id === id)?.reviews ?? [];
  }
  try {
    const res = await fetch(`/api/catalogue/${encodeURIComponent(id)}/reviews`);
    if (!res.ok) return [];
    const data = (await res.json()) as { reviews?: PropertyReview[] };
    return Array.isArray(data.reviews) ? data.reviews : [];
  } catch {
    return [];
  }
}
