/**
 * POST /api/search — the HTTP face of the AI search gateway.
 *
 * The search UI uses the `performAiSearch` server action; this route
 * runs the identical gateway core (src/lib/server/ai-search-core.ts) so
 * scripts and future clients get the same validation, budgets, cache,
 * circuit breaker and fallback ladder — and so the burst test
 * (scripts/burst-test.mjs) can prove the limiter over real HTTP.
 *
 * Responses carry ops headers: X-AI-Mode (gemini | cache | ranker |
 * limited), X-AI-Limited-By when a budget bound, X-AI-Breaker, and the
 * caller's own day-budget X-RateLimit-Limit / -Remaining (the caller's
 * own numbers, the standard rate-limit header pattern — nothing about
 * anyone else, and nothing internal).
 *
 * A limited caller is NOT an error: the architecture's rule is
 * ranker-only results, never a failed search (§6.2). Only a malformed
 * request body earns a 400, with a generic message.
 */

import { NextResponse, type NextRequest } from 'next/server';
import {
  clientIpFromHeaders,
  runAiSearch,
} from '@/lib/server/ai-search-core';

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const { response, meta } = await runAiSearch(body, {
    ip: clientIpFromHeaders(request.headers),
  });

  const res = NextResponse.json(response);
  res.headers.set('X-AI-Mode', meta.mode);
  res.headers.set('X-AI-Breaker', meta.breakerOpen ? 'open' : 'closed');
  if (meta.limitedBy) res.headers.set('X-AI-Limited-By', meta.limitedBy);
  if (meta.dayLimit !== null && meta.dayCount !== null) {
    res.headers.set('X-RateLimit-Limit', String(meta.dayLimit));
    res.headers.set(
      'X-RateLimit-Remaining',
      String(Math.max(0, meta.dayLimit - meta.dayCount)),
    );
  }
  return res;
}
