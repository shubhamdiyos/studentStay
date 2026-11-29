#!/usr/bin/env node
/**
 * Burst test — the Phase 3 proof for the AI search gateway
 * (docs/ARCHITECTURE_V2.md §6.2, docs/audit/IMPLEMENTATION_PLAN.md
 * Phase 6 verification).
 *
 * Starts the production server locally with NO Gemini key and hammers
 * POST /api/search from one client, asserting:
 *   (i)   every response succeeds with ranker results — a limited
 *         caller is degraded, never errored;
 *   (ii)  the limiter engages at the documented thresholds — per-IP
 *         5/min (phase 1), per-IP 30/day lowered to 8 via env (phase 2),
 *         and the global circuit breaker lowered to 3 via env
 *         (phase 3), each observed through the X-AI-Limited-By /
 *         X-AI-Breaker / X-RateLimit-Remaining headers;
 *   (iii) no response leaks internals — bodies carry exactly the
 *         SearchResponse contract keys, no error text, no stack.
 *
 * Threshold overrides use the gateway's own env knobs
 * (src/lib/server/ai-limits.ts) — the same mechanism the implementation
 * plan prescribes for the breaker drill. Production sets none of them.
 *
 * Prerequisite: a production build (the script builds one if .next is
 * missing). Run:  node scripts/burst-test.mjs
 * Exit code 0 = every assertion held.
 */

import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = new URL('..', import.meta.url).pathname;
const CLIENT_IP = '203.0.113.7'; // TEST-NET-3, documentation range

let failures = 0;
function check(label, condition, detail = '') {
  const mark = condition ? 'PASS' : 'FAIL';
  if (!condition) failures += 1;
  console.log(`  [${mark}] ${label}${detail ? ` — ${detail}` : ''}`);
}

async function startServer(port, extraEnv) {
  const env = { ...process.env, ...extraEnv, PORT: String(port) };
  delete env.GEMINI_API_KEY;
  delete env.GOOGLE_API_KEY;
  const child = spawn('npx', ['next', 'start', '-p', String(port)], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr.on('data', d => process.stderr.write(`[server] ${d}`));
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/`, { redirect: 'manual' });
      if (res.status < 500) return child;
    } catch {
      /* not up yet */
    }
    await sleep(750);
  }
  child.kill('SIGKILL');
  throw new Error(`server on :${port} did not become ready`);
}

async function stopServer(child) {
  child.kill('SIGTERM');
  await Promise.race([
    new Promise(resolve => child.once('exit', resolve)),
    sleep(5_000).then(() => child.kill('SIGKILL')),
  ]);
  await sleep(400); // let the port release before the next phase
}

async function search(port, query, ip = CLIENT_IP) {
  const res = await fetch(`http://127.0.0.1:${port}/api/search`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ query }),
  });
  const body = await res.json().catch(() => null);
  return {
    status: res.status,
    mode: res.headers.get('x-ai-mode'),
    limitedBy: res.headers.get('x-ai-limited-by'),
    breaker: res.headers.get('x-ai-breaker'),
    remaining: res.headers.get('x-ratelimit-remaining'),
    body,
  };
}

function assertContract(label, r) {
  check(`${label}: HTTP 200`, r.status === 200, `got ${r.status}`);
  check(
    `${label}: ranker results present`,
    Array.isArray(r.body?.results) && r.body.results.length > 0 && r.body.source === 'ranker',
    `${r.body?.results?.length ?? 0} results, source=${r.body?.source}`,
  );
  const keys = Object.keys(r.body ?? {}).sort().join(',');
  check(
    `${label}: body is exactly the SearchResponse contract (no internals)`,
    keys === 'relaxed,results,source',
    `keys=${keys}`,
  );
}

async function phase1() {
  console.log('\nPhase 1 — default budgets (anon 5/min, 30/day), 12 rapid unique queries');
  const child = await startServer(3211, {});
  try {
    const rows = [];
    for (let i = 1; i <= 12; i++) {
      rows.push(await search(3211, `girls pg with food under 9000 zzp1-${i}`));
    }
    rows.forEach((r, idx) => {
      console.log(
        `  req ${String(idx + 1).padStart(2)}: mode=${r.mode} limitedBy=${r.limitedBy ?? '-'} remaining=${r.remaining} results=${r.body?.results?.length}`,
      );
      assertContract(`req ${idx + 1}`, r);
      if (idx < 5) {
        check(`req ${idx + 1}: not limited`, r.mode !== 'limited');
      } else {
        check(
          `req ${idx + 1}: limited by ip-minute at the documented threshold`,
          r.mode === 'limited' && r.limitedBy === 'ip-minute',
          `mode=${r.mode} limitedBy=${r.limitedBy}`,
        );
      }
    });
  } finally {
    await stopServer(child);
  }
}

async function phase2() {
  console.log('\nPhase 2 — per-IP day budget lowered to 8 (AI_IP_PER_DAY=8), minute budget lifted');
  const child = await startServer(3212, { AI_IP_PER_MINUTE: '1000', AI_IP_PER_DAY: '8' });
  try {
    const rows = [];
    for (let i = 1; i <= 12; i++) {
      rows.push(await search(3212, `boys hostel with wifi under 7000 zzp2-${i}`));
      await sleep(120);
    }
    rows.forEach((r, idx) => {
      console.log(
        `  req ${String(idx + 1).padStart(2)}: mode=${r.mode} limitedBy=${r.limitedBy ?? '-'} remaining=${r.remaining} results=${r.body?.results?.length}`,
      );
      assertContract(`req ${idx + 1}`, r);
      if (idx < 8) {
        check(`req ${idx + 1}: not limited`, r.mode !== 'limited');
        check(
          `req ${idx + 1}: X-RateLimit-Remaining counts down`,
          r.remaining === String(7 - idx),
          `remaining=${r.remaining}`,
        );
      } else {
        check(
          `req ${idx + 1}: limited by ip-day at the lowered threshold`,
          r.mode === 'limited' && r.limitedBy === 'ip-day',
          `mode=${r.mode} limitedBy=${r.limitedBy}`,
        );
        check(`req ${idx + 1}: remaining pinned at 0`, r.remaining === '0');
      }
    });
  } finally {
    await stopServer(child);
  }
}

async function phase3() {
  console.log('\nPhase 3 — global circuit breaker lowered to 3 (AI_GLOBAL_DAILY_BREAKER=3), caller budgets lifted');
  const child = await startServer(3213, {
    AI_IP_PER_MINUTE: '1000',
    AI_IP_PER_DAY: '1000',
    AI_GLOBAL_DAILY_BREAKER: '3',
  });
  try {
    const rows = [];
    for (let i = 1; i <= 6; i++) {
      rows.push(await search(3213, `single room near campus zzp3-${i}`));
      await sleep(120);
    }
    rows.forEach((r, idx) => {
      console.log(
        `  req ${String(idx + 1).padStart(2)}: mode=${r.mode} limitedBy=${r.limitedBy ?? '-'} breaker=${r.breaker} results=${r.body?.results?.length}`,
      );
      assertContract(`req ${idx + 1}`, r);
      if (idx < 3) {
        check(`req ${idx + 1}: breaker closed, ranker serves`, r.mode === 'ranker' && r.breaker === 'closed');
      } else {
        check(
          `req ${idx + 1}: breaker open at the lowered threshold, ranker still serves`,
          r.mode === 'limited' && r.limitedBy === 'breaker' && r.breaker === 'open',
          `mode=${r.mode} limitedBy=${r.limitedBy} breaker=${r.breaker}`,
        );
      }
    });
  } finally {
    await stopServer(child);
  }
}

if (!existsSync(`${ROOT}.next/BUILD_ID`)) {
  console.log('No production build found — running `npm run build` first…');
  execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });
}

console.log('Burst test: AI search gateway, no Gemini key, one client IP');
await phase1();
await phase2();
await phase3();

console.log(failures === 0 ? '\nBURST TEST: ALL ASSERTIONS PASSED' : `\nBURST TEST: ${failures} ASSERTION(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
