/**
 * Host listing management — the supply side of the marketplace
 * (docs/ARCHITECTURE_V2.md §4, IMPLEMENTATION_PLAN Phase 3).
 *
 * Every write goes straight to Firestore with the host's own token;
 * the security rules are the enforcement point for the lifecycle state
 * machine, the completeness guard and the field masks. This module's
 * job is the friendly layer on top: pre-validation with specific
 * messages, the architecture's creation budgets (3 new listings/day,
 * max 10 live drafts — §6.2), distance/geohash computation, and
 * translating rule denials into honest UI errors.
 *
 * Live mode only. In demo mode there is no database to write to; the
 * host dashboard says so plainly instead of faking a store.
 */

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  orderBy,
  Timestamp,
} from 'firebase/firestore';
import { db } from './firebase/config';
import type { User } from './firebase/auth';
import type { ListingDoc } from './listings';
import { consumeRateBudget, LISTING_CREATE_BUDGET } from './rate-limit';
import { distanceFromCampusKm, encodeGeohash, haversineKm } from './property-utils';
import { getHub, hubBySlug, DEFAULT_HUB_SLUG } from './hubs';

export type ListingStatus = 'draft' | 'pending_review' | 'published' | 'rejected' | 'suspended';

export const LISTING_STATUSES: ListingStatus[] = [
  'draft',
  'pending_review',
  'published',
  'rejected',
  'suspended',
];

export interface HostListing extends ListingDoc {
  id: string;
  status: ListingStatus;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface ListingFormValues {
  title: string;
  type: ListingDoc['type'];
  gender: ListingDoc['gender'];
  furnishing: ListingDoc['furnishing'];
  occupancy: number;
  price: number;
  deposit: number | null;
  billsIncluded: boolean;
  bedsAvailable: number | null;
  moveInFrom: string; // '' or yyyy-mm-dd or 'Immediate'
  hubId: string;
  area: string;
  lat: number;
  lng: number;
  description: string;
  amenities: string[];
  photos: string[];
}

export interface PrivateDetailsValues {
  addressLine: string;
  hostPhone: string;
  landmarkNotes: string;
}

/** Fields whose change pulls a published listing back into review
 *  (ARCHITECTURE_V2 §4). Mirrors `hostTransitionOk` in firestore.rules. */
const SUBSTANTIVE_KEYS = ['price', 'photos', 'location', 'type', 'occupancy'] as const;

function toDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
}

function docToHostListing(id: string, data: Record<string, unknown>): HostListing {
  const d = data as unknown as ListingDoc & {
    status?: string;
    createdAt?: unknown;
    updatedAt?: unknown;
  };
  return {
    ...(d as ListingDoc),
    id,
    status: (d.status as ListingStatus) ?? 'draft',
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

function friendlyWriteError(error: unknown, fallback: string): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  if (code === 'permission-denied') {
    return 'That change was refused by the platform rules. Check the listing is complete and in the right state, then try again.';
  }
  return fallback;
}

/* ------------------------------------------------------------------ */
/* Validation (mirrors the rules' shape + the review completeness    */
/* guard, so hosts hear about problems before the write, not after)  */
/* ------------------------------------------------------------------ */

export function validateListingValues(values: ListingFormValues, forSubmit: boolean): string[] {
  const errors: string[] = [];
  if (values.title.trim().length < 1 || values.title.trim().length > 90) {
    errors.push('Title must be between 1 and 90 characters.');
  }
  if (!Number.isFinite(values.price) || values.price < 500 || values.price > 100000) {
    errors.push('Rent must be between 500 and 100,000 per month (hub currency).');
  }
  if (!Number.isInteger(values.occupancy) || values.occupancy < 1 || values.occupancy > 20) {
    errors.push('Occupancy must be a whole number between 1 and 20.');
  }
  if (values.deposit !== null && (values.deposit < 0 || values.deposit > 500000)) {
    errors.push('Deposit must be between 0 and 500,000 (hub currency).');
  }
  if (values.bedsAvailable !== null && (!Number.isInteger(values.bedsAvailable) || values.bedsAvailable < 0 || values.bedsAvailable > 500)) {
    errors.push('Beds available must be a whole number between 0 and 500.');
  }
  if (values.area.trim().length < 1) errors.push('Area / locality is required.');
  if (!Number.isFinite(values.lat) || values.lat < -90 || values.lat > 90) {
    errors.push('Latitude must be between -90 and 90.');
  }
  if (!Number.isFinite(values.lng) || values.lng < -180 || values.lng > 180) {
    errors.push('Longitude must be between -180 and 180.');
  }
  if (values.description.length > 4000) errors.push('Description is too long (4,000 characters max).');
  if (values.photos.length > 10) errors.push('At most 10 photos per listing.');
  if (forSubmit) {
    if (values.photos.length < 3) errors.push('Add at least 3 photos before submitting for review.');
    if (values.description.trim().length < 50) {
      errors.push('Write a description of at least 50 characters before submitting for review.');
    }
    if (values.price <= 0) errors.push('Set a rent above 0 before submitting for review.');
  }
  return errors;
}

export function listingToFormValues(l: HostListing): ListingFormValues {
  return {
    title: l.title ?? '',
    type: l.type ?? 'PG',
    gender: l.gender ?? 'Co-ed',
    furnishing: l.furnishing ?? 'Semi Furnished',
    occupancy: l.occupancy ?? 1,
    price: l.price ?? 0,
    deposit: l.deposit ?? null,
    billsIncluded: l.billsIncluded ?? false,
    bedsAvailable: l.bedsAvailable ?? null,
    moveInFrom: l.moveInFrom ?? '',
    hubId: l.hubId ?? DEFAULT_HUB_SLUG,
    area: l.area ?? '',
    lat: l.location?.lat ?? 28.4733,
    lng: l.location?.lng ?? 77.4822,
    description: l.description ?? '',
    amenities: l.amenities ?? [],
    photos: l.photos ?? [],
  };
}

export function isSubstantiveChange(original: HostListing, values: ListingFormValues): boolean {
  const changed: Record<(typeof SUBSTANTIVE_KEYS)[number], boolean> = {
    price: values.price !== original.price,
    photos: JSON.stringify(values.photos) !== JSON.stringify(original.photos ?? []),
    location: values.lat !== original.location.lat || values.lng !== original.location.lng,
    type: values.type !== original.type,
    occupancy: values.occupancy !== original.occupancy,
  };
  return SUBSTANTIVE_KEYS.some(key => changed[key]);
}

/* ------------------------------------------------------------------ */
/* Reads                                                             */
/* ------------------------------------------------------------------ */

export async function fetchMyListings(uid: string): Promise<HostListing[]> {
  if (!db) return [];
  const snap = await getDocs(
    query(collection(db, 'listings'), where('hostId', '==', uid), orderBy('updatedAt', 'desc')),
  );
  return snap.docs.map(d => docToHostListing(d.id, d.data()));
}

export async function fetchHostListing(id: string): Promise<HostListing | null> {
  if (!db) return null;
  const snap = await getDoc(doc(db, 'listings', id));
  return snap.exists() ? docToHostListing(snap.id, snap.data()) : null;
}

export async function fetchPrivateDetails(listingId: string): Promise<PrivateDetailsValues> {
  const empty: PrivateDetailsValues = { addressLine: '', hostPhone: '', landmarkNotes: '' };
  if (!db) return empty;
  try {
    const snap = await getDoc(doc(db, 'listings', listingId, 'private', 'details'));
    if (!snap.exists()) return empty;
    const d = snap.data() as Partial<PrivateDetailsValues>;
    return {
      addressLine: d.addressLine ?? '',
      hostPhone: d.hostPhone ?? '',
      landmarkNotes: d.landmarkNotes ?? '',
    };
  } catch {
    return empty;
  }
}

/* ------------------------------------------------------------------ */
/* Writes                                                            */
/* ------------------------------------------------------------------ */

function formToDocFields(values: ListingFormValues): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    title: values.title.trim(),
    description: values.description,
    type: values.type,
    gender: values.gender,
    furnishing: values.furnishing,
    occupancy: values.occupancy,
    price: values.price,
    billsIncluded: values.billsIncluded,
    amenities: values.amenities,
    hubId: hubBySlug(values.hubId) ? values.hubId : DEFAULT_HUB_SLUG,
    area: values.area.trim(),
    location: {
      lat: values.lat,
      lng: values.lng,
      geohash: encodeGeohash(values.lat, values.lng),
    },
    // Distance is measured from the listing's own hub centre, so a
    // listing in any country ranks against its local campus.
    distanceKm: haversineKm(getHub(values.hubId).centre, { lat: values.lat, lng: values.lng }),
    photos: values.photos,
  };
  if (values.deposit !== null) fields.deposit = values.deposit;
  if (values.bedsAvailable !== null) fields.bedsAvailable = values.bedsAvailable;
  if (values.moveInFrom) fields.moveInFrom = values.moveInFrom;
  return fields;
}

async function savePrivateDetails(listingId: string, details: PrivateDetailsValues): Promise<void> {
  if (!db) return;
  if (!details.addressLine.trim() && !details.hostPhone.trim() && !details.landmarkNotes.trim()) {
    return;
  }
  // The rules require addressLine to be present (it may be empty) —
  // phone and landmark notes are the optional fields.
  const payload: Record<string, string> = { addressLine: details.addressLine.trim() };
  if (details.hostPhone.trim()) payload.hostPhone = details.hostPhone.trim();
  if (details.landmarkNotes.trim()) payload.landmarkNotes = details.landmarkNotes.trim();
  await setDoc(doc(db, 'listings', listingId, 'private', 'details'), payload, { merge: true });
}

export async function createHostListing(
  user: User,
  values: ListingFormValues,
  details: PrivateDetailsValues,
): Promise<{ id: string | null; error: string | null }> {
  if (!db) return { id: null, error: 'Listing tools need the live backend (demo mode).' };
  const errors = validateListingValues(values, false);
  if (errors.length) return { id: null, error: errors[0] };

  // Architecture §6.2 budgets: 3 new listings per day, max 10 drafts.
  const budget = await consumeRateBudget(user.uid, LISTING_CREATE_BUDGET);
  if (!budget.ok) return { id: null, error: budget.error };
  try {
    const drafts = await getCountFromServer(
      query(collection(db, 'listings'), where('hostId', '==', user.uid), where('status', '==', 'draft')),
    );
    if (drafts.data().count >= 10) {
      return { id: null, error: 'You already hold 10 drafts. Submit or delete some before creating more.' };
    }
    const ref = await addDoc(collection(db, 'listings'), {
      ...formToDocFields(values),
      hostId: user.uid,
      status: 'draft',
      hostDisplayName: user.displayName ?? 'StudentStay host',
      hostRole: 'Host',
      hostSince: new Date().getFullYear(),
      verified: false,
      reportCount: 0,
      ratingAvg: 0,
      ratingCount: 0,
      ratingSum: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await savePrivateDetails(ref.id, details);
    return { id: ref.id, error: null };
  } catch (error) {
    return { id: null, error: friendlyWriteError(error, 'Could not create the listing. Please try again.') };
  }
}

export async function updateHostListing(
  user: User,
  original: HostListing,
  values: ListingFormValues,
  details: PrivateDetailsValues,
): Promise<{ error: string | null; wentBackToReview: boolean }> {
  if (!db) return { error: 'Listing tools need the live backend (demo mode).', wentBackToReview: false };
  const errors = validateListingValues(values, false);
  if (errors.length) return { error: errors[0], wentBackToReview: false };

  // The rules deny a substantive edit that tries to stay published —
  // route it through review instead and tell the host plainly.
  const wentBackToReview =
    original.status === 'published' && isSubstantiveChange(original, values);
  try {
    await updateDoc(doc(db, 'listings', original.id), {
      ...formToDocFields(values),
      ...(wentBackToReview ? { status: 'pending_review' } : {}),
      updatedAt: serverTimestamp(),
    });
    await savePrivateDetails(original.id, details);
    return { error: null, wentBackToReview };
  } catch (error) {
    return {
      error: friendlyWriteError(error, 'Could not save the listing. Please try again.'),
      wentBackToReview: false,
    };
  }
}

export async function transitionHostListing(
  listing: HostListing,
  to: ListingStatus,
): Promise<{ error: string | null }> {
  if (!db) return { error: 'Listing tools need the live backend (demo mode).' };
  try {
    await updateDoc(doc(db, 'listings', listing.id), {
      status: to,
      updatedAt: serverTimestamp(),
    });
    return { error: null };
  } catch (error) {
    return {
      error: friendlyWriteError(error, 'That change was refused. The listing may not be in a state that allows it.'),
    };
  }
}

export async function deleteHostListing(listing: HostListing): Promise<{ error: string | null }> {
  if (!db) return { error: 'Listing tools need the live backend (demo mode).' };
  try {
    // Private details go first (the parent delete does not cascade).
    await deleteDoc(doc(db, 'listings', listing.id, 'private', 'details')).catch(() => undefined);
    await deleteDoc(doc(db, 'listings', listing.id));
    return { error: null };
  } catch (error) {
    return {
      error: friendlyWriteError(error, 'Could not delete the listing. Only drafts and rejected listings can be deleted.'),
    };
  }
}
