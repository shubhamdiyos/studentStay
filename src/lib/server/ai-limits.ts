/**
 * AI search budgets — docs/ARCHITECTURE_V2.md §6.2 / §8, threat model
 * Flow 4. These numbers are the contract; the environment overrides exist
 * so the burst test (scripts/burst-test.mjs) and staging drills can lower
 * a threshold temporarily and watch the limiter engage, exactly as the
 * implementation plan's Phase 6 verification prescribes. Production sets
 * none of them and gets the architecture's values.
 */

function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export const AI_LIMITS = {
  /** Signed-in callers: 10/min, 60/day. */
  userPerMinute: intFromEnv('AI_USER_PER_MINUTE', 10),
  userPerDay: intFromEnv('AI_USER_PER_DAY', 60),
  /** Anonymous callers (budget keyed by hashed IP): 5/min, 30/day. */
  ipPerMinute: intFromEnv('AI_IP_PER_MINUTE', 5),
  ipPerDay: intFromEnv('AI_IP_PER_DAY', 30),
  /**
   * Global circuit breaker: at this many Gemini call slots in a UTC day
   * the endpoint serves ranker-only until midnight UTC. 1,200 = 80% of
   * the gemini-2.0-flash free ceiling (1,500/day at the time of writing).
   */
  globalDailyBreaker: intFromEnv('AI_GLOBAL_DAILY_BREAKER', 1200),
  /** aiCache entries are honoured for 24 h, then ignored (lazy expiry). */
  cacheTtlMs: 24 * 60 * 60 * 1000,
  /** A Gemini call that has not answered in this long is abandoned to
   *  the fallback ladder; search latency is a product feature. */
  geminiTimeoutMs: 10_000,
} as const;
