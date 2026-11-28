// src/app/actions.ts
"use server";

/**
 * Search actions.
 *
 * The ranking engine (src/lib/ranking.ts) is the always-available path: it
 * needs no API key and never throws an error at the user. The Genkit /
 * Gemini semantic-search flow is an *optional interpretation layer* on top:
 *
 *   - No GEMINI_API_KEY (or GOOGLE_API_KEY) in the environment → the query
 *     is parsed deterministically and ranked by the engine. No error UI.
 *   - Key present → Gemini interprets the query; whatever listing ids it
 *     returns are intersected with the dataset and *re-ranked by the
 *     engine*, so scores stay comparable across both paths.
 *   - Gemini call fails for any reason → silent fallback to the engine.
 */

import { mockProperties } from '@/lib/mock-data';
import {
  parseNaturalQuery,
  rankProperties,
  type RankedProperty,
} from '@/lib/ranking';
import type { ScoreBreakdown } from '@/lib/types';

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

const toItems = (ranked: RankedProperty[]): RankedResultItem[] =>
  ranked.map(r => ({ id: r.property.id, score: r.score, breakdown: r.breakdown }));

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

export async function performAiSearch(input: { query: string }): Promise<SearchResponse> {
  const query = (input.query ?? '').trim();
  if (!query) return { results: [], source: 'ranker', relaxed: false };

  const hasKey = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  if (!hasKey) return rankerSearch(query);

  try {
    // Imported lazily so the Genkit/Gemini stack is only initialised when
    // a key actually exists.
    const { semanticSearch } = await import('@/ai/flows/semantic-search');
    const aiResults = await semanticSearch({ query, campus: 'Sharda University' });
    const aiIds = new Set(aiResults.map(r => r.id));
    if (aiIds.size === 0) return rankerSearch(query);

    const candidates = mockProperties.filter(p => aiIds.has(p.id));
    const ranked = rankProperties(candidates, parseNaturalQuery(query));
    if (ranked.length === 0) return rankerSearch(query);
    return { results: toItems(ranked), source: 'gemini', relaxed: false };
  } catch (e) {
    // Deliberately silent: a missing/failed AI layer must never surface
    // as an error to a student searching for a room.
    console.warn('Semantic search unavailable, using ranking engine:', e instanceof Error ? e.message : e);
    return rankerSearch(query);
  }
}
