/**
 * Client-side rate budgets on the `rateLimits` counters
 * (docs/ARCHITECTURE_V2.md §6.2).
 *
 * One counter document per (scope, user, day): `{scope}_u_{uid}_{yyyy-mm-dd}` —
 * the key shape the security rules recognise as the caller's own. Each
 * consume runs in a transaction: read the counters, refuse if either
 * budget is spent, otherwise increment both. The rules guarantee a
 * client can only touch its own counters and that the day counter never
 * moves downward.
 *
 * The document has a single rolling-window counter (`minuteCount` /
 * `minuteWindowStart`); scopes whose burst window is an hour (enquiries)
 * reuse the same fields with a 60-minute window — the field names are
 * the storage shape, the window length is the scope's policy.
 *
 * These client checks are the friendly layer: they produce honest,
 * specific errors ("you've sent 15 enquiries today") instead of raw
 * permission failures. Server-side enforcement of the same budgets is a
 * later phase (Architecture §13); nothing here is a security boundary
 * on its own, and the rules remain the enforcement point for shape and
 * ownership.
 */

import {
  doc,
  runTransaction,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from './firebase/config';

export interface RateBudget {
  /** Counter scope, e.g. 'chat', 'enquiry', 'listing'. */
  scope: string;
  /** Maximum consumes per calendar day. */
  perDay: number;
  /** Rolling burst window. Omit for no burst limit. */
  burst?: { limit: number; windowMs: number; windowLabel: string };
  /** Human label for the action, used in refusal messages. */
  actionLabel: string;
}

export const CHAT_BUDGET: RateBudget = {
  scope: 'chat',
  perDay: 500,
  burst: { limit: 30, windowMs: 60_000, windowLabel: 'minute' },
  actionLabel: 'messages',
};

export const ENQUIRY_BUDGET: RateBudget = {
  scope: 'enquiry',
  perDay: 15,
  burst: { limit: 5, windowMs: 3_600_000, windowLabel: 'hour' },
  actionLabel: 'enquiries',
};

export const LISTING_CREATE_BUDGET: RateBudget = {
  scope: 'listing',
  perDay: 3,
  actionLabel: 'new listings',
};

export const REPORT_BUDGET: RateBudget = {
  scope: 'report',
  perDay: 10,
  actionLabel: 'reports',
};

interface CounterData {
  dayCount?: number;
  minuteCount?: number;
  minuteWindowStart?: Timestamp;
}

function dayKey(scope: string, uid: string, now: Date): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${scope}_u_${uid}_${yyyy}-${mm}-${dd}`;
}

/**
 * Consume one unit of the budget. Resolves `{ ok: true }` when the
 * action may proceed, or `{ ok: false, error }` with a user-facing
 * refusal. Fails open (ok) when Firestore is unavailable in demo mode —
 * callers only invoke this in live mode.
 */
export async function consumeRateBudget(
  uid: string,
  budget: RateBudget,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!db) return { ok: true };
  const now = new Date();
  const ref = doc(db, 'rateLimits', dayKey(budget.scope, uid, now));
  try {
    const refusal = await runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      const data = (snap.exists() ? snap.data() : {}) as CounterData;
      const dayCount = data.dayCount ?? 0;
      if (dayCount >= budget.perDay) {
        return `You have reached today's limit of ${budget.perDay} ${budget.actionLabel}. Please try again tomorrow.`;
      }
      let minuteCount = data.minuteCount ?? 0;
      let windowStart = data.minuteWindowStart ?? Timestamp.fromDate(now);
      if (budget.burst) {
        if (now.getTime() - windowStart.toMillis() > budget.burst.windowMs) {
          minuteCount = 0;
          windowStart = Timestamp.fromDate(now);
        }
        if (minuteCount >= budget.burst.limit) {
          return `You are going a little fast — the limit is ${budget.burst.limit} ${budget.actionLabel} per ${budget.burst.windowLabel}. Please wait a bit and try again.`;
        }
      }
      tx.set(ref, {
        dayCount: dayCount + 1,
        minuteCount: minuteCount + 1,
        minuteWindowStart: windowStart,
        updatedAt: serverTimestamp(),
      });
      return null;
    });
    return refusal ? { ok: false, error: refusal } : { ok: true };
  } catch {
    // A counter failure must not silently block a legitimate action in
    // this phase; the rules still bound what the write itself can do.
    return { ok: true };
  }
}
