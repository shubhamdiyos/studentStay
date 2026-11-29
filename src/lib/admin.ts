/**
 * Admin moderation (ARCHITECTURE_V2 §4, IMPLEMENTATION_PLAN Phase 4).
 *
 * Every moderation action does three things: the listing/report write
 * itself (the rules verify the admin role), an append-only `auditLog`
 * entry naming the actor, and a best-effort `meta/stats` refresh so the
 * dashboard strip stays honest. `meta/stats` counters for listings and
 * reports are recomputed from count queries; the users counter cannot
 * be recomputed client-side — the rules deny list queries on `users`
 * even to admins, by design (phone numbers live there) — so it is
 * carried over from whatever the document already holds.
 */

import {
  addDoc,
  collection,
  deleteField,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Timestamp,
  type DocumentData,
  type UpdateData,
} from 'firebase/firestore';
import { db } from './firebase/config';
import type { User } from './firebase/auth';
import type { HostListing, ListingStatus } from './host-listings';
import type { ListingDoc } from './listings';

export interface PlatformStats {
  publishedCount?: number;
  pendingCount?: number;
  draftCount?: number;
  rejectedCount?: number;
  suspendedCount?: number;
  openReports?: number;
  usersCount?: number;
}

export interface Report {
  id: string;
  reporterId: string;
  targetType: 'listing' | 'review' | 'user' | 'message';
  targetId: string;
  reason: string;
  details?: string;
  snapshot?: Record<string, unknown>;
  status: 'open' | 'actioned' | 'dismissed';
  createdAt: Date | null;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
}

function friendlyAdminError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  if (code === 'permission-denied') {
    return 'Refused by the platform rules. Only admins can do this, and the listing must be in a state that allows it.';
  }
  return 'Something went wrong. Please try again.';
}

async function writeAudit(
  admin: User,
  action: string,
  targetType: string,
  targetId: string,
  meta?: Record<string, unknown>,
): Promise<void> {
  if (!db) return;
  await addDoc(collection(db, 'auditLog'), {
    actorId: admin.uid,
    action,
    targetType,
    targetId,
    ...(meta ? { meta } : {}),
    createdAt: serverTimestamp(),
  });
}

/* ------------------------------------------------------------------ */
/* Reads                                                             */
/* ------------------------------------------------------------------ */

function toHostListing(id: string, data: Record<string, unknown>): HostListing {
  const d = data as unknown as ListingDoc & { status?: string; createdAt?: unknown; updatedAt?: unknown };
  return {
    ...(d as ListingDoc),
    id,
    status: (d.status as ListingStatus) ?? 'draft',
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

export async function fetchModerationQueue(): Promise<HostListing[]> {
  if (!db) return [];
  const snap = await getDocs(
    query(
      collection(db, 'listings'),
      where('status', '==', 'pending_review'),
      orderBy('updatedAt', 'asc'),
    ),
  );
  return snap.docs.map(d => toHostListing(d.id, d.data()));
}

export async function fetchListingsByStatus(status: ListingStatus): Promise<HostListing[]> {
  if (!db) return [];
  const snap = await getDocs(query(collection(db, 'listings'), where('status', '==', status)));
  return snap.docs
    .map(d => toHostListing(d.id, d.data()))
    .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
}

export async function fetchOpenReports(): Promise<Report[]> {
  if (!db) return [];
  const snap = await getDocs(
    query(collection(db, 'reports'), where('status', '==', 'open'), orderBy('createdAt', 'asc')),
  );
  return snap.docs.map(d => {
    const data = d.data() as Omit<Report, 'id' | 'createdAt'> & { createdAt?: unknown };
    return { ...data, id: d.id, createdAt: toDate(data.createdAt) };
  });
}

export async function fetchStats(): Promise<PlatformStats | null> {
  if (!db) return null;
  try {
    const snap = await getDoc(doc(db, 'meta', 'stats'));
    return snap.exists() ? (snap.data() as PlatformStats) : null;
  } catch {
    return null;
  }
}

/** Recompute the listing/report counters from count queries and merge
 *  them into meta/stats. Best-effort: a failure here never undoes the
 *  moderation action that triggered it. */
export async function refreshStats(): Promise<void> {
  if (!db) return;
  try {
    const listings = collection(db, 'listings');
    const countFor = async (status: ListingStatus) =>
      (await getCountFromServer(query(listings, where('status', '==', status)))).data().count;
    const [publishedCount, pendingCount, draftCount, rejectedCount, suspendedCount, openReports] =
      await Promise.all([
        countFor('published'),
        countFor('pending_review'),
        countFor('draft'),
        countFor('rejected'),
        countFor('suspended'),
        (await getCountFromServer(query(collection(db, 'reports'), where('status', '==', 'open')))).data()
          .count,
      ]);
    await setDoc(
      doc(db, 'meta', 'stats'),
      {
        publishedCount,
        pendingCount,
        draftCount,
        rejectedCount,
        suspendedCount,
        openReports,
        statsUpdatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch { /* best-effort by design */ }
}

/* ------------------------------------------------------------------ */
/* Moderation actions                                                */
/* ------------------------------------------------------------------ */

export type ListingModerationAction = 'publish' | 'reject' | 'suspend' | 'release' | 'verify' | 'unverify';

export async function moderateListing(
  admin: User,
  listing: HostListing,
  action: ListingModerationAction,
  reason?: string,
): Promise<{ error: string | null }> {
  if (!db) return { error: 'The admin console needs the live backend (demo mode).' };
  const updates: UpdateData<DocumentData> = { updatedAt: serverTimestamp() };
  switch (action) {
    case 'publish':
      updates.status = 'published';
      updates.publishedAt = serverTimestamp();
      updates.rejectionReason = deleteField();
      break;
    case 'reject':
      if (!reason?.trim()) return { error: 'A rejection reason is required — the host sees it.' };
      updates.status = 'rejected';
      updates.rejectionReason = reason.trim();
      break;
    case 'suspend':
      updates.status = 'suspended';
      break;
    case 'release':
      updates.status = 'draft';
      break;
    case 'verify':
      updates.verified = true;
      updates.verifiedAt = serverTimestamp();
      updates.verifiedBy = admin.uid;
      break;
    case 'unverify':
      updates.verified = false;
      updates.verifiedAt = deleteField();
      updates.verifiedBy = deleteField();
      break;
  }
  try {
    await updateDoc(doc(db, 'listings', listing.id), updates);
    await writeAudit(admin, `listing.${action}`, 'listing', listing.id, reason ? { reason } : undefined);
    void refreshStats();
    return { error: null };
  } catch (error) {
    return { error: friendlyAdminError(error) };
  }
}

/**
 * Suspend / reactivate a user BY UID (Phase 4). There is deliberately
 * no user listing anywhere — an admin reaches a uid from a report or
 * an enquiry snapshot, never by browsing the users collection (the
 * rules deny list queries there; phone numbers live on those docs).
 * Admin-only: moderators cannot suspend users.
 */
export async function setUserStatusByUid(
  admin: User,
  targetUid: string,
  status: 'active' | 'suspended',
): Promise<{ error: string | null }> {
  if (!db) return { error: 'User actions need the live backend (demo mode).' };
  if (admin.role !== 'admin') return { error: 'Only admins can suspend or reactivate users.' };
  if (!targetUid.trim()) return { error: 'Enter the user UID from the report or thread snapshot.' };
  try {
    await updateDoc(doc(db, 'users', targetUid.trim()), { status });
    await writeAudit(admin, status === 'suspended' ? 'user.suspend' : 'user.reactivate', 'user', targetUid.trim());
    return { error: null };
  } catch (error) {
    return { error: friendlyAdminError(error) };
  }
}

export async function handleReport(
  admin: User,
  report: Report,
  outcome: 'actioned' | 'dismissed',
  suspendTargetListing: boolean,
): Promise<{ error: string | null }> {
  if (!db) return { error: 'The admin console needs the live backend (demo mode).' };
  try {
    if (suspendTargetListing && report.targetType === 'listing') {
      await updateDoc(doc(db, 'listings', report.targetId), {
        status: 'suspended',
        updatedAt: serverTimestamp(),
      });
      await writeAudit(admin, 'listing.suspend', 'listing', report.targetId, { viaReport: report.id });
    }
    await updateDoc(doc(db, 'reports', report.id), {
      status: outcome,
      handledBy: admin.uid,
      handledAt: serverTimestamp(),
    });
    await writeAudit(admin, `report.${outcome}`, 'report', report.id, {
      targetType: report.targetType,
      targetId: report.targetId,
    });
    void refreshStats();
    return { error: null };
  } catch (error) {
    return { error: friendlyAdminError(error) };
  }
}
