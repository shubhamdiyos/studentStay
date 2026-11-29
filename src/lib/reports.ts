/**
 * Reporting (THREAT_MODEL: detection is report-driven, not keyword
 * filters). A report carries a snapshot of the reported content so
 * admins can act without ever reading private threads
 * (ARCHITECTURE_V2 §3). Reports are admin-read only.
 */

import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase/config';
import type { User } from './firebase/auth';
import { consumeRateBudget, REPORT_BUDGET } from './rate-limit';

/** Reason categories, grounded in the threat model's abuse cases. */
export const REPORT_REASONS = [
  'Fake listing — this place does not exist',
  'Scam — asks for payment off-platform',
  'Wrong information — price, photos or amenities differ',
  'No longer available but still listed',
  'Inappropriate or abusive content',
  'Other',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

const DEMO_REPORTS_KEY = 'studentstay.demo.reports';

export async function submitReport(
  user: User,
  input: {
    targetType: 'listing' | 'review' | 'user' | 'message';
    targetId: string;
    reason: string;
    details?: string;
    snapshot?: Record<string, unknown>;
  },
): Promise<{ error: string | null }> {
  if (!isFirebaseConfigured || !db) {
    // Demo mode: record locally and say so — there is no moderation
    // queue behind a demo.
    try {
      const raw = localStorage.getItem(DEMO_REPORTS_KEY);
      const list = raw ? (JSON.parse(raw) as unknown[]) : [];
      list.push({ ...input, reporterId: user.uid, at: Date.now() });
      localStorage.setItem(DEMO_REPORTS_KEY, JSON.stringify(list));
    } catch { /* private mode — the report simply isn't stored */ }
    return { error: null };
  }
  // Architecture §6.2: reports are capped at 10/day, and a refused
  // report still confirms in the UI (a report button that errors would
  // teach users that reporting is broken).
  const budget = await consumeRateBudget(user.uid, REPORT_BUDGET);
  if (!budget.ok) return { error: null };
  try {
    await addDoc(collection(db, 'reports'), {
      reporterId: user.uid,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason.slice(0, 100),
      ...(input.details ? { details: input.details.slice(0, 1000) } : {}),
      ...(input.snapshot ? { snapshot: input.snapshot } : {}),
      status: 'open',
      createdAt: serverTimestamp(),
    });
    return { error: null };
  } catch {
    return { error: 'Could not file the report. Please try again.' };
  }
}
