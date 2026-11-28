import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase/config';
import { reviewDocToPropertyReview, type ReviewDoc } from '@/lib/listings';
import type { PropertyReview } from '@/lib/types';

/**
 * Published reviews for one listing (`listings/{id}/reviews`), cached
 * 300 s per docs/ARCHITECTURE_V2.md §6.3 and tagged so moderation can
 * invalidate a single listing's reviews.
 */
export const dynamic = 'force-dynamic';

function fetchReviews(id: string): Promise<PropertyReview[]> {
  return unstable_cache(
    async (): Promise<PropertyReview[]> => {
      if (!db) return [];
      const snap = await getDocs(
        query(
          collection(db, 'listings', id, 'reviews'),
          where('status', '==', 'published'),
          orderBy('createdAt', 'desc'),
          limit(50),
        ),
      );
      return snap.docs.map(d => {
        const data = d.data() as ReviewDoc & { createdAt?: Timestamp };
        const createdAt =
          data.createdAt && typeof data.createdAt.toDate === 'function'
            ? data.createdAt.toDate().toISOString()
            : null;
        return reviewDocToPropertyReview({ ...data, createdAt });
      });
    },
    ['listing-reviews', id],
    { revalidate: 300, tags: ['listings', `listing-${id}`] },
  )();
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isFirebaseConfigured) {
    return NextResponse.json({ reviews: [], source: 'unconfigured' });
  }
  try {
    const reviews = await fetchReviews(id);
    return NextResponse.json({ reviews, source: 'firestore' });
  } catch {
    return NextResponse.json({ reviews: [], source: 'error' }, { status: 502 });
  }
}
