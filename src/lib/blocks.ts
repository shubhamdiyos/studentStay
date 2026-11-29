/**
 * Blocking (Phase 4). A block lives at `users/{uid}/blocks/{otherUid}`
 * — owner-only. The Firestore rules deny a message create when the
 * *recipient* has blocked the sender, so blocking actually stops the
 * conversation, not just hides it. Reporting a user reuses
 * src/lib/reports.ts with targetType 'user'.
 */

import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase/config';

const DEMO_KEY = 'studentstay.demo.blocks';

export async function isBlockedByMe(myUid: string, otherUid: string): Promise<boolean> {
  if (!isFirebaseConfigured || !db) {
    try {
      const list = JSON.parse(localStorage.getItem(DEMO_KEY) ?? '[]') as string[];
      return list.includes(`${myUid}:${otherUid}`);
    } catch { return false; }
  }
  try {
    const snap = await getDoc(doc(db, 'users', myUid, 'blocks', otherUid));
    return snap.exists();
  } catch { return false; }
}

export async function setBlock(myUid: string, otherUid: string, blocked: boolean): Promise<{ error: string | null }> {
  if (!isFirebaseConfigured || !db) {
    try {
      const key = `${myUid}:${otherUid}`;
      const list = JSON.parse(localStorage.getItem(DEMO_KEY) ?? '[]') as string[];
      localStorage.setItem(DEMO_KEY, JSON.stringify(blocked ? [...new Set([...list, key])] : list.filter(k => k !== key)));
    } catch { /* ignore */ }
    return { error: null };
  }
  try {
    if (blocked) {
      await setDoc(doc(db, 'users', myUid, 'blocks', otherUid), { createdAt: serverTimestamp() });
    } else {
      await deleteDoc(doc(db, 'users', myUid, 'blocks', otherUid));
    }
    return { error: null };
  } catch {
    return { error: 'Could not update the block. Please try again.' };
  }
}

/** Build a wa.me hand-off link. Digits only, country code included —
 *  the caller passes the number exactly as it was shared in-thread. */
export function whatsAppLink(phone: string, listingTitle: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const text = encodeURIComponent(
    `Hi, this is about your listing "${listingTitle}" on StudentStay. Continuing our chat here.`,
  );
  return `https://wa.me/${digits}?text=${text}`;
}
