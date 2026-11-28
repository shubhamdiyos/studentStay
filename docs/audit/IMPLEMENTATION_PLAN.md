# StudentStay — Implementation Plan (Production Build)

**Date:** 28 November 2026 · **Derived from:** `FEATURE_GAP.md`,
`THREAT_MODEL.md`, `DESIGN_BENCHMARK.md`, and the target design in
`docs/ARCHITECTURE_V2.md`. **Rules of the build:** no phase merges without
its verification evidence; every Firestore collection ships with its
security rules and emulator tests in the same change; an endpoint without
a rate budget from Architecture §6.2 does not get built; the ranking
evaluation (`scripts/evaluate.ts`) is re-run at every phase that touches
discovery and must not regress below Precision@5 0.792 / nDCG@5 1.000.

Sizes are relative (S ≈ a day, M ≈ several days, L ≈ a week-plus of
agent work). Quota figures are the free-tier consumption the phase itself
causes (development + verification), not steady-state running costs —
those are budgeted in Architecture §6.3.

---

## Phase 0 — Owner setup (OWNER STEPS, blocks everything)

Nothing in this phase is code. Each step is written so the owner can do
it in one sitting of roughly 30–40 minutes.

1. **Create the Firebase project.** Go to https://console.firebase.google.com
   → *Add project* → name it `studentstay-prod` → disable Google Analytics
   (not needed) → Create. In the project: **Build → Authentication →
   Get started**, then enable the **Email/Password** and **Google**
   providers. Then **Build → Firestore Database → Create database** →
   *Start in production mode* → region **`asia-south1` (Mumbai)**.
2. **Register the web app.** Project settings (gear icon) → *Your apps* →
   Web (`</>`) → nickname `studentstay-web` → Register. Firebase shows a
   `firebaseConfig` object; copy its six values for step 5. (These values
   are identifiers, not secrets — but we still keep them in env vars.)
3. **Storage decision point.** **Build → Storage → Get started.** If it
   offers a no-cost bucket, create it and stop. If it demands the Blaze
   plan: **do not add a card.** Note what the screen said and choose the
   Cloudinary free-tier fallback instead (Architecture §9) — sign up at
   cloudinary.com with the same Google account and note the cloud name;
   the build treats it as configuration.
4. **Fresh Gemini key.** Go to https://aistudio.google.com/apikey →
   *Create API key* → create it in the same Google Cloud project if
   offered. **Do not reuse any older key** — keys from this repository's
   early history were public and are burned. Also open the AI Studio
   rate-limits page and note the current free-tier figures for
   gemini-2.0-flash (requests/minute and requests/day); the Architecture
   budgets assume 15/min and 1,500/day and must be adjusted if the page
   says otherwise.
5. **Netlify environment variables.** Netlify → site
   `studentstaysharda` → *Site configuration → Environment variables* →
   add: `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`,
   `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`,
   `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`
   (from step 2), and `GEMINI_API_KEY` (from step 4 — server-only, never
   paste it into chat, a file, or the repo). Mirror the public values into
   a local `.env.local` for development; `.env.local` is already
   git-ignored.
6. **(Optional, recommended) Maps key.** Google Cloud Console → APIs &
   Services → enable *Maps JavaScript API* → create an API key →
   restrict it by HTTP referrer to `studentstaysharda.netlify.app/*` →
   add as `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` in Netlify. Without it, the
   map page keeps its honest distance-ledger fallback.
7. **First admin (after Phase 1 deploys).** Sign up on the live site with
   your own e-mail, then Firebase Console → Firestore → `users` → your
   document → set `role` to `admin`. Two minutes, once. There is no
   in-app path to admin, by design.

**Quota cost:** none. **Verification:** the agent confirms from the
deployed site that Auth and Firestore respond (a health output naming the
project id), without the owner sharing any secret.

## Phase 1 — Identity foundation (M)

**Scope:** wire the real Firebase config (`src/lib/firebase/config.ts` —
Firestore initialisation uncommented); replace the mock auth module with
Firebase Auth (e-mail/password + Google); first-sign-in action creates
`users/{uid}` (role `student`); real password reset; profile page reads
and writes the user document; role upgrade student → host in settings;
security rules v1 for `users` (+ emulator tests); **delete**
`src/lib/firebase/auth.ts` and its plaintext store; friendly auth error
and empty states preserved.

**Verification evidence:**
- Emulator rules suite for `users`: owner can edit own profile; cannot
  edit `role`; cannot read another user's document; anonymous reads
  denied. Test log saved to `docs/verification/phase1-rules.md`.
- Scripted journey (recorded): sign up → reload → still signed in →
  update profile → reload → change persists → sign out → protected route
  redirects to `/login` → password reset e-mail arrives.
- `npm run build` + `npm run typecheck` pass with the mock module gone
  (grep for `mockCurrentUser` returns nothing).

**Quota cost:** dev-only; < 500 reads/writes total. **Owner steps:** Phase 0
step 7 at the end of this phase.

## Phase 2 — Catalogue on Firestore (M)

**Scope:** `scripts/import-seed.ts` per Architecture §11 (dry-run mode,
deterministic ids, seed host, `seed` flags on reviews/roommate profiles);
`listings` + reviews read paths; home, search, detail and map pages read
the published catalogue through the cached server fetch (tag `listings`,
`revalidate 3600`); the bundled `mock-data.ts` remains only as the import
source and the evaluation fixture; rules for public reads of published
listings (+ tests).

**Verification evidence:**
- Import dry-run prints 54 listings / review count / 10 roommate
  profiles; post-import console counts match; three sample documents
  eyeballed against the dataset.
- Page-parity captures (same four pages as the benchmark) diffed against
  `~/workspace/studentstay/benchmark/` — content identical, data now
  served from Firestore.
- Read-budget measurement: 100 scripted page views produce ≤ 70 origin
  catalogue reads (one cache rebuild), recorded from the Firebase console
  usage graph.
- Evaluation harness re-run: metrics unchanged (same data, new pipe).

**Quota cost:** one-off ≈ 250 writes (listings + reviews + profiles);
reads within the §6.3 envelope from day one.

## Phase 3 — Host supply side (L)

**Scope:** host onboarding (role upgrade + host profile); listing create/
edit/delete for draft states; client-side photo compression and Storage
(or fallback) upload; completeness guard; submit-for-review; the full
transition table of Architecture §4 enforced in actions *and* rules;
claim-a-listing request flow for the 54 seed listings; host dashboard
(my listings with states, rejection reasons).

**Verification evidence:**
- Rules test matrix: **every forbidden transition is denied** (host
  publishing directly, host setting `verified`, editing another host's
  listing, exceeding photo caps, non-image upload) and every allowed one
  succeeds. Log in `docs/verification/phase3-rules.md`.
- Scripted journey with two host accounts: A creates a draft with 3
  photos → submits → sees `pending_review`; B cannot see A's draft;
  public board unchanged.
- Photo pipeline check: a 6 MB phone photo arrives as ≤ 350 KB WebP with
  no EXIF (verified by inspecting the stored object).

**Quota cost:** dev-scale writes; Storage ≤ 100 MB during testing.

## Phase 4 — Admin & trust machinery (M)

**Scope:** moderation queue (approve/reject with reason/suspend/release)
with audit-log writes; `verified` flag workflow incl. the seed-stock
re-verification list; reports on listings/reviews/users/messages with an
admin handling queue and the 5-distinct-reporters auto-suspend; the real
review system (one per user per listing by document shape, transactional
aggregates, stay-verified badging, 7-day edit window); `meta/stats` +
admin metrics page.

**Verification evidence:**
- End-to-end moderation journey recorded: Phase 3's pending listing is
  approved → appears on the public board **within seconds** (tag
  invalidation, not the hourly backstop); a second listing is rejected
  and the host sees the reason.
- Aggregate integrity test: scripted create/edit/delete of reviews keeps
  `ratingAvg`/`ratingCount` exactly consistent with the review set.
- Burst test: 5 reports from 5 accounts suspend the target listing and
  write the `system:reports` audit entry; 4 do not.
- Audit-log inspection: every admin action in the journey is present.

**Quota cost:** dev-scale. **Owner step:** none (owner's own admin
account from Phase 0 exercises the queue).

## Phase 5 — Enquiry & chat, for real (L)

**Scope:** enquiry creation as a server action (budgets: 5/hour, 15/day;
one open thread per student+listing); Firestore threads and messages with
participant-only rules; host and student inboxes with unread flags;
phone-number reveal as an explicit in-thread action (number stored only
on `users/{uid}`, masked everywhere else); host "mark as spam"; the
standing "StudentStay never takes money" system notice in every thread;
the old localStorage enquiry path and mock chat data deleted.

**Verification evidence:**
- Two-account journey recorded end to end: student enquires → host inbox
  shows it with the listing snapshot → host replies → student sees the
  reply live → student shares number → host sees it unmasked; a third
  account attempting to read the thread by id is denied (rules test +
  manual check).
- Burst test: the 31st message inside a minute is refused; the 16th
  enquiry in a day is refused; both refusals are friendly, not errors.
- PII sweep: Firestore export of a test project greps clean for the test
  phone number outside `users/{uid}` and the thread's system message.

**Quota cost:** message writes dominate; a 100-message test day ≈ 300
writes — inside the §6.3 envelope.

## Phase 6 — AI hardening (S–M)

**Scope:** `aiCache` (24 h, SHA-256 keys); per-user and per-IP budgets;
the 1,200/day global circuit breaker; App Check (reCAPTCHA v3) enforced
on Auth and Firestore; the fallback ladder re-verified end to end;
Gemini budgets surfaced on the admin metrics page (today's count vs
breaker threshold).

**Verification evidence:**
- Burst test: 100 scripted AI searches with 20 unique queries produce
  ≤ 20 Gemini calls (cache), the per-user budget refuses the 61st daily
  call, and with the breaker threshold temporarily set to 10 the 11th
  unique query is served ranker-only — all logged.
- Failure drill: with an intentionally invalid key in a staging env,
  search still returns ranked results with breakdowns (ladder holds).
- Evaluation re-run: Precision@5 / nDCG@5 unchanged.

**Quota cost:** ≈ 50 real Gemini calls during testing (of 1,500/day).
**Owner step:** App Check registration — Firebase Console → App Check →
register the web app with reCAPTCHA v3 (the console walks through key
creation); add the site key to Netlify env as
`NEXT_PUBLIC_RECAPTCHA_SITE_KEY`. Five minutes.

## Phase 7 — Retention, design elevation, launch gates (M)

**Scope:** favourites sync to `users/{uid}/favourites` (localStorage
becomes a cache, not the store); real roommate profiles with the
reciprocity rule and messaging via Phase 5 threads; the DESIGN_BENCHMARK
elevation moves (pine ground bands, upright H1, contrast ≥ 4.5:1, heading
order, facet counts, budget histogram, filter state in the URL, map-split
`/search`, sticky action card with deposit/bills breakdown); security
headers + CSP live; `ignoreBuildErrors`/`ignoreDuringBuilds` removed;
error boundaries and `/api/health` shipped.

**Verification evidence (the launch gate — all must pass):**
- Impeccable detector against the live URL: **0 anti-patterns** (from
  today's 5), advisory notes reviewed.
- Lighthouse on the live home and a property page: Performance ≥ 90,
  Accessibility ≥ 95, Best Practices ≥ 95 (desktop, recorded reports).
- Captures of the four benchmark pages re-taken and compared against the
  reference patterns in `DESIGN_BENCHMARK.md`.
- Full regression journey: Phases 1–6 journeys re-run once against
  production with test accounts.
- CSP report check: a browsing session across all pages produces no CSP
  violations in the console.

**Quota cost:** negligible. **Owner steps:** none.

## Standing owner duties after launch (from Architecture §12)

- **Weekly (2 minutes):** Firebase Console → Firestore usage + AI Studio
  usage — confirm reads/writes are inside the §6.3 envelope.
- **Monthly:** Firestore export from the console (Spark has no automated
  backup); re-verify a sample of `verified` listings approaching their
  12-month expiry from the admin queue.
- **Immediately, if it ever happens:** any suspicion the Gemini key has
  leaked → delete it in AI Studio, create a fresh one, update the Netlify
  variable. The key is the only secret the whole system has.

## Follow-ups explicitly parked

- Reference-product screenshots for `DESIGN_BENCHMARK.md` from an
  unrestricted network (15 minutes; the critique does not depend on them).
- Blaze-plan decision (unlocks scheduled jobs, backups, Cloud Functions)
  — revisit when the first real host onboards or resident data matters.
- Payments/token booking, second-university expansion, native apps —
  business decisions, not engineering gaps (Architecture §15).
