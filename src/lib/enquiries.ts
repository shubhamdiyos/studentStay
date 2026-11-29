/**
 * Enquiries and chat on Firestore (IMPLEMENTATION_PLAN Phase 5).
 *
 * One thread per (student, listing) pair: the enquiry id is
 * deterministic — `{listingId}__{studentId}` — and the rules enforce
 * that shape, which also makes the private-details relationship check
 * a path lookup. Threads are participant-only; even admins cannot read
 * them (ARCHITECTURE_V2 §3) — support works through reports, whose
 * snapshot carries the reported content.
 *
 * Phone numbers stay masked until a participant explicitly shares
 * theirs in-thread. A share is a `phone_share` system message whose
 * number the rules verify against the sender's `users/{uid}` document —
 * the only place a number is stored (THREAT_MODEL Flow 3).
 *
 * Live mode only; demo mode keeps the legacy localStorage chat, which
 * the chat page labels as a demo.
 */

import {
  addDoc,
  collection,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Timestamp,
  type DocumentData,
  type Unsubscribe,
  type UpdateData,
} from 'firebase/firestore';
import { db } from './firebase/config';
import type { User } from './firebase/auth';
import { consumeRateBudget, CHAT_BUDGET, ENQUIRY_BUDGET } from './rate-limit';

export type EnquiryStatus = 'open' | 'responded' | 'closed' | 'spam';

export interface Enquiry {
  id: string;
  listingId: string;
  studentId: string;
  hostId: string;
  status: EnquiryStatus;
  listingSnapshot: { title: string; price: number; photo?: string };
  studentName?: string;
  hostName?: string;
  lastMessageAt: Date | null;
  lastMessagePreview?: string;
  studentUnread: number;
  hostUnread: number;
  createdAt: Date | null;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  kind: 'text' | 'system';
  systemKind?: string;
  /** Present only on phone_share system messages. */
  phone?: string;
  text: string;
  createdAt: Date | null;
}

export function enquiryIdFor(listingId: string, studentId: string): string {
  return `${listingId}__${studentId}`;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
}

function docToEnquiry(id: string, data: Record<string, unknown>): Enquiry {
  const d = data as unknown as Omit<Enquiry, 'id' | 'lastMessageAt' | 'createdAt'> & {
    lastMessageAt?: unknown;
    createdAt?: unknown;
  };
  return {
    ...d,
    id,
    status: d.status ?? 'open',
    studentUnread: d.studentUnread ?? 0,
    hostUnread: d.hostUnread ?? 0,
    lastMessageAt: toDate(d.lastMessageAt),
    createdAt: toDate(d.createdAt),
  };
}

function docToMessage(id: string, data: Record<string, unknown>): ChatMessage {
  const d = data as unknown as Omit<ChatMessage, 'id' | 'createdAt'> & { createdAt?: unknown };
  return { ...d, id, createdAt: toDate(d.createdAt) };
}

function friendlyEnquiryError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  if (code === 'permission-denied') {
    return 'That was refused by the platform rules. Enquiries need a signed-in account with a verified email — check yours and try again.';
  }
  return 'Something went wrong. Please try again.';
}

/* ------------------------------------------------------------------ */
/* Creation                                                          */
/* ------------------------------------------------------------------ */

/** The host behind a published listing (the enquiry needs the real
 *  hostId; the public UI model deliberately does not carry it). */
export async function getListingHost(
  listingId: string,
): Promise<{ hostId: string; hostDisplayName: string } | null> {
  if (!db) return null;
  try {
    const snap = await getDoc(doc(db, 'listings', listingId));
    if (!snap.exists()) return null;
    const d = snap.data() as { hostId?: string; hostDisplayName?: string };
    return d.hostId ? { hostId: d.hostId, hostDisplayName: d.hostDisplayName ?? 'Host' } : null;
  } catch {
    return null;
  }
}

/**
 * Open (or continue) the thread for a listing and post the first
 * message. Returns the enquiry id. A repeat enquiry on the same
 * listing simply adds a message to the existing thread — the
 * deterministic id makes a second thread structurally impossible.
 */
export async function createEnquiry(
  user: User,
  property: { id: string; title: string; price: number; photo?: string },
  messageText: string,
): Promise<{ enquiryId: string | null; error: string | null }> {
  if (!db) return { enquiryId: null, error: 'Enquiries need the live backend (demo mode).' };
  const enquiryId = enquiryIdFor(property.id, user.uid);
  try {
    const existing = await getDoc(doc(db, 'enquiries', enquiryId));
    if (existing.exists()) {
      const enquiry = docToEnquiry(existing.id, existing.data());
      const sent = await sendMessage(user, enquiry, messageText);
      return { enquiryId, error: sent.error };
    }

    const host = await getListingHost(property.id);
    if (!host) return { enquiryId: null, error: 'This listing could not be found. It may have been removed.' };
    if (host.hostId === user.uid) {
      return { enquiryId: null, error: 'This is your own listing — you cannot enquire on it.' };
    }

    const budget = await consumeRateBudget(user.uid, ENQUIRY_BUDGET);
    if (!budget.ok) return { enquiryId: null, error: budget.error };

    // Two sequential writes, NOT one batch: the message rule checks
    // thread participation with get() on the enquiry document, and in
    // rules evaluation get() reads the pre-batch state — a message
    // batched together with its own thread's creation would be denied.
    await setDoc(doc(db, 'enquiries', enquiryId), {
      listingId: property.id,
      studentId: user.uid,
      hostId: host.hostId,
      status: 'open',
      listingSnapshot: {
        title: property.title,
        price: property.price,
        ...(property.photo ? { photo: property.photo } : {}),
      },
      studentName: user.displayName ?? 'Student',
      hostName: host.hostDisplayName,
      studentUnread: 0,
      hostUnread: 1,
      lastMessagePreview: messageText.slice(0, 200),
      createdAt: serverTimestamp(),
      lastMessageAt: serverTimestamp(),
    });
    await addDoc(collection(db, 'enquiries', enquiryId, 'messages'), {
      senderId: user.uid,
      kind: 'text',
      text: messageText,
      createdAt: serverTimestamp(),
    });
    return { enquiryId, error: null };
  } catch (error) {
    return { enquiryId: null, error: friendlyEnquiryError(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Subscriptions                                                     */
/* ------------------------------------------------------------------ */

/** The signed-in user's threads, both sides (as student and as host),
 *  newest activity first. */
export function subscribeMyEnquiries(user: User, onChange: (enquiries: Enquiry[]) => void): Unsubscribe {
  if (!db) {
    onChange([]);
    return () => undefined;
  }
  const fdb = db;
  const byId = new Map<string, Enquiry>();
  const emit = () => {
    const all = [...byId.values()].sort(
      (a, b) => (b.lastMessageAt?.getTime() ?? 0) - (a.lastMessageAt?.getTime() ?? 0),
    );
    onChange(all);
  };
  const watch = (field: 'studentId' | 'hostId') =>
    onSnapshot(
      query(
        collection(fdb, 'enquiries'),
        where(field, '==', user.uid),
        orderBy('lastMessageAt', 'desc'),
        limit(30),
      ),
      snap => {
        snap.docs.forEach(d => byId.set(d.id, docToEnquiry(d.id, d.data())));
        emit();
      },
      () => emit(),
    );
  const unStudent = watch('studentId');
  const unHost = watch('hostId');
  return () => {
    unStudent();
    unHost();
  };
}

export function subscribeMessages(
  enquiryId: string,
  onChange: (messages: ChatMessage[]) => void,
): Unsubscribe {
  if (!db) {
    onChange([]);
    return () => undefined;
  }
  return onSnapshot(
    query(collection(db, 'enquiries', enquiryId, 'messages'), orderBy('createdAt', 'asc'), limit(100)),
    snap => onChange(snap.docs.map(d => docToMessage(d.id, d.data()))),
    () => onChange([]),
  );
}

/* ------------------------------------------------------------------ */
/* Thread actions                                                    */
/* ------------------------------------------------------------------ */

export async function sendMessage(
  user: User,
  enquiry: Enquiry,
  text: string,
): Promise<{ error: string | null }> {
  if (!db) return { error: 'Chat needs the live backend (demo mode).' };
  const trimmed = text.trim();
  if (!trimmed) return { error: null };
  if (enquiry.status === 'spam') {
    return { error: 'This thread has been marked as spam and is closed to new messages.' };
  }
  const budget = await consumeRateBudget(user.uid, CHAT_BUDGET);
  if (!budget.ok) return { error: budget.error };
  try {
    const batch = writeBatch(db);
    const messageRef = doc(collection(db, 'enquiries', enquiry.id, 'messages'));
    batch.set(messageRef, {
      senderId: user.uid,
      kind: 'text',
      text: trimmed,
      createdAt: serverTimestamp(),
    });
    const isStudent = user.uid === enquiry.studentId;
    const updates: UpdateData<DocumentData> = {
      lastMessageAt: serverTimestamp(),
      lastMessagePreview: trimmed.slice(0, 200),
      ...(isStudent ? { hostUnread: increment(1) } : { studentUnread: increment(1) }),
    };
    // A host's first reply moves the thread to 'responded'; writing in
    // a closed thread reopens it. Both transitions are in the rules.
    if (enquiry.status === 'closed') updates.status = 'open';
    else if (!isStudent && enquiry.status === 'open') updates.status = 'responded';
    batch.update(doc(db, 'enquiries', enquiry.id), updates);
    await batch.commit();
    return { error: null };
  } catch (error) {
    return { error: friendlyEnquiryError(error) };
  }
}

export async function markEnquiryRead(user: User, enquiry: Enquiry): Promise<void> {
  if (!db) return;
  const isStudent = user.uid === enquiry.studentId;
  const mine = isStudent ? enquiry.studentUnread : enquiry.hostUnread;
  if (!mine) return;
  try {
    await updateDoc(doc(db, 'enquiries', enquiry.id), {
      ...(isStudent ? { studentUnread: 0 } : { hostUnread: 0 }),
    });
  } catch { /* read flags are a nicety; never block the thread on them */ }
}

export async function setEnquiryStatus(
  enquiry: Enquiry,
  status: EnquiryStatus,
): Promise<{ error: string | null }> {
  if (!db) return { error: 'Chat needs the live backend (demo mode).' };
  try {
    await updateDoc(doc(db, 'enquiries', enquiry.id), { status });
    return { error: null };
  } catch (error) {
    return { error: friendlyEnquiryError(error) };
  }
}

/**
 * Share the caller's own phone number inside the thread. The rules
 * verify the number against `users/{uid}` — so it must be saved on the
 * profile first; this returns a specific error when it is not.
 */
export async function sharePhoneInThread(
  user: User,
  enquiry: Enquiry,
): Promise<{ error: string | null }> {
  if (!db) return { error: 'Chat needs the live backend (demo mode).' };
  if (!user.phone) {
    return { error: 'Add your phone number on your profile first — only the number saved there can be shared.' };
  }
  try {
    const batch = writeBatch(db);
    const messageRef = doc(collection(db, 'enquiries', enquiry.id, 'messages'));
    batch.set(messageRef, {
      senderId: user.uid,
      kind: 'system',
      systemKind: 'phone_share',
      phone: user.phone,
      text: `${user.displayName ?? 'A participant'} shared their phone number.`,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'enquiries', enquiry.id), {
      lastMessageAt: serverTimestamp(),
      lastMessagePreview: 'Phone number shared',
    });
    await batch.commit();
    return { error: null };
  } catch (error) {
    return { error: friendlyEnquiryError(error) };
  }
}

/** The listing's precise address for a thread participant (the rules
 *  gate this read on an open/responded enquiry). The host's phone is
 *  deliberately NOT surfaced from here — numbers move only through an
 *  explicit in-thread share. */
export async function fetchListingAddress(
  listingId: string,
): Promise<{ addressLine: string; landmarkNotes?: string } | null> {
  if (!db) return null;
  try {
    const snap = await getDoc(doc(db, 'listings', listingId, 'private', 'details'));
    if (!snap.exists()) return null;
    const d = snap.data() as { addressLine?: string; landmarkNotes?: string };
    return d.addressLine ? { addressLine: d.addressLine, landmarkNotes: d.landmarkNotes } : null;
  } catch {
    return null;
  }
}
