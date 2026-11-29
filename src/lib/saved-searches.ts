/**
 * Saved searches (Phase 4) — `users/{uid}/savedSearches/{id}`.
 *
 * A saved search stores the query text, its hub, and the ids that
 * matched when it was saved (the baseline). "New since" on the
 * dashboard is the count of currently-matching listings whose id is
 * not in the baseline — honest, recomputed from the live catalogue,
 * never a stored counter that can drift.
 */

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase/config';
import { parseNaturalQuery, rankProperties } from './ranking';
import type { Property } from './types';

export interface SavedSearch {
  id: string;
  query: string;
  hubId?: string;
  baselineIds: string[];
  createdAt: Date | null;
}

function toDate(v: unknown): Date | null {
  if (v instanceof Timestamp) return v.toDate();
  if (v instanceof Date) return v;
  return null;
}

const DEMO_KEY = 'studentstay.demo.savedSearches';

function matchingIds(catalogue: Property[], queryText: string, hubId?: string): string[] {
  const pool = hubId ? catalogue.filter(p => (p.hubId ?? 'sharda-greater-noida') === hubId) : catalogue;
  return rankProperties(pool, parseNaturalQuery(queryText)).map(r => r.property.id);
}

export function newSinceCount(search: SavedSearch, catalogue: Property[]): number {
  const baseline = new Set(search.baselineIds);
  return matchingIds(catalogue, search.query, search.hubId).filter(id => !baseline.has(id)).length;
}

export async function fetchSavedSearches(uid: string): Promise<SavedSearch[]> {
  if (!isFirebaseConfigured || !db) {
    try {
      return (JSON.parse(localStorage.getItem(DEMO_KEY) ?? '[]') as SavedSearch[]).filter(s => s.id);
    } catch { return []; }
  }
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'savedSearches'), orderBy('createdAt', 'desc')),
    );
    return snap.docs.map(d => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        query: (data.query as string) ?? '',
        hubId: data.hubId as string | undefined,
        baselineIds: (data.baselineIds as string[]) ?? [],
        createdAt: toDate(data.createdAt),
      };
    });
  } catch { return []; }
}

export async function saveSearch(
  uid: string,
  queryText: string,
  catalogue: Property[],
  hubId?: string,
): Promise<{ error: string | null }> {
  const baselineIds = matchingIds(catalogue, queryText, hubId);
  if (!isFirebaseConfigured || !db) {
    try {
      const list = JSON.parse(localStorage.getItem(DEMO_KEY) ?? '[]') as SavedSearch[];
      list.unshift({ id: `demo-${Date.now()}`, query: queryText, hubId, baselineIds, createdAt: new Date() });
      localStorage.setItem(DEMO_KEY, JSON.stringify(list));
    } catch { /* ignore */ }
    return { error: null };
  }
  try {
    await addDoc(collection(db, 'users', uid, 'savedSearches'), {
      query: queryText.slice(0, 200),
      ...(hubId ? { hubId } : {}),
      baselineIds,
      createdAt: serverTimestamp(),
    });
    return { error: null };
  } catch {
    return { error: 'Could not save the search. Please try again.' };
  }
}

export async function deleteSavedSearch(uid: string, id: string): Promise<void> {
  if (!isFirebaseConfigured || !db) {
    try {
      const list = JSON.parse(localStorage.getItem(DEMO_KEY) ?? '[]') as SavedSearch[];
      localStorage.setItem(DEMO_KEY, JSON.stringify(list.filter(s => s.id !== id)));
    } catch { /* ignore */ }
    return;
  }
  try { await deleteDoc(doc(db, 'users', uid, 'savedSearches', id)); } catch { /* ignore */ }
}
