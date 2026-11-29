/**
 * Storage behind the AI gateway's budgets and response cache
 * (docs/ARCHITECTURE_V2.md §5.1 `rateLimits/{key}` + `aiCache/{sha256}`,
 * §6.2 enforcement shape).
 *
 * Two backends behind one interface:
 *
 * - **Firestore** — used when the deployment provides Admin credentials
 *   (see admin.ts). Counters are checked and incremented in a single
 *   transaction per key, as §6.2 prescribes. This is the exact path.
 * - **In-memory** — used in demo mode and in any deployment without
 *   Admin credentials. Counters are exact *per server instance*; a
 *   serverless fleet under-counts across instances, so the per-user and
 *   per-IP budgets become best-effort and the global breaker trips late
 *   rather than never. That is a deliberate, documented degradation —
 *   the alternative (no counters at all) is the wide-open endpoint this
 *   phase replaces. Behaviour on the request path is identical either
 *   way, and a store *error* is fail-closed in the caller (§6.2).
 *
 * Keys embed the UTC day (`ai_u_<uid>_2026-11-29`,
 * `ai_ip_<sha256(ip)>_2026-11-29`, `global_ai_2026-11-29`), so a new day
 * is a new document and nothing needs resetting.
 */

import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { getAdminFirestore } from './admin';

export interface HitResult {
  allowed: boolean;
  /** Which budget bound, when `allowed` is false. Minute is reported
   *  first when both trip — it is the one that recovers soonest. */
  limitedBy: 'minute' | 'day' | null;
  dayCount: number;
  minuteCount: number;
}

export interface RateStore {
  readonly backend: 'firestore' | 'memory';
  /**
   * Increment the counter for `key` (rolling 60 s minute window + the
   * day total carried by the key itself) and report whether the caller
   * is still within both budgets. Increment-then-check: a refused
   * request still counts, which is what makes a flood self-limiting
   * instead of free to retry.
   */
  hit(
    key: string,
    perMinute: number,
    perDay: number,
    now: number,
  ): Promise<HitResult>;
  /** Day total for `key` without incrementing (breaker check). */
  peekDayCount(key: string): Promise<number>;
  /** Cached Gemini interpretation (listing ids) or null on miss/expiry. */
  getCache(key: string, now: number): Promise<string[] | null>;
  setCache(key: string, ids: string[], now: number, ttlMs: number): Promise<void>;
}

const MINUTE_MS = 60_000;

function nextCounts(
  prev: { dayCount: number; minuteCount: number; minuteWindowStart: number } | null,
  now: number,
): { dayCount: number; minuteCount: number; minuteWindowStart: number } {
  let minuteCount = prev?.minuteCount ?? 0;
  let minuteWindowStart = prev?.minuteWindowStart ?? now;
  if (now - minuteWindowStart >= MINUTE_MS) {
    minuteCount = 0;
    minuteWindowStart = now;
  }
  return {
    dayCount: (prev?.dayCount ?? 0) + 1,
    minuteCount: minuteCount + 1,
    minuteWindowStart,
  };
}

function toResult(
  counts: { dayCount: number; minuteCount: number },
  perMinute: number,
  perDay: number,
): HitResult {
  const overMinute = counts.minuteCount > perMinute;
  const overDay = counts.dayCount > perDay;
  return {
    allowed: !overMinute && !overDay,
    limitedBy: overMinute ? 'minute' : overDay ? 'day' : null,
    dayCount: counts.dayCount,
    minuteCount: counts.minuteCount,
  };
}

/* ------------------------------------------------------------------ */
/* In-memory backend                                                    */
/* ------------------------------------------------------------------ */

interface MemoryCounter {
  dayCount: number;
  minuteCount: number;
  minuteWindowStart: number;
}

export class MemoryRateStore implements RateStore {
  readonly backend = 'memory' as const;
  private counters = new Map<string, MemoryCounter>();
  private cache = new Map<string, { ids: string[]; expiresAt: number }>();

  async hit(
    key: string,
    perMinute: number,
    perDay: number,
    now: number,
  ): Promise<HitResult> {
    // Synchronous body: no await between read and write, so concurrent
    // requests in this process cannot interleave inside a hit.
    const counts = nextCounts(this.counters.get(key) ?? null, now);
    this.counters.set(key, counts);
    return toResult(counts, perMinute, perDay);
  }

  async peekDayCount(key: string): Promise<number> {
    return this.counters.get(key)?.dayCount ?? 0;
  }

  async getCache(key: string, now: number): Promise<string[] | null> {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.cache.delete(key);
      return null;
    }
    return entry.ids;
  }

  async setCache(key: string, ids: string[], now: number, ttlMs: number): Promise<void> {
    this.cache.set(key, { ids, expiresAt: now + ttlMs });
  }
}

/* ------------------------------------------------------------------ */
/* Firestore backend                                                    */
/* ------------------------------------------------------------------ */

export class FirestoreRateStore implements RateStore {
  readonly backend = 'firestore' as const;

  constructor(private db: Firestore) {}

  async hit(
    key: string,
    perMinute: number,
    perDay: number,
    now: number,
  ): Promise<HitResult> {
    const ref = this.db.doc(`rateLimits/${key}`);
    const counts = await this.db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const data = snap.exists ? snap.data() : undefined;
      const prev = data
        ? {
            dayCount: Number(data.dayCount ?? 0),
            minuteCount: Number(data.minuteCount ?? 0),
            minuteWindowStart:
              typeof data.minuteWindowStart?.toMillis === 'function'
                ? data.minuteWindowStart.toMillis()
                : now,
          }
        : null;
      const next = nextCounts(prev, now);
      tx.set(
        ref,
        {
          dayCount: next.dayCount,
          minuteCount: next.minuteCount,
          minuteWindowStart: new Date(next.minuteWindowStart),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      return next;
    });
    return toResult(counts, perMinute, perDay);
  }

  async peekDayCount(key: string): Promise<number> {
    const snap = await this.db.doc(`rateLimits/${key}`).get();
    if (!snap.exists) return 0;
    return Number(snap.data()?.dayCount ?? 0);
  }

  async getCache(key: string, now: number): Promise<string[] | null> {
    const snap = await this.db.doc(`aiCache/${key}`).get();
    if (!snap.exists) return null;
    const data = snap.data();
    const expiresAt = Number(data?.expiresAt ?? 0);
    if (expiresAt <= now) return null; // lazy expiry, §5.1
    const ids = data?.listingIds;
    return Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : null;
  }

  async setCache(key: string, ids: string[], now: number, ttlMs: number): Promise<void> {
    await this.db.doc(`aiCache/${key}`).set({
      listingIds: ids,
      createdAt: now,
      expiresAt: now + ttlMs,
    });
  }
}

/* ------------------------------------------------------------------ */

let selected: RateStore | null = null;

export function getRateStore(): RateStore {
  if (selected) return selected;
  const db = getAdminFirestore();
  selected = db ? new FirestoreRateStore(db) : new MemoryRateStore();
  return selected;
}
