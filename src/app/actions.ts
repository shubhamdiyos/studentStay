// src/app/actions.ts
"use server";

/**
 * Search action — a thin adapter over the AI gateway
 * (src/lib/server/ai-search-core.ts), which owns validation, identity,
 * budgets, the aiCache, the global circuit breaker and the Gemini call.
 *
 * The ranking engine remains the always-available path and Gemini an
 * optional interpretation layer; the gateway's fallback ladder is
 * absolute, so this action never throws an AI error at the user. The
 * response contract is unchanged from the pre-gateway version.
 *
 * The client may pass the signed-in user's Firebase ID token; the
 * gateway verifies it server-side and budgets the caller per-user
 * instead of per-IP. No token (or an invalid one) simply means the
 * anonymous budget applies.
 */

import { headers } from 'next/headers';
import {
  clientIpFromHeaders,
  runAiSearch,
  type SearchResponse,
} from '@/lib/server/ai-search-core';

export type { RankedResultItem, SearchResponse } from '@/lib/server/ai-search-core';

export async function performAiSearch(input: {
  query: string;
  idToken?: string;
}): Promise<SearchResponse> {
  const headerStore = await headers();
  const { response } = await runAiSearch(input, {
    ip: clientIpFromHeaders(headerStore),
  });
  return response;
}
