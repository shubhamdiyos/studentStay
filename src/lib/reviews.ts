/**
 * Reviews on Firestore (IMPLEMENTATION_PLAN Phase 4, built with the
 * Phase 2 surfaces).
 *
 * One review per user per listing, enforced by the storage shape: the
 * document id IS the author uid (`listings/{id}/reviews/{authorUid}`).
 * Submitting or editing a review adjusts the listing's aggregates
 * (ratingAvg / ratingCount / ratingSum) in the same transaction, and
 * the rules verify the adjustment equals exactly the author's own
 * review delta — see `reviewAggregateUpdate` in firestore.rules.
 *
 * Stay-verified badging: the rules require `stayVerified == false` on
 * client-created reviews, so the badge can only ever be set by a
 * server/admin pass over a closed enquiry — clients cannot mint it.
 * The closed-enquiry check therefore stays informational in this phase
 * (the review form notes when a closed enquiry is on record); gating
 * submission on it is recorded as a deviation in the phase report.
 */

import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase/config';
import type { User } from './firebase/auth';
import { enquiryIdFor } from './enquiries';

export interface FirestoreReview {
  /** The author uid — also the document id. */
  id: string;
  authorName: string;
  programme?: string;
  rating: number;
  text: string;
  status: 'published' | 'removed';
  stayVerified: boolean;
  seed?: boolean;
  createdAt: Date | null;
  createdAtTs: Timestamp | null;
  editedAt: Date | null;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
}

function docToReview(id: string, data: Record<string, unknown>): FirestoreReview {
  const d = data as unknown as Omit<FirestoreReview, 'id' | 'createdAt' | 'createdAtTs' | 'editedAt'> & {
    createdAt?: unknown;
    editedAt?: unknown;
  };
  return {
    ...d,
    id,
    status: d.status ?? 'published',
    stayVerified: d.stayVerified ?? false,
    createdAt: toDate(d.createdAt),
    createdAtTs: d.createdAt instanceof Timestamp ? d.createdAt : null,
    editedAt: toDate(d.editedAt),
  };
}

/** Published reviews for a listing, newest first, kept live. */
export function subscribeListingReviews(
  listingId: string,
  onChange: (reviews: FirestoreReview[]) => void,
): Unsubscribe {
  if (!db) {
    onChange([]);
    return () => undefined;
  }
  return onSnapshot(
    query(collection(db, 'listings', listingId, 'reviews')),
    snap => {
      const reviews = snap.docs
        .map(d => docToReview(d.id, d.data()))
        .filter(r => r.status === 'published')
        .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
      onChange(reviews);
    },
    () => onChange([]),
  );
}

/** All reviews authored by a user, across listings (dashboard).
 *  Review doc ids ARE author uids, so a collection-group scan
 *  filtered by doc id finds exactly the caller's reviews; the rules
 *  allow the scan because published reviews are publicly readable. */
export async function fetchMyReviews(uid: string): Promise<Array<FirestoreReview & { listingId: string }>> {
  if (!db) return [];
  try {
    const snap = await getDocs(query(collectionGroup(db, 'reviews')));
    return snap.docs
      .filter(d => d.id === uid)
      .map(d => ({
        ...docToReview(d.id, d.data()),
        listingId: d.ref.parent.parent?.id ?? '',
      }))
      .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
  } catch {
    return [];
  }
}

export async function getMyReview(listingId: string, uid: string): Promise<FirestoreReview | null> {
  if (!db) return null;
  try {
    const snap = await getDoc(doc(db, 'listings', listingId, 'reviews', uid));
    return snap.exists() ? docToReview(snap.id, snap.data()) : null;
  } catch {
    return null;
  }
}

/** Whether the user has a closed enquiry on this listing (their stay
 *  is on record). Informational — see the module note on badging. */
export async function hasClosedEnquiry(listingId: string, uid: string): Promise<boolean> {
  if (!db) return false;
  try {
    const snap = await getDoc(doc(db, 'enquiries', enquiryIdFor(listingId, uid)));
    return snap.exists() && (snap.data() as { status?: string }).status === 'closed';
  } catch {
    return false;
  }
}

function friendlyReviewError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  if (code === 'permission-denied') {
    return 'That review change was refused by the platform rules. Reviews can be edited within 7 days of posting.';
  }
  return 'Could not save your review. Please try again.';
}

interface Aggregate {
  ratingAvg: number;
  ratingCount: number;
  ratingSum: number;
}

function nextAggregate(current: Aggregate, before: FirestoreReview | null, afterRating: number | null): Aggregate {
  const countBefore = before && before.status === 'published' ? 1 : 0;
  const sumBefore = before && before.status === 'published' ? before.rating : 0;
  const countAfter = afterRating !== null ? 1 : 0;
  const sumAfter = afterRating ?? 0;
  const ratingCount = current.ratingCount + (countAfter - countBefore);
  const ratingSum = current.ratingSum + (sumAfter - sumBefore);
  return {
    ratingCount,
    ratingSum,
    ratingAvg: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0,
  };
}

/** Create or edit the caller's review, adjusting aggregates atomically. */
export async function submitReview(
  user: User,
  listingId: string,
  rating: number,
  text: string,
  existing: FirestoreReview | null,
): Promise<{ error: string | null }> {
  if (!db) return { error: 'Reviews need the live backend (demo mode).' };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { error: 'Pick a rating between 1 and 5 stars.' };
  }
  if (text.trim().length < 1 || text.length > 1000) {
    return { error: 'Reviews must be between 1 and 1,000 characters.' };
  }
  const fdb = db;
  try {
    await runTransaction(fdb, async tx => {
      const listingRef = doc(fdb, 'listings', listingId);
      const reviewRef = doc(fdb, 'listings', listingId, 'reviews', user.uid);
      const listingSnap = await tx.get(listingRef);
      if (!listingSnap.exists()) throw new Error('listing-missing');
      const reviewSnap = await tx.get(reviewRef);
      const before = reviewSnap.exists() ? docToReview(reviewSnap.id, reviewSnap.data()) : existing;
      const listing = listingSnap.data() as { ratingAvg?: number; ratingCount?: number; ratingSum?: number };
      const aggregate = nextAggregate(
        {
          ratingAvg: listing.ratingAvg ?? 0,
          ratingCount: listing.ratingCount ?? 0,
          ratingSum: listing.ratingSum ?? 0,
        },
        before,
        rating,
      );
      if (reviewSnap.exists()) {
        tx.update(reviewRef, {
          rating,
          text: text.trim(),
          status: 'published',
          editedAt: serverTimestamp(),
        });
      } else {
        tx.set(reviewRef, {
          authorName: user.displayName ?? 'Student',
          ...(user.programme ? { programme: user.programme } : {}),
          rating,
          text: text.trim(),
          status: 'published',
          stayVerified: false,
          createdAt: serverTimestamp(),
        });
      }
      tx.update(listingRef, {
        ratingAvg: aggregate.ratingAvg,
        ratingCount: aggregate.ratingCount,
        ratingSum: aggregate.ratingSum,
      });
    });
    return { error: null };
  } catch (error) {
    return { error: friendlyReviewError(error) };
  }
}

/** Withdraw the caller's review (status → 'removed'; aggregates adjust). */
export async function removeReview(
  user: User,
  listingId: string,
  existing: FirestoreReview,
): Promise<{ error: string | null }> {
  if (!db) return { error: 'Reviews need the live backend (demo mode).' };
  const fdb = db;
  try {
    await runTransaction(fdb, async tx => {
      const listingRef = doc(fdb, 'listings', listingId);
      const reviewRef = doc(fdb, 'listings', listingId, 'reviews', user.uid);
      const listingSnap = await tx.get(listingRef);
      if (!listingSnap.exists()) throw new Error('listing-missing');
      const reviewSnap = await tx.get(reviewRef);
      const before = reviewSnap.exists() ? docToReview(reviewSnap.id, reviewSnap.data()) : existing;
      if (!before || before.status !== 'published') return;
      const listing = listingSnap.data() as { ratingAvg?: number; ratingCount?: number; ratingSum?: number };
      const aggregate = nextAggregate(
        {
          ratingAvg: listing.ratingAvg ?? 0,
          ratingCount: listing.ratingCount ?? 0,
          ratingSum: listing.ratingSum ?? 0,
        },
        before,
        null,
      );
      tx.update(reviewRef, { status: 'removed', editedAt: serverTimestamp() });
      tx.update(listingRef, {
        ratingAvg: aggregate.ratingAvg,
        ratingCount: aggregate.ratingCount,
        ratingSum: aggregate.ratingSum,
      });
    });
    return { error: null };
  } catch (error) {
    return { error: friendlyReviewError(error) };
  }
}
