/**
 * Backwards-compatible name for the transit dataset. Phase 4
 * generalised "metro" to transit (metro / rail / brt, per hub) — the
 * canonical module is src/lib/transit.ts; this re-export keeps the
 * brief's original path working.
 */
export * from './transit';
