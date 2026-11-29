/**
 * AI gateway limiter unit tests — pure, no emulator, no network.
 *
 * These pin the budget arithmetic of docs/ARCHITECTURE_V2.md §6.2
 * (rolling minute window, day cap, increment-then-check, cache TTL)
 * against the in-memory store. The end-to-end proof over real HTTP —
 * including the global circuit breaker — is scripts/burst-test.mjs;
 * the Firestore backend shares this file's semantics via nextCounts /
 * toResult and is exercised against the emulator in the gateway's
 * design, with the memory backend as the deployed fallback.
 */

import { describe, expect, it } from 'vitest';
import { MemoryRateStore } from '@/lib/server/rate-store';
import { cacheKeyFor, normaliseQuery, utcDayStamp } from '@/lib/server/ai-search-core';

const T0 = Date.UTC(2026, 10, 29, 12, 0, 0); // 2026-11-29 12:00 UTC

describe('MemoryRateStore budgets', () => {
  it('allows up to the per-minute cap, then refuses within the minute', async () => {
    const store = new MemoryRateStore();
    for (let i = 1; i <= 5; i++) {
      const hit = await store.hit('k', 5, 30, T0 + i);
      expect(hit.allowed).toBe(true);
      expect(hit.minuteCount).toBe(i);
    }
    const sixth = await store.hit('k', 5, 30, T0 + 6);
    expect(sixth.allowed).toBe(false);
    expect(sixth.limitedBy).toBe('minute');
  });

  it('resets the minute window after 60 s but keeps the day count', async () => {
    const store = new MemoryRateStore();
    for (let i = 0; i < 5; i++) await store.hit('k', 5, 30, T0 + i);
    const after = await store.hit('k', 5, 30, T0 + 61_000);
    expect(after.allowed).toBe(true);
    expect(after.minuteCount).toBe(1);
    expect(after.dayCount).toBe(6);
  });

  it('refuses at the day cap even when the minute budget is generous', async () => {
    const store = new MemoryRateStore();
    for (let i = 0; i < 8; i++) {
      const hit = await store.hit('k', 1000, 8, T0 + i * 1000);
      expect(hit.allowed).toBe(true);
    }
    const ninth = await store.hit('k', 1000, 8, T0 + 9000);
    expect(ninth.allowed).toBe(false);
    expect(ninth.limitedBy).toBe('day');
    expect(ninth.dayCount).toBe(9);
  });

  it('counts refused requests too (a flood stays limited, not free)', async () => {
    const store = new MemoryRateStore();
    for (let i = 0; i < 5; i++) await store.hit('k', 5, 30, T0 + i);
    const a = await store.hit('k', 5, 30, T0 + 10);
    const b = await store.hit('k', 5, 30, T0 + 11);
    expect(a.dayCount).toBe(6);
    expect(b.dayCount).toBe(7);
    expect(b.allowed).toBe(false);
  });

  it('keeps subjects independent', async () => {
    const store = new MemoryRateStore();
    for (let i = 0; i < 5; i++) await store.hit('a', 5, 30, T0 + i);
    const other = await store.hit('b', 5, 30, T0);
    expect(other.allowed).toBe(true);
    expect(other.dayCount).toBe(1);
  });

  it('peekDayCount reads without incrementing (breaker check)', async () => {
    const store = new MemoryRateStore();
    await store.hit('global', 1_000_000, 1_000_000, T0);
    await store.hit('global', 1_000_000, 1_000_000, T0);
    expect(await store.peekDayCount('global')).toBe(2);
    expect(await store.peekDayCount('global')).toBe(2);
    expect(await store.peekDayCount('never-touched')).toBe(0);
  });
});

describe('aiCache semantics', () => {
  it('serves a hit inside the TTL and a miss after it', async () => {
    const store = new MemoryRateStore();
    await store.setCache('c', ['1', '2'], T0, 24 * 60 * 60 * 1000);
    expect(await store.getCache('c', T0 + 60_000)).toEqual(['1', '2']);
    expect(await store.getCache('c', T0 + 24 * 60 * 60 * 1000 + 1)).toBeNull();
    expect(await store.getCache('absent', T0)).toBeNull();
  });
});

describe('cache keys and day stamps', () => {
  it('normalises case and whitespace so near-identical queries share a key', () => {
    expect(normaliseQuery('  Girls   PG near Sharda ')).toBe('girls pg near sharda');
    expect(cacheKeyFor('Girls PG with food')).toBe(cacheKeyFor(' girls  pg with food '));
    expect(cacheKeyFor('boys hostel')).not.toBe(cacheKeyFor('girls hostel'));
  });

  it('stamps the UTC day', () => {
    expect(utcDayStamp(T0)).toBe('2026-11-29');
    expect(utcDayStamp(Date.UTC(2026, 10, 29, 23, 59, 59))).toBe('2026-11-29');
    expect(utcDayStamp(Date.UTC(2026, 10, 30, 0, 0, 0))).toBe('2026-11-30');
  });
});
