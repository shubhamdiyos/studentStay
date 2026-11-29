/**
 * The AI search gateway — the one path every search request takes,
 * whether it arrives as the `performAiSearch` server action or as
 * POST /api/search.
 *
 * The gateway functions of docs/ARCHITECTURE_V2.md §6.1, discharged in
 * order (sequence diagram §14.1):
 *
 *   1. **Validate** — zod caps the input before any store or model work
 *      (threat model Flow 4: oversized inputs die here).
 *   2. **Identify** — a Firebase ID token, when the client sends one, is
 *      verified server-side (project-id-only Admin init; no secret).
 *      Missing/invalid token = anonymous, never an exception.
 *   3. **Budget** — per-user (10/min, 60/day) or per-IP (5/min, 30/day)
 *      counters are incremented BEFORE anything is spent. Fail-closed:
 *      a counter error serves ranker-only.
 *   4. **Cache** — a normalised-query hit in `aiCache` (24 h) returns the
 *      stored Gemini interpretation without a model call.
 *   5. **Breaker** — at 1,200 Gemini slots in a UTC day the gateway
 *      serves ranker-only until midnight UTC. A slot is reserved
 *      (counter incremented) BEFORE the model call, so a failing or
 *      slow model still spends its slot — the conservative direction.
 *   6. **Interpret** — Gemini may only interpret; its ids are
 *      intersected with the real catalogue and re-ranked by the
 *      deterministic engine, exactly as before this phase.
 *
 * The fallback ladder is absolute (§8): no key, quota exhausted, breaker
 * open, malformed model output, timeout — every failure lands on the
 * deterministic ranker, silently. Search never errors because AI failed.
 *
 * Logging is counts and outcomes only: never the query text, never an
 * IP or uid, and never anything derived from the API key (§12).
 */

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { mockProperties } from '@/lib/mock-data';
import {
  parseNaturalQuery,
  rankProperties,
  type RankedProperty,
} from '@/lib/ranking';
import type { ScoreBreakdown } from '@/lib/types';
import { AI_LIMITS } from './ai-limits';
import { verifyIdTokenSafe } from './admin';
import { getRateStore } from './rate-store';

/* ------------------------------------------------------------------ */
/* Response contract — consumed by src/app/page.tsx; unchanged by this  */
/* phase. The types live here now and src/app/actions.ts re-exports     */
/* them so existing imports keep working.                               */
/* ------------------------------------------------------------------ */

export interface RankedResultItem {
  id: string;
  score: number; // 0..1
  breakdown: ScoreBreakdown;
}

export interface SearchResponse {
  results: RankedResultItem[];
  /** Which path produced the ranking — surfaced honestly in the UI. */
  source: 'gemini' | 'ranker';
  /** True when hard constraints matched nothing and were relaxed to soft
   *  preferences so the student sees closest alternatives, not a void. */
  relaxed: boolean;
}

/** Ops-facing outcome of a gateway pass. Returned to route handlers for
 *  headers; the server action discards it to keep its contract. */
export interface AiSearchMeta {
  mode: 'gemini' | 'cache' | 'ranker' | 'limited';
  limitedBy:
    | 'user-minute'
    | 'user-day'
    | 'ip-minute'
    | 'ip-day'
    | 'breaker'
    | 'budget-error'
    | null;
  breakerOpen: boolean;
  cacheHit: boolean;
  /** Caller's day counter after this request, and its limit. */
  dayCount: number | null;
  dayLimit: number | null;
  storeBackend: 'firestore' | 'memory';
}

export interface AiSearchOutcome {
  response: SearchResponse;
  meta: AiSearchMeta;
}

/* ------------------------------------------------------------------ */

const InputSchema = z.object({
  query: z.string().trim().min(1).max(200),
  idToken: z.string().max(4096).optional(),
});

const toItems = (ranked: RankedProperty[]): RankedResultItem[] =>
  ranked.map(r => ({ id: r.property.id, score: r.score, breakdown: r.breakdown }));

/** The deterministic path — the system of record for ordering (§1.3). */
function rankerSearch(query: string): SearchResponse {
  const criteria = parseNaturalQuery(query);
  const strict = rankProperties(mockProperties, criteria);
  if (strict.length > 0) return { results: toItems(strict), source: 'ranker', relaxed: false };

  // Relaxation: keep only the soft signals (amenities named in the query)
  // and rank everything against them.
  const relaxed = rankProperties(mockProperties, {
    preferredAmenities: criteria.preferredAmenities,
  });
  return { results: toItems(relaxed.slice(0, 12)), source: 'ranker', relaxed: true };
}

/** Rank the catalogue subset a Gemini interpretation pointed at. Null
 *  when the interpretation intersects nothing — the caller falls back. */
function geminiStyleResults(query: string, ids: string[]): SearchResponse | null {
  const aiIds = new Set(ids);
  if (aiIds.size === 0) return null;
  const candidates = mockProperties.filter(p => aiIds.has(p.id));
  const ranked = rankProperties(candidates, parseNaturalQuery(query));
  if (ranked.length === 0) return null;
  return { results: toItems(ranked), source: 'gemini', relaxed: false };
}

export function normaliseQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** aiCache key: SHA-256 of the normalised query (§5.1). */
export function cacheKeyFor(query: string): string {
  return createHash('sha256').update(normaliseQuery(query)).digest('hex');
}

function ipKey(ip: string): string {
  return createHash('sha256').update(ip).digest('hex');
}

/** UTC day stamp — counter documents roll over at midnight UTC. */
export function utcDayStamp(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * Best-effort client IP from proxy headers. Netlify sets
 * `x-forwarded-for`; the first entry is the client. The value is only
 * ever used hashed (Firestore key) or as an in-memory map key — it is
 * never logged and never stored raw.
 */
export function clientIpFromHeaders(headers: {
  get(name: string): string | null;
}): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return headers.get('x-real-ip')?.trim() || 'unknown';
}

function logOutcome(meta: AiSearchMeta): void {
  // Counts and outcomes only (§12): no query, no IP, no uid, no key.
  console.info(
    JSON.stringify({
      action: 'ai-search',
      mode: meta.mode,
      limitedBy: meta.limitedBy,
      breakerOpen: meta.breakerOpen,
      cacheHit: meta.cacheHit,
      backend: meta.storeBackend,
    }),
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('gemini-timeout')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */

export async function runAiSearch(
  rawInput: unknown,
  context: { ip: string },
): Promise<AiSearchOutcome> {
  const store = getRateStore();
  const baseMeta: AiSearchMeta = {
    mode: 'ranker',
    limitedBy: null,
    breakerOpen: false,
    cacheHit: false,
    dayCount: null,
    dayLimit: null,
    storeBackend: store.backend,
  };

  /* 1 — Validate. Invalid input never reaches a counter or the model;
   *     the action contract forbids surfacing an error, so the ranker
   *     answers on a best-effort (length-capped) reading of the query. */
  const parsed = InputSchema.safeParse(rawInput);
  if (!parsed.success) {
    const rawQuery =
      typeof (rawInput as { query?: unknown } | null)?.query === 'string'
        ? ((rawInput as { query: string }).query ?? '').slice(0, 200)
        : '';
    const meta = { ...baseMeta };
    logOutcome(meta);
    return {
      response: rawQuery
        ? rankerSearch(rawQuery)
        : { results: [], source: 'ranker', relaxed: false },
      meta,
    };
  }
  const { query } = parsed.data;

  /* 2 — Identify. */
  const uid = await verifyIdTokenSafe(parsed.data.idToken);
  const now = Date.now();
  const day = utcDayStamp(now);
  const subjectKey = uid
    ? `ai_u_${uid}_${day}`
    : `ai_ip_${ipKey(context.ip)}_${day}`;
  const perMinute = uid ? AI_LIMITS.userPerMinute : AI_LIMITS.ipPerMinute;
  const perDay = uid ? AI_LIMITS.userPerDay : AI_LIMITS.ipPerDay;
  const meta: AiSearchMeta = { ...baseMeta, dayLimit: perDay };

  /* 3 — Budget, counted BEFORE any cache or Gemini work. Fail-closed. */
  let hit;
  try {
    hit = await store.hit(subjectKey, perMinute, perDay, now);
  } catch {
    const limited: AiSearchMeta = { ...meta, mode: 'limited', limitedBy: 'budget-error' };
    logOutcome(limited);
    return { response: rankerSearch(query), meta: limited };
  }
  meta.dayCount = hit.dayCount;
  if (!hit.allowed) {
    const limited: AiSearchMeta = {
      ...meta,
      mode: 'limited',
      limitedBy: `${uid ? 'user' : 'ip'}-${hit.limitedBy ?? 'day'}` as AiSearchMeta['limitedBy'],
    };
    logOutcome(limited);
    return { response: rankerSearch(query), meta: limited };
  }

  /* 4 — Cache. A hit spends no Gemini slot and ignores the breaker:
   *     the interpretation already exists, serving it costs nothing. */
  const cacheKey = cacheKeyFor(query);
  let cachedIds: string[] | null = null;
  try {
    cachedIds = await store.getCache(cacheKey, now);
  } catch {
    cachedIds = null; // a cache failure is a miss, never an error
  }
  if (cachedIds) {
    const response = geminiStyleResults(query, cachedIds);
    if (response) {
      const hitMeta: AiSearchMeta = { ...meta, mode: 'cache', cacheHit: true };
      logOutcome(hitMeta);
      return { response, meta: hitMeta };
    }
  }

  /* 5 — Breaker: peek, then reserve a slot BEFORE the model call. */
  const globalKey = `global_ai_${day}`;
  let globalCount: number;
  try {
    globalCount = await store.peekDayCount(globalKey);
  } catch {
    const limited: AiSearchMeta = { ...meta, mode: 'limited', limitedBy: 'budget-error' };
    logOutcome(limited);
    return { response: rankerSearch(query), meta: limited };
  }
  if (globalCount >= AI_LIMITS.globalDailyBreaker) {
    const limited: AiSearchMeta = {
      ...meta,
      mode: 'limited',
      limitedBy: 'breaker',
      breakerOpen: true,
    };
    logOutcome(limited);
    return { response: rankerSearch(query), meta: limited };
  }
  try {
    await store.hit(globalKey, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, now);
  } catch {
    const limited: AiSearchMeta = { ...meta, mode: 'limited', limitedBy: 'budget-error' };
    logOutcome(limited);
    return { response: rankerSearch(query), meta: limited };
  }

  /* 6 — Interpret, if a key exists. The key is read here, server-side
   *     only; it is never logged and never leaves this module. */
  const hasKey = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  if (!hasKey) {
    logOutcome(meta);
    return { response: rankerSearch(query), meta };
  }
  try {
    // Imported lazily so the Genkit/Gemini stack is only initialised
    // when a key actually exists.
    const { semanticSearch } = await import('@/ai/flows/semantic-search');
    const aiResults = await withTimeout(
      semanticSearch({ query, campus: 'Sharda University' }),
      AI_LIMITS.geminiTimeoutMs,
    );
    const ids = aiResults.map(r => r.id);
    if (ids.length > 0) {
      try {
        await store.setCache(cacheKey, ids, Date.now(), AI_LIMITS.cacheTtlMs);
      } catch {
        /* a cache write failure costs a future hit, nothing more */
      }
      const response = geminiStyleResults(query, ids);
      if (response) {
        const geminiMeta: AiSearchMeta = { ...meta, mode: 'gemini' };
        logOutcome(geminiMeta);
        return { response, meta: geminiMeta };
      }
    }
    logOutcome(meta);
    return { response: rankerSearch(query), meta };
  } catch {
    // Deliberately silent (no error object logged — it can carry request
    // detail): a failed AI layer must never surface to a student.
    logOutcome(meta);
    return { response: rankerSearch(query), meta };
  }
}
