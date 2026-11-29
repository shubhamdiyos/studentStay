/**
 * Favourites — account-synced when Firebase is configured
 * (users/{uid}/favourites/{listingId}), localStorage otherwise.
 *
 * The local list remains the guest/demo source of truth and the
 * offline cache: on sign-in, any local ids not yet on the account are
 * migrated up (setDoc with addedAt), and the account list is merged
 * back down so the card hearts never flicker.
 */

import { collection, deleteDoc, doc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase/config';
import { FAVORITES_KEY, readIdList, writeIdList } from './property-utils';

export async function fetchAccountFavourites(uid: string): Promise<string[]> {
  if (!db) return [];
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'favourites'));
    return snap.docs.map(d => d.id);
  } catch {
    return [];
  }
}

/** Merge local + account favourites; uploads the local-only ids.
 *  Returns the merged id list (also written back to localStorage). */
export async function syncFavouritesOnSignIn(uid: string): Promise<string[]> {
  const local = readIdList(FAVORITES_KEY);
  if (!isFirebaseConfigured || !db) return local;
  const fdb = db;
  const remote = await fetchAccountFavourites(uid);
  const merged = [...new Set([...remote, ...local])];
  const missing = local.filter(id => !remote.includes(id));
  await Promise.all(
    missing.map(id =>
      setDoc(doc(fdb, 'users', uid, 'favourites', id), { addedAt: serverTimestamp() }).catch(() => undefined),
    ),
  );
  writeIdList(FAVORITES_KEY, merged);
  return merged;
}

export async function setAccountFavourite(uid: string, listingId: string, saved: boolean): Promise<void> {
  if (!isFirebaseConfigured || !db) return;
  const fdb = db;
  try {
    if (saved) {
      await setDoc(doc(fdb, 'users', uid, 'favourites', listingId), { addedAt: serverTimestamp() });
    } else {
      await deleteDoc(doc(fdb, 'users', uid, 'favourites', listingId));
    }
  } catch { /* local list already updated; sync retries on next sign-in */ }
}

/** Toggle helper used by cards/pages: updates localStorage first
 *  (instant UI), then the account copy when signed in + live. */
export function toggleFavouriteLocal(listingId: string): boolean {
  const ids = readIdList(FAVORITES_KEY);
  if (ids.includes(listingId)) {
    writeIdList(FAVORITES_KEY, ids.filter(i => i !== listingId));
    return false;
  }
  writeIdList(FAVORITES_KEY, [...ids, listingId]);
  return true;
}
