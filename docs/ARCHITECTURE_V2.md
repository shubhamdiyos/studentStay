# StudentStay — Production Architecture (v2)

**Date:** 28 November 2026 · **Status:** design for implementation; no code
in this phase. **Inputs:** `docs/audit/FEATURE_GAP.md`,
`docs/audit/THREAT_MODEL.md`, `docs/audit/DESIGN_BENCHMARK.md`.
**Hard constraint:** every component runs on a free tier — Firebase Spark,
Gemini free tier (AI Studio key), Netlify free. Where the free stack cannot
do what a classic stack does, this document says so and names the
compensating control rather than pretending otherwise.

---

## 1. Design principles

1. **No privileged credentials in the deployed system.** There is no service
   account, no admin key, no database password anywhere in the Netlify
   deployment. Every read and write travels with the *user's own* Firebase
   ID token and is authorised by Firestore security rules. Rules are the
   single enforcement point; the UI and the server actions are convenience
   layers on top of them. The one exception is the owner's local seed-import
   script (§11), which runs on the owner's machine and is never deployed.
2. **Reads are budgeted, not assumed.** Spark allows 50,000 Firestore reads
   and 20,000 writes per day. The design makes origin reads scale with
   *publishes* (rare) rather than *page views* (common) — §6.3.
3. **AI is an enhancement, never a dependency.** The deterministic ranker
   (`src/lib/ranking.ts`) is the system of record for ordering. Gemini
   interprets language; it never ranks, never invents listings, and its
   absence degrades the experience by a measured, small amount (§8).
4. **Every write has a budget.** An endpoint without a rate limit named in
   §6.2 does not get built.
5. **Keep what already works.** The ranking engine, its evaluation harness,
   the roommate matcher, score-breakdown transparency and the noticeboard
   design system are carried into v2 unchanged in behaviour.

## 2. System context

```mermaid
graph TD
    Student["Student (browser)"]
    Host["Host / PG operator (browser)"]
    Admin["Admin (browser)"]
    NetlifyCDN["Netlify CDN<br/>static shell, ISR pages, image optimisation"]
    NextFn["Netlify Functions<br/>Next.js server actions + route handlers"]
    Middleware["Next.js middleware<br/>coarse route gating, security headers"]
    FAuth["Firebase Auth<br/>e-mail/password + Google"]
    Firestore["Cloud Firestore<br/>all application data + rules"]
    Storage["Firebase Storage<br/>listing photos"]
    Gemini["Google Gemini<br/>gemini-2.0-flash, free tier"]
    Maps["Google Maps JS API<br/>optional, key-gated"]

    Student --> NetlifyCDN
    Host --> NetlifyCDN
    Admin --> NetlifyCDN
    NetlifyCDN --> Middleware --> NextFn
    Student -. "client SDK, own ID token" .-> FAuth
    Student -. "client SDK, rules-enforced" .-> Firestore
    Host -. "client SDK, rules-enforced" .-> Firestore
    Host -. "compressed uploads" .-> Storage
    NextFn -. "REST + caller ID token" .-> Firestore
    NextFn --> Gemini
    Student -. "only if key configured" .-> Maps
```

There is no separate API-gateway process in this stack, and this document
will not pretend there is one. The gateway *functions* — authentication,
validation, throttling, caching, header policy — are discharged by four
layers that do exist: Netlify's edge (TLS, CDN), Next.js middleware,
server actions/route handlers, and Firestore rules. §6 describes each
layer's honest share.

## 3. Roles and permission matrix

Three roles: **student**, **host**, **admin**. A user has exactly one role
at a time; a host account can also browse and enquire as a student (the
matrix grants hosts all student capabilities), because PG operators'
children and staff also look for rooms.

| Action | Anonymous | Student | Host | Admin |
|---|:---:|:---:|:---:|:---:|
| Browse / search published listings | ✓ | ✓ | ✓ | ✓ |
| View a published listing incl. public reviews | ✓ | ✓ | ✓ | ✓ |
| Create account / sign in | ✓ | — | — | — |
| Save favourites, compare, recently viewed (synced) | | ✓ | ✓ | ✓ |
| Publish a roommate profile; view others' profiles | | ✓ | ✓ | ✓ |
| Open an enquiry; message in own threads | | ✓ | ✓ | |
| Write / edit own review | | ✓ | ✓ | |
| Report a listing, review, user or message | | ✓ | ✓ | ✓ |
| Reveal a phone number inside a thread (explicit tap) | | ✓ (own) | ✓ (counterparty, after student shares) | |
| Create / edit / delete own listings (draft states) | | | ✓ | |
| Submit own listing for review | | | ✓ | |
| Respond to enquiries on own listings | | | ✓ | |
| Approve / reject / suspend any listing; set `verified` | | | | ✓ |
| Claim-a-listing decisions (seed stock → real operator) | | | | ✓ |
| Suspend / reinstate a user account | | | | ✓ |
| Action reports; read the audit log; view platform metrics | | | | ✓ |
| Message *as* another user; read others' threads | | | | ✗ (nobody) |

Admins deliberately cannot read private threads or impersonate users —
support is handled through reports, which carry the reported message's
content with them.

## 4. Listing lifecycle

```mermaid
stateDiagram-v2
    [*] --> draft: host creates
    draft --> pending_review: host submits (completeness guard)
    pending_review --> published: admin approves
    pending_review --> rejected: admin rejects (reason required)
    rejected --> draft: host edits
    published --> pending_review: host edits a substantive field
    published --> draft: host unpublishes
    published --> suspended: admin suspends, or 5 distinct reporters (system)
    suspended --> draft: admin releases after re-check
    draft --> [*]: host deletes
    rejected --> [*]: host deletes
```

| Transition | Actor | Guard / side effects |
|---|---|---|
| create → `draft` | host | Budget: 3 new/day, 10 live drafts (§6.2). `hostId` set from the token and immutable thereafter. |
| `draft` → `pending_review` | host | Completeness: ≥ 3 photos, price > 0, location pinned, description ≥ 50 chars, type/gender/furnishing set. Enforced in the action *and* re-checked in rules. |
| `pending_review` → `published` | admin | Sets `publishedAt`; invalidates the `listings` cache tag; audit-log entry. |
| `pending_review` → `rejected` | admin | `rejectionReason` required; visible to the host only. |
| `published` → `pending_review` | system (on host edit) | Substantive fields only: price, photos, address/location, type, occupancy. Description typo-fixes do not re-trigger review. |
| `published` → `suspended` | admin, or system at 5 distinct reporters | Removed from public reads immediately (rules key on `status`); audit-log entry names the actor (`admin:<uid>` or `system:reports`). |
| `suspended` → `draft` | admin | Only after the underlying report(s) are actioned or dismissed. |
| `draft`/`rejected` → deleted | host | Hard delete incl. Storage objects; published stock can never be hard-deleted by a host, only unpublished — the record of what was advertised survives disputes. |
| any → `verified` flag | admin | `verified` is a flag, not a state: set only after a physical check, with `verifiedAt` and `verifiedBy`. Expires after 12 months (surfaced in the admin queue; no cron on Spark — see §12). |

## 5. Firestore data model

### 5.1 Collections

| Collection | Key fields | Notes |
|---|---|---|
| `users/{uid}` | `role`, `displayName`, `email`, `emailVerified`, `phone?`, `university`, `programme`, `status` (`active`/`suspended`), `createdAt` | One document per Firebase Auth user, created by a server action on first sign-in. `phone` is the only PII beyond e-mail; see the read rules in §5.3. No list queries permitted on this collection — single-document gets only. |
| `users/{uid}/favourites/{listingId}` | `addedAt` | Subcollection: unbounded growth without bloating the user doc; rules inherit the parent owner check. |
| `listings/{id}` | `hostId`, `status`, `title`, `description`, `type`, `gender`, `furnishing`, `occupancy`, `price`, `deposit`, `billsIncluded`, `amenities[]`, `area`, `location{lat,lng,geohash}`, `distanceKm`, `photos[]`, `hostDisplayName`, `hostAvatarUrl`, `ratingAvg`, `ratingCount`, `verified`, `verifiedAt`, `reportCount`, `createdAt`, `updatedAt`, `publishedAt` | The public document deliberately contains **no** precise address and **no** phone number. |
| `listings/{id}/private/details` | `addressLine`, `hostPhone`, `landmarkNotes` | Readable by the host, admins, and a student with an `open`/`responded` enquiry on this listing. Field-level read control is impossible in Firestore, hence the separate document. |
| `listings/{id}/reviews/{authorUid}` | `authorName`, `programme`, `rating`, `text`, `stayVerified`, `status`, `createdAt`, `editedAt`, `seed?` | Document id **is** the author uid — one review per user per listing is enforced by the storage shape itself, not by a check that can race. |
| `enquiries/{id}` | `listingId`, `listingSnapshot{title,price,photo}`, `studentId`, `hostId`, `status` (`open`/`responded`/`closed`/`spam`), `lastMessageAt`, `lastMessagePreview`, `studentUnread`, `hostUnread`, `createdAt` | The snapshot freezes what was advertised at enquiry time (see Threat Model, Flow 3). |
| `enquiries/{id}/messages/{msgId}` | `senderId`, `kind` (`text`/`system`), `text`, `createdAt` | Clients may only create `kind: 'text'` with `senderId == uid`; `system` messages (number shared, listing suspended) are written by server actions. |
| `roommateProfiles/{uid}` | `displayName`, `programme`, `gender`, `budget`, the six matcher factors, `area`, `bio`, `published`, `seed?`, `updatedAt` | One per user (id = uid). Reciprocity rule: readable only by signed-in users who have their own profile published. `seed` profiles render but cannot be messaged. |
| `reports/{id}` | `reporterId`, `targetType`, `targetId`, `reason`, `details`, `snapshot` (reported content), `status` (`open`/`actioned`/`dismissed`), `createdAt`, `handledBy`, `handledAt` | Admin-only reads. |
| `rateLimits/{key}` | `dayCount`, `minuteCount`, `minuteWindowStart`, `updatedAt` | One document per (scope, subject, day), e.g. `ai_u_<uid>_2026-11-28`, `ai_ip_<sha256(ip)>_2026-11-28`, `global_ai_2026-11-28`. Counters are checked and incremented in a single transaction inside the server action. |
| `aiCache/{sha256}` | `query`, `filters`, `listingIds[]`, `createdAt`, `expiresAt` | Key = SHA-256 of the normalised query + canonical filter set. Lazy expiry on read; entries older than 24 h are ignored. |
| `auditLog/{id}` | `actorId`, `action`, `targetType`, `targetId`, `meta`, `createdAt` | Append-only; clients cannot write it directly — moderation actions write it from server actions carrying the admin's token, and rules verify the admin role for the write. Admin-read only. |
| `meta/stats` | `publishedCount`, `pendingCount`, `openReports`, `usersCount` | Best-effort counters maintained by the same actions that change the underlying facts; the admin dashboard reads one document instead of scanning collections. |

### 5.2 Composite indexes (`firestore.indexes.json`)

- `listings`: (`status`, `distanceKm`), (`status`, `price`),
  (`status`, `type`, `price`), (`status`, `area`, `distanceKm`),
  (`hostId`, `updatedAt` desc), (`status`, `updatedAt`) — moderation queue.
- `enquiries`: (`studentId`, `lastMessageAt` desc),
  (`hostId`, `lastMessageAt` desc).
- `reports`: (`status`, `createdAt`).
- `roommateProfiles`: (`published`, `gender`), (`published`, `area`).
- `auditLog`: (`createdAt` desc) — single-field, automatic.

Single-field indexes are automatic in Firestore; only the composites above
need declaring. Note the deliberate absence of a general search index: at
this catalogue scale (hundreds, not hundreds of thousands, of listings),
filtering and ranking run client-side over the cached catalogue payload
(§6.3), which is also what makes search cost zero Firestore reads.

### 5.3 Denormalisation choices — and why

| Choice | Why | Cost accepted |
|---|---|---|
| `ratingAvg` + `ratingCount` (+ a sum maintained in the same transaction) on the listing | A card grid cannot afford to read every review of every listing (50k reads/day). | Review writes recompute the aggregate transactionally with a validated delta; a client cannot write the aggregate fields directly (rules). |
| `hostDisplayName` / `hostAvatarUrl` copied onto the listing | Cards render without a second fetch per card. | Host renames fan out to their listings (bounded: hosts have few listings; the profile action updates them in one batch). |
| `distanceKm` precomputed at write time (haversine from the campus gate, the same formula as today's `src/lib/mock-data.ts`) | The campus is a fixed point; computing per query would be waste on every read. | If the campus reference point ever changes, one migration script recomputes. |
| `listingSnapshot` on the enquiry | Prices change; disputes need the price *as advertised when the student enquired*. | A few duplicated fields per enquiry. |
| `lastMessagePreview` + unread flags on the enquiry | The inbox list is one query, not one query plus N subcollection reads. | Message writes update the parent document too (one extra write per message, inside the budget in §6.2). |
| `verified` as a stored flag with `verifiedAt` | Verification is an administrative act with a date, not a derivable property. | Expiry is a queue report, not an automatic job (no scheduler on Spark). |

### 5.4 Security-rules shape (implemented in the build phase)

- Default deny. Public read: `listings` where `status == 'published'`,
  their reviews where `status == 'published'`. Everything else requires a
  token.
- Role checks read `users/{uid}.role` via `get()` — at most two access
  calls per evaluation (role + relationship), well inside Firestore's
  per-request limit.
- Writes validate shape in rules as a second line behind zod: string
  length caps (`title ≤ 90`, `description ≤ 4,000`, message `text ≤ 2,000`,
  review `text ≤ 1,000`), numeric ranges (`price 500–100,000`,
  `rating 1–5`), array caps (`photos ≤ 10`, `amenities ≤ 30`), and
  per-transition field masks via `diff().affectedKeys()`.
- `users` documents: a user may update their own `displayName`, `phone`,
  `university`, `programme` — never `role` or `status`.
- Storage rules mirror the listing rules: writes only under
  `listings/{listingId}/…` by that listing's host, `contentType` in
  {jpeg, png, webp}, size ≤ 5 MB.

## 6. The gateway layer, as it honestly exists here

### 6.1 The four layers

| Layer | What it does in v2 | What it cannot do (honest limits) |
|---|---|---|
| Netlify edge | TLS termination, CDN caching of static + ISR responses, geographic distribution. | No per-user logic; cache is shared, so nothing personalised is ever cached at the edge. |
| Next.js middleware | Coarse gating: protected route prefixes (`/host`, `/admin`, `/chat`, `/profile`) redirect to `/login` when no session cookie is present; stamps a request id; the security headers of §9 are attached in `next.config.ts`. | Middleware on Netlify's edge runtime cannot verify a Firebase ID token against Google's keys cheaply, so **middleware is a UX gate, not a security boundary**. Every data operation is independently authorised by rules/token checks below. This is stated plainly so nobody later mistakes the redirect for protection. |
| Server actions / route handlers | The trusted path for anything privileged or quota-bearing: verifies the caller's ID token (signature checked against Google's public certificates via `firebase-admin` initialised with **project id only** — verification needs no service-account secret), parses input with zod, checks role + rate budget, then performs the Firestore operation over REST *using the caller's own token*, so rules still apply. | Stateless and cold-start-prone; no shared memory — hence rate-limit state lives in Firestore (§6.2), at the cost of reads/writes per check. |
| Firestore security rules | The actual authorisation boundary for all client-SDK traffic (catalogue reads, favourites, chat, profile). | Rules cannot call external services, cannot do fuzzy validation, and `get()` lookups are capped per request — the model in §5 is shaped to fit. |

Client-SDK traffic (the bulk of reads and all chat) never passes through a
server function at all: the browser talks to Firestore directly and rules
do the guarding. Server actions exist only where a rule cannot express the
policy (cross-document transitions, aggregates, AI, counters).

### 6.2 Rate limits (concrete budgets)

Enforcement: one `rateLimits` document per (scope, subject, day) holding a
day counter and a rolling minute counter, checked and incremented in a
single Firestore transaction inside the action. **Fail-closed** for AI and
enquiries (on counter error, refuse); **fail-open with a log line** for
favourites and profile writes (annoyance, not abuse). Firebase App Check
(reCAPTCHA v3, free) is enabled for Auth and Firestore to raise the cost of
scripted abuse before these budgets are even reached.

| Endpoint class | Per user | Per IP (anonymous) | Global | On breach |
|---|---|---|---|---|
| AI search (`performAiSearch` successor) | 10/min, 60/day | 5/min, 30/day | **1,200 Gemini calls/day circuit breaker** (80% of the 1,500/day free ceiling) | Serve ranker-only results; never an error |
| Enquiry creation | 5/hour, 15/day; accounts < 10 min old: 2/hour | — (account required) | — | Refuse with a friendly message |
| Chat messages | 30/min, 500/day | — | — | Refuse; thread unaffected |
| Reviews | 5/day (plus structural 1 per listing) | — | — | Refuse |
| Listing creation | 3/day; max 10 drafts held | — | — | Refuse |
| Listing edits | 30/day | — | — | Refuse |
| Photo uploads | 10 per listing; ≤ 5 MB each (Storage rules) | — | — | Refuse at rules layer |
| Reports | 10/day | — | — | Refuse silently (report button confirms anyway) |
| Profile / favourites writes | 60/day | — | — | Fail-open, log |
| Auth (sign-in/up/reset) | Firebase-side throttling + App Check | Firebase-side | — | Firebase error surfaced generically |

### 6.3 Caching and the Spark read budget

| Read path | Mechanism | Origin Firestore reads |
|---|---|---|
| Home board, search, filters, ranking | Server component fetches the published catalogue (slim card projection) via Firestore REST; Next.js Data Cache with tag `listings`, `revalidate = 3600` as a backstop and **on-demand tag invalidation on every publish/suspend transition**. All filtering/sorting/ranking then happens client-side over that payload. | ≈ payload size (~60 docs) per rebuild. Rebuilds happen on publish events + at most hourly: budget **≤ 2,000 reads/day** even on a busy moderation day. |
| Listing detail pages | ISR per listing, same tag; reviews fetched separately and cached 300 s. | ≤ a few hundred/day. |
| Map | Reuses the cached catalogue payload; pins render client-side. | 0 extra. |
| Signed-in surfaces (inbox, favourites, host dashboard) | Client SDK queries scoped by rules; inbox = 1 query (≤ 20 docs), thread = paginated 30 messages. | A heavy user ≈ 100–200 reads/day. |
| Admin queues | Client SDK queries on the composite indexes; `meta/stats` for counts. | ≤ 1,000/day. |
| Rate-limit + AI cache checks | 1 read per AI/enquiry call (the `aiCache` read often *saves* a Gemini call). | ≤ 4,000/day at the stated budgets. |
| **Total design envelope** | | **≤ 10,000 of 50,000 daily reads**, leaving 5× headroom for growth and for the unexpected. Writes similarly: messages and counters dominate; envelope ≤ 6,000 of 20,000/day. |

Images are served from Storage download URLs through Next/Image (Netlify's
image CDN caches the transformed variants), so photo traffic does not
transit Firestore at all.

## 7. Authentication design

**Provider:** Firebase Authentication — e-mail/password and Google
sign-in. Phone/OTP sign-in is deliberately excluded: on Spark it is capped
at a handful of verifications per day and becomes a paid feature precisely
when it succeeds.

**Roles: Firestore role documents, not custom claims.** Decision and
justification:

- Custom claims can only be minted by the Admin SDK. Putting a
  service-account key into the Netlify deployment would create the *only*
  privileged credential in the system — contradicting Principle 1 — purely
  to save one document read per guarded operation.
- Claims are cached inside the ID token for up to an hour: a suspended
  admin or a just-promoted host would carry stale authority. Role
  documents are read fresh by rules on every guarded write, so suspension
  takes effect on the next request.
- The cost is real and accepted: one extra `get()` per rules evaluation
  (budgeted in §6.3) and slightly more intricate rules.
- **Migration path:** if the platform moves to a dedicated backend (§12),
  that backend mints claims from the same role documents; the permission
  matrix in §3 does not change.

**Session handling:** the Firebase client SDK owns the session
(IndexedDB persistence). The client sets a lightweight `ss-session`
presence cookie so middleware can gate routes (§6.1) — the cookie carries
no authority. Server actions receive the current ID token as an explicit
argument from the client and verify it server-side; a missing/invalid
token means "anonymous", never an exception path.

**Account lifecycle:** sign-up creates the Auth user, then an action
creates `users/{uid}` with role `student` (host is an upgrade: any user
may switch role student → host from settings, because listing creation is
itself gated by review; admin is never self-service). E-mail verification
is required before opening an enquiry or publishing a roommate profile
(the two actions that put a user in contact with strangers). Password
reset uses Firebase's built-in flow — replacing today's dead `#` link.
The mock auth module (`src/lib/firebase/auth.ts`) is deleted in the build
phase, not kept behind a flag.

## 8. AI design

- **Where it runs:** Genkit flows stay server-side (`src/ai/`), invoked
  only from the search server action. `GEMINI_API_KEY` lives in Netlify
  environment variables and the owner's local `.env.local`; it is never
  prefixed `NEXT_PUBLIC_`, never committed (`.env.example` holds a
  placeholder), and any key that has ever appeared in a commit is treated
  as burned (see the history note in `docs/audit/THREAT_MODEL.md`).
- **What the model is allowed to do:** interpret a natural-language query
  into structured constraints, and draft a one-line explanation of why
  results match. It never ranks, never selects listings outside the real
  catalogue (ids are intersected with the dataset, exactly as
  `src/app/actions.ts` does today), and never sees listing free-text or
  user PII.
- **Fallback ladder (unchanged in shape, now budgeted):**
  1. `aiCache` hit (24 h) → cached interpretation, ranker orders results.
  2. Cache miss + budgets available → Gemini interpretation → ranker.
  3. Any failure — no key, quota, breaker open, malformed output → the
     deterministic parser + ranker, silently. Search never errors because
     AI failed.
- **Per-user quota:** §6.2 (10/min, 60/day signed-in; 5/min, 30/day
  anonymous by IP) plus the 1,200/day global breaker. At the free tier's
  published limits for gemini-2.0-flash (15 requests/min, 1,500/day at the
  time of writing — the owner verifies the current figures in AI Studio as
  part of setup), the design ceiling leaves 20% headroom for the owner's
  own testing.
- **Cost shape:** with the 24 h cache, a campus of a few hundred students
  asking similar questions ("PG under 8000 near Sharda", "girls hostel
  with food") produces a small set of unique interpretations; expected
  live Gemini calls are in the tens per day, not hundreds.
- A second flow (listing-description drafting help for hosts) is designed
  but **not** in the first build: it spends the same quota for a
  lower-value return. Noted here so the quota model already accounts for
  it if it is added (host budget: 5/day, same breaker).

## 9. Image strategy (free tier)

- **Capture:** hosts upload from the browser; a client-side step re-encodes
  each photo to ≤ 1600 px on the long edge, WebP quality 0.8, target
  ≤ 350 KB, which also strips EXIF (including any GPS) as a side effect of
  re-encoding.
- **Storage:** Firebase Storage under `listings/{listingId}/{photoId}.webp`;
  rules per §5.4 (host-only, image types only — SVG refused, ≤ 5 MB hard
  cap behind the client compression). Spark allowance: 5 GB stored,
  1 GB/day download.
- **⚠ Owner decision point:** Google has announced that *new* default
  Storage buckets require a billing-enabled (Blaze) project, even though
  the free usage allowance then applies. At project setup the owner checks
  whether the bucket can be created on Spark; if not, the fallback is
  Cloudinary's free tier behind the same `photos[]` URL array — the data
  model stores URLs either way, so swapping providers is configuration,
  not a refactor. No card is added and nothing is charged without the
  owner's explicit say-so; the build simply must not assume.
- **Serving:** Next/Image with `firebasestorage.googleapis.com` (or the
  Cloudinary domain) added to `remotePatterns`; Netlify's image CDN caches
  variants. Seed listings keep their existing remote URLs until real photos
  replace them.

## 10. Security headers & CSP

Set once in `next.config.ts` via `headers()` (Netlify honours them for
both static and function responses):

- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY` + CSP `frame-ancestors 'none'`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`
- `Content-Security-Policy` (to be validated against the running app during
  implementation; the shape is):
  `default-src 'self'; script-src 'self' 'unsafe-inline' https://www.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://firebasestorage.googleapis.com https://images.unsplash.com https://picsum.photos https://*.googleusercontent.com; connect-src 'self' https://*.googleapis.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebasestorage.googleapis.com; font-src 'self' data:; frame-src https://www.google.com; object-src 'none'; base-uri 'self'`

Honest notes: `'unsafe-inline'` for scripts is required by Next.js's
inline bootstrap in this configuration; moving to nonce-based CSP is a
post-launch hardening task, recorded here rather than silently claimed.
The build also stops ignoring type and lint errors
(`typescript.ignoreBuildErrors` / `eslint.ignoreDuringBuilds` are removed —
the codebase already passes `tsc --noEmit`, so this is free).

## 11. Seed-data import path

`scripts/import-seed.ts`, run **once on the owner's machine**:

1. Uses `firebase-admin` with a service-account key the owner downloads
   from the Firebase console and keeps outside the repo (the script refuses
   to run if the key path is inside the repository tree).
2. Transforms `mockProperties` (54 listings) into `listings` documents:
   existing string ids preserved so today's URLs and screenshots stay
   valid; `status: 'published'`; `verified` carried over with
   `verifiedAt` = import date and `verifiedBy: 'seed-import'` (the admin
   queue lists them for re-verification — imported trust is labelled as
   such, not laundered); haversine distances recomputed by the script
   rather than trusted from the file.
3. Creates one seed host account ("StudentStay Seed Host") owning all 54,
   with each listing's `hostDisplayName` denormalised from the dataset's
   host name so cards keep their variety. Real operators take over via
   claim-a-listing (§3).
4. Reviews import under their listings with `seed: true`; roommate
   profiles import with `seed: true, published: true` and messaging
   disabled. Both flags are rendered honestly in the UI (an "early
   community" label) until real content replaces them — the alternative,
   presenting seed text as organic reviews, is the exact pattern the
   threat model flags as pre-installed fake reviews.
5. Idempotent: deterministic document ids throughout, safe to re-run;
   a `--dry-run` mode prints counts and three sample documents first.

## 12. Observability & operations

- **Errors:** `error.tsx` / `global-error.tsx` boundaries with the
  noticeboard voice and a retry action; a rate-limited `POST /api/log`
  route handler forwards client error reports to Netlify function logs as
  structured JSON. Server actions log `{action, outcome, latencyMs,
  uidHash}` — **never** e-mail addresses or message content (the current
  mock's habit of logging sign-ins is explicitly banned).
- **Health:** `GET /api/health` returns `{ok, build}` for the owner's
  checks and any future uptime monitor.
- **Usage watch:** Spark quotas are visible only in the Firebase console;
  the runbook adds a weekly owner check (2 minutes) of Firestore usage,
  Auth users and Storage, plus the Gemini usage page in AI Studio. There
  is no free-tier alerting API for Spark quotas — this manual check is the
  compensating control, and the §6.3 envelope (≤ 20% of daily reads) is
  sized so a week of drift cannot silently exhaust anything.
- **Backups:** Spark has no scheduled export and no point-in-time
  recovery. Compensating control: the owner runs a monthly Firestore
  export to a Cloud Storage bucket from the console (free within storage
  allowances), and the seed importer can rebuild the catalogue from
  `src/lib/mock-data.ts` at any time. User-generated data (threads,
  reviews) is the genuinely at-risk class; this is the strongest argument
  for Blaze later (§13).

## 13. Scaling path — what changes, and when

| Concern | Free-tier design (now) | Trigger to change | Paid / dedicated change |
|---|---|---|---|
| Functions & jobs | None (no Cloud Functions on Spark) | Need scheduled work: verification expiry, digest e-mails, aggregate repair | **Blaze plan** unlocks Cloud Functions + scheduled jobs; usage at this scale stays within the no-cost allowances for a long time. |
| Backups | Manual monthly export | First paying host / real resident data at stake | Blaze scheduled exports + PITR. |
| Rate limiting | Firestore counter documents (1 read + 1 write per check) | Counter writes exceed ~25% of the write budget | Redis (Upstash) token buckets behind a small API service; counters become a cache concern, not a database cost. |
| Roles | Firestore role documents read by rules | A trusted backend exists | Backend mints **custom claims** from the same documents; rules simplify; matrix in §3 unchanged. |
| Search | Client-side filter/rank over a cached catalogue | Catalogue > ~2,000 listings, or faceting/typo-tolerance demanded | Algolia/Typesense index fed on publish; ranker becomes a re-ranker over index results (its evaluation harness still applies). |
| API layer | Server actions + rules | Third-party/mobile clients, or public API demand | A dedicated backend (e.g. Spring Boot or Fastify on Cloud Run/a VM) becomes the real gateway: central auth, Redis rate limits, queue-backed writes. Firestore can remain the store initially; the rules-first design means the client contract barely changes. |
| Images | Client compression + Storage (+ possible Cloudinary fallback) | Photo volume or moderation needs | Dedicated image CDN with transformations, virus/moderation scanning on upload via functions. |
| Notifications | In-app only (unread flags) | Hosts missing enquiries | Trigger Email extension / FCM on Blaze; e-mail provider (Resend/SES). |
| Payments (token booking) | Deliberately absent | A business decision to take money | Razorpay/UPI with escrow-style release, plus the legal/compliance review that handling student money requires. Out of scope until the owner decides. |
| Observability | Function logs + weekly console checks | Team > 1 operator | Sentry (errors), log drain, quota alerts via GCP budgets on Blaze. |

## 14. Request flows

### 14.1 Search (the read that must stay cheap)

```mermaid
sequenceDiagram
    actor U as Student
    participant CDN as Netlify CDN / Data Cache
    participant C as Browser (ranker)
    participant A as Server action
    participant AC as aiCache (Firestore)
    participant G as Gemini
    U->>CDN: GET / (catalogue payload, tag: listings)
    CDN-->>U: cached slim catalogue (≤ 1 origin fetch / hour)
    U->>C: types "girls PG under 8000 with food"
    C->>C: deterministic parse + rank (instant, local)
    C-->>U: results immediately (ranker-only)
    opt AI interpretation enabled
        C->>A: performAiSearch(query, filters, idToken?)
        A->>A: zod validate; verify token; check rateLimits budget
        A->>AC: read aiCache[sha256(query+filters)]
        alt cache hit
            AC-->>A: cached interpretation
        else miss + breaker closed
            A->>G: interpret query (structured constraints out)
            G-->>A: constraints
            A->>AC: write aiCache entry (24 h)
        end
        A-->>C: interpretation
        C->>C: re-rank with interpreted constraints
        C-->>U: refined results + score breakdowns
    end
```

### 14.2 Listing creation → publication (the write that must stay safe)

```mermaid
sequenceDiagram
    actor H as Host
    participant UI as Browser
    participant ST as Firebase Storage
    participant A as Server action
    participant FS as Firestore (+ rules)
    participant AD as Admin
    H->>UI: fills listing form, adds photos
    UI->>UI: compress photos (≤1600 px, WebP, EXIF stripped)
    UI->>ST: upload to listings/{draftId}/… (rules: host-only, image types, ≤5 MB)
    UI->>A: createListing(payload, idToken)
    A->>A: verify token; role = host; budget 3/day; zod validate
    A->>FS: write listings/{id} status=draft (as host, via REST + token)
    H->>A: submitForReview(id)
    A->>FS: transition draft → pending_review (completeness re-checked)
    AD->>FS: moderation queue (status = pending_review)
    alt approve
        AD->>A: approveListing(id)
        A->>FS: status=published, publishedAt; auditLog entry
        A->>A: revalidateTag('listings') — board updates within seconds
    else reject
        AD->>A: rejectListing(id, reason)
        A->>FS: status=rejected + rejectionReason; auditLog entry
    end
```

## 15. Deliberately out of scope for v2

Payments and booking tokens; native apps; real-time presence/typing
indicators (Firestore listeners give live *messages*, which is enough);
multi-university support (the data model carries `university` on users and
a campus reference point in configuration, so a second campus is a data
task, not a redesign — but the UI stays Sharda-only); host payout tooling;
any scraping or import of competitor listings.

---

## Phase 4 addendum — global model, India launch market (2026-11-29)

Phase 4 generalises the platform's geography from a single-campus
product to a **global hierarchy: country → city → hub**, with India
as the launch market. The model lives in `src/lib/hubs.ts`: each hub
carries slug, name, city, country, countryCode, ISO currency, locale,
centre coordinates and timezone. Seven India hubs are seeded
(Sharda / Greater Noida, Amity Noida, DU North Campus, Galgotias,
Bennett, JNU / South Delhi, Gurugram sectors); **adding a hub in
another country is a data-only change** — hub pages (`/hubs/[slug]`),
the home hub switcher and catalogue scoping all read the registry
generically, and region labels come from the data, never hardcoded
strings.

Consequences of the model:

- **Currency**: prices stay numeric on documents; display goes
  through `src/lib/currency.ts` (`Intl.NumberFormat` with the hub's
  locale + currency). Listings inherit currency from their hub; the
  seed catalogue is INR. Components must not hardcode currency
  symbols.
- **Transit**: the metro model is generalised to per-hub transit
  stations (`src/lib/transit.ts`: name, mode metro/rail/brt, line,
  coordinates). Nearest station + distance are computed at read time
  in the data layer; UI copy uses the generic word or the hub's own
  transit label, and the search filter is "Near transit ≤ 1.5 km".
- **Distances** stay in kilometres (stored + computed). A miles
  display toggle is a documented future item for imperial markets —
  deliberately not built in this phase.

Phase 4 also adds: the student dashboard (`/dashboard`), visit
scheduling (`visits`, participant-only, host-confirms state machine,
5/day student budget), host verification (ID type + last-4 only;
PII in `users/{uid}/private/verification`, self + admin; approval is
admin-only and badges `verifiedHost` on the user doc), the
**moderator** staff tier (queues + listing moderation; cannot
suspend users, verify hosts or read the audit log), admin user
suspend/reactivate by UID (no user listing exists, by design),
account-synced favourites, saved searches with baseline-based "new
since" counts, chat blocking (rules deny a blocked sender's
messages) and the WhatsApp hand-off after an in-thread phone share.
