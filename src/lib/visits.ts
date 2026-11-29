/**
 * Visit scheduling (Phase 4).
 *
 * A student requests a visit on a listing (date + time window + note);
 * the host confirms, declines, or proposes a new time (reschedule);
 * the student may cancel before confirmation. Both sides see their
 * visits in /dashboard and /host. On confirm, a system message lands
 * in the enquiry thread — system messages are client-writable only
 * for phone_share, so the thread note is written as a normal text
 * message from the host's side via sendMessage when the host confirms
 * (see the host UI), keeping the rules' message model unchanged.
 *
 * Requests are rate-limited to 5/day per student via the existing
 * counter pattern (src/lib/rate-limit.ts).
 *
 * Demo mode: visits live in localStorage on this device, labelled.
 */

import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase/config';
import type { User } from './firebase/auth';
import { consumeRateBudget, type RateBudget } from './rate-limit';

export const VISIT_BUDGET: RateBudget = {
  scope: 'visit',
  perDay: 5,
  actionLabel: 'visit requests',
};

export type VisitStatus = 'requested' | 'confirmed' | 'declined' | 'rescheduled' | 'cancelled';

export interface Visit {
  id: string;
  listingId: string;
  listingTitle: string;
  studentId: string;
  studentName?: string;
  hostId: string;
  enquiryId?: string;
  status: VisitStatus;
  /** ISO date (yyyy-mm-dd) the student proposes. */
  date: string;
  /** Free-form window label, e.g. 'Sat 11am–1pm'. */
  windowLabel: string;
  note?: string;
  hostNote?: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

function toDate(v: unknown): Date | null {
  if (v instanceof Timestamp) return v.toDate();
  if (v instanceof Date) return v;
  return null;
}

function docToVisit(id: string, data: Record<string, unknown>): Visit {
  const d = data as unknown as Omit<Visit, 'id' | 'createdAt' | 'updatedAt'> & { createdAt?: unknown; updatedAt?: unknown };
  return { ...d, id, status: d.status ?? 'requested', createdAt: toDate(d.createdAt), updatedAt: toDate(d.updatedAt) };
}

const DEMO_KEY = 'studentstay.demo.visits';

function demoRead(): Visit[] {
  try {
    return (JSON.parse(localStorage.getItem(DEMO_KEY) ?? '[]') as Visit[]).map(v => ({
      ...v,
      createdAt: v.createdAt ? new Date(v.createdAt as unknown as string) : null,
      updatedAt: v.updatedAt ? new Date(v.updatedAt as unknown as string) : null,
    }));
  } catch { return []; }
}
function demoWrite(list: Visit[]): void {
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

export async function requestVisit(
  user: User,
  input: { listingId: string; listingTitle: string; hostId: string; enquiryId?: string; date: string; windowLabel: string; note?: string },
): Promise<{ id: string | null; error: string | null }> {
  if (!input.date || !input.windowLabel.trim()) {
    return { id: null, error: 'Pick a date and a time window for the visit.' };
  }
  if (!isFirebaseConfigured || !db) {
    const visit: Visit = {
      id: `demo-${Date.now()}`,
      listingId: input.listingId, listingTitle: input.listingTitle,
      studentId: user.uid, studentName: user.displayName ?? 'Student', hostId: input.hostId,
      enquiryId: input.enquiryId, status: 'requested', date: input.date,
      windowLabel: input.windowLabel.trim(), note: input.note?.trim() || undefined,
      createdAt: new Date(), updatedAt: new Date(),
    };
    demoWrite([visit, ...demoRead()]);
    return { id: visit.id, error: null };
  }
  const budget = await consumeRateBudget(user.uid, VISIT_BUDGET);
  if (!budget.ok) return { id: null, error: budget.error };
  try {
    const ref = await addDoc(collection(db, 'visits'), {
      listingId: input.listingId,
      listingTitle: input.listingTitle.slice(0, 90),
      studentId: user.uid,
      studentName: user.displayName ?? 'Student',
      hostId: input.hostId,
      ...(input.enquiryId ? { enquiryId: input.enquiryId } : {}),
      status: 'requested',
      date: input.date,
      windowLabel: input.windowLabel.trim().slice(0, 80),
      ...(input.note?.trim() ? { note: input.note.trim().slice(0, 500) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id: ref.id, error: null };
  } catch {
    return { id: null, error: 'Could not request the visit. Please try again.' };
  }
}

export function subscribeMyVisits(user: User, onChange: (visits: Visit[]) => void): Unsubscribe {
  if (!isFirebaseConfigured || !db) {
    onChange(demoRead().filter(v => v.studentId === user.uid || v.hostId === user.uid));
    return () => undefined;
  }
  const fdb = db;
  const byId = new Map<string, Visit>();
  const emit = () => onChange([...byId.values()].sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)));
  const watch = (field: 'studentId' | 'hostId') =>
    onSnapshot(
      query(collection(fdb, 'visits'), where(field, '==', user.uid), orderBy('createdAt', 'desc')),
      snap => { snap.docs.forEach(d => byId.set(d.id, docToVisit(d.id, d.data()))); emit(); },
      () => emit(),
    );
  const a = watch('studentId');
  const b = watch('hostId');
  return () => { a(); b(); };
}

export async function updateVisitStatus(
  visit: Visit,
  status: VisitStatus,
  hostNote?: string,
): Promise<{ error: string | null }> {
  if (!isFirebaseConfigured || !db) {
    demoWrite(demoRead().map(v => (v.id === visit.id ? { ...v, status, hostNote: hostNote ?? v.hostNote, updatedAt: new Date() } : v)));
    return { error: null };
  }
  try {
    await updateDoc(doc(db, 'visits', visit.id), {
      status,
      ...(hostNote !== undefined ? { hostNote: hostNote.slice(0, 500) } : {}),
      updatedAt: serverTimestamp(),
    });
    return { error: null };
  } catch {
    return { error: 'That change was refused. Only the people on this visit can change it, and only in the allowed direction.' };
  }
}
