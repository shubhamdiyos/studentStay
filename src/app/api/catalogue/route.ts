import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/lib/firebase/config';
import { listingDocToProperty, type ListingDoc } from '@/lib/listings';
import type { Property } from '@/lib/types';

/**
 * The published catalogue, served to the client pages.
 *
 * Caching follows docs/ARCHITECTURE_V2.md §6.3: the Firestore read sits
 * behind the Next.js Data Cache with the `listings` tag and a one-hour
 * backstop revalidation; publish/suspend actions invalidate the tag on
 * demand (Phase 2 wires those actions). All filtering and ranking then
 * happen client-side over this payload — zero Firestore reads per
 * visitor. When Firebase is not configured the route answers empty and
 * the client runs on the seed dataset (demo mode).
 */
export const dynamic = 'force-dynamic';

const fetchPublishedCatalogue = unstable_cache(
  async (): Promise<Property[]> => {
    if (!db) return [];
    const snap = await getDocs(
      query(collection(db, 'listings'), where('status', '==', 'published'), limit(500)),
    );
    return snap.docs.map(d => listingDocToProperty(d.id, d.data() as ListingDoc));
  },
  ['published-catalogue'],
  { revalidate: 3600, tags: ['listings'] },
);

export async function GET() {
  if (!isFirebaseConfigured) {
    return NextResponse.json({ listings: [], source: 'unconfigured' });
  }
  try {
    const listings = await fetchPublishedCatalogue();
    return NextResponse.json({ listings, source: 'firestore' });
  } catch {
    return NextResponse.json({ listings: [], source: 'error' }, { status: 502 });
  }
}
