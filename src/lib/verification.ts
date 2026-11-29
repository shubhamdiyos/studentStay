/**
 * Host verification (Phase 4).
 *
 * A host submits: ID type + last-4 digits ONLY + a declaration (and
 * optionally a document image URL when Storage is configured). Full
 * ID numbers are never accepted, stored or displayed.
 *
 * Storage split, by sensitivity:
 * - `hostVerifications/{uid}` — the queue record staff work from:
 *   host id/name, ID *type* (not the number), status, timestamps.
 * - `users/{uid}/private/verification` — the PII subdoc (last-4,
 *   declaration, optional doc URL): readable by the host themselves
 *   and admins only. Moderators work the queue without PII access.
 *
 * Approval is admin-only (rules): it sets `verifiedHost` +
 * `verifiedHostAt` on the user document, which is what listings and
 * host cards badge from.
 */

import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Timestamp,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase/config';
import type { User } from './firebase/auth';

export const ID_TYPES = ['Aadhaar', 'Passport', 'Driving Licence', 'Voter ID', 'PAN'] as const;
export type IdType = (typeof ID_TYPES)[number];

export type VerificationStatus = 'pending' | 'approved' | 'rejected';

export interface VerificationRequest {
  uid: string;
  hostName: string;
  idType: string;
  status: VerificationStatus;
  rejectReason?: string;
  createdAt: Date | null;
  decidedAt: Date | null;
}

function toDate(v: unknown): Date | null {
  if (v instanceof Timestamp) return v.toDate();
  if (v instanceof Date) return v;
  return null;
}

export async function submitVerification(
  user: User,
  input: { idType: IdType; idLast4: string; declaration: boolean; docUrl?: string },
): Promise<{ error: string | null }> {
  if (!input.declaration) return { error: 'Please accept the declaration to submit.' };
  if (!/^[0-9A-Za-z]{4}$/.test(input.idLast4.trim())) {
    return { error: 'Enter exactly the last 4 characters of the ID — never the full number.' };
  }
  if (!isFirebaseConfigured || !db) {
    return { error: 'Verification needs the live backend (demo mode).' };
  }
  try {
    await setDoc(doc(db, 'hostVerifications', user.uid), {
      hostId: user.uid,
      hostName: user.displayName ?? 'Host',
      idType: input.idType,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users', user.uid, 'private', 'verification'), {
      idType: input.idType,
      idLast4: input.idLast4.trim(),
      declaration: true,
      ...(input.docUrl ? { docUrl: input.docUrl } : {}),
      submittedAt: serverTimestamp(),
    });
    return { error: null };
  } catch {
    return { error: 'Could not submit verification. Please try again.' };
  }
}

export async function fetchVerificationQueue(): Promise<VerificationRequest[]> {
  if (!db) return [];
  const snap = await getDocs(
    query(collection(db, 'hostVerifications'), where('status', '==', 'pending'), orderBy('createdAt', 'asc')),
  );
  return snap.docs.map(d => {
    const data = d.data() as Record<string, unknown>;
    return {
      uid: d.id,
      hostName: (data.hostName as string) ?? 'Host',
      idType: (data.idType as string) ?? '',
      status: (data.status as VerificationStatus) ?? 'pending',
      rejectReason: data.rejectReason as string | undefined,
      createdAt: toDate(data.createdAt),
      decidedAt: toDate(data.decidedAt),
    };
  });
}

/** Admin-only approval: badges the host's user document, then closes
 *  the queue record. Rejection (staff) closes the record with a reason
 *  and never touches the user document. */
export async function decideVerification(
  actor: User,
  request: VerificationRequest,
  decision: 'approved' | 'rejected',
  reason?: string,
): Promise<{ error: string | null }> {
  if (!db) return { error: 'Verification needs the live backend (demo mode).' };
  if (decision === 'rejected' && !reason?.trim()) {
    return { error: 'A rejection reason is required — the host sees it.' };
  }
  try {
    if (decision === 'approved') {
      if (actor.role !== 'admin') return { error: 'Only admins can approve host verification.' };
      await updateDoc(doc(db, 'users', request.uid), {
        verifiedHost: true,
        verifiedHostAt: serverTimestamp(),
      });
    }
    await updateDoc(doc(db, 'hostVerifications', request.uid), {
      status: decision,
      decidedBy: actor.uid,
      decidedAt: serverTimestamp(),
      ...(decision === 'rejected' ? { rejectReason: reason!.trim() } : {}),
      updatedAt: serverTimestamp(),
    });
    return { error: null };
  } catch {
    return { error: 'That decision was refused by the platform rules.' };
  }
}
