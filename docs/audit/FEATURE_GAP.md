# StudentStay — Feature-Gap Audit

**Date:** 28 November 2026 · **Scope:** the full `src/` tree at commit `84784c6`
(the build live at https://studentstaysharda.netlify.app/) plus the live site.
**Method:** every row below was checked against the raw source, not against
README claims. The "Evidence" column names the file that proves the current
state; where a capability is absent, the evidence is the file where it would
have to live.

**Status key:** ● Has — works end to end today · ◐ Partial — present but
mock, local-only, or incomplete · ○ Lacks — no implementation exists.

**Reference products** (public pages reviewed for this audit):
Airbnb (search, hosting and identity-verification flows), Booking.com
(search results, partner/extranet model, post-stay reviews), Stanza Living
(stanzaliving.com city pages and app listing — managed PGs, KYC onboarding,
visit scheduling, safety attributes), UniAcco (uniacco.com — verified
listings, compare across 80+ parameters, expert-callback enquiry model,
university-centric search).

---

## 1. Identity & roles

| Capability | Reference products | StudentStay | Evidence |
|---|---|---|---|
| Account creation (e-mail/password) | All four | ◐ Form exists; the "account" lives in a module-level in-memory object and vanishes on refresh or redeploy. Passwords are stored in plaintext in that object. | `src/lib/firebase/auth.ts` (`registeredUsers`, comment in source: "In real app, hash the password!") |
| Social sign-in | Airbnb, Booking.com, UniAcco | ◐ Google button fabricates a fixed demo user instantly; no OAuth occurs. | `src/lib/firebase/auth.ts` (`signInWithGoogle`) |
| E-mail verification | All four | ○ No verification is sent or checked anywhere. | No match for `emailverif` in `src/` outside a comment in `src/lib/firebase/auth.ts` |
| Password reset | All four | ○ The "Forgot password?" link points at `#`. | `src/components/auth/LoginForm.tsx:137` |
| Roles (student / host / admin) | Airbnb (guest/host), Booking.com (guest/partner), Stanza (resident/operator) | ○ No role concept exists in the user type, the context, or any route. | `src/lib/firebase/auth.ts` (`MockUser`), `src/contexts/AuthContext.tsx` |
| Profile that persists | All four | ◐ Profile page renders, but "Update details" only fires a toast: "Saved on this device". Nothing is stored anywhere, not even localStorage. | `src/app/profile/page.tsx` |
| Session persistence | All four | ○ Mock auth state is a page-session variable; a reload signs the user out. | `src/lib/firebase/auth.ts` (`mockCurrentUser`) |
| Account deletion / data export | Airbnb, Booking.com (GDPR/DPDP expectation) | ○ Absent. | No route or control in `src/app/profile/page.tsx` |

## 2. Listing supply side (hosts)

| Capability | Reference products | StudentStay | Evidence |
|---|---|---|---|
| Host onboarding | Airbnb ("Become a host"), Booking.com (partner registration), Stanza (operator-managed) | ○ No host sign-up, no host route, no "list your stay" entry point in navigation. | `src/components/layout/Navbar.tsx` (nav is Home/Map/Roommates/Compare/Chat/Favourites only) |
| Listing create / edit / delete | Airbnb, Booking.com | ○ Listings are a compile-time constant. There is no write path of any kind. | `src/lib/mock-data.ts` (`mockProperties`, 54 entries) |
| Photo upload | Airbnb (10+ photos coached), Booking.com, UniAcco | ○ Photos are hard-coded Unsplash/Picsum URLs in the dataset. | `src/lib/types.ts` (`photos: string[]`), `src/lib/mock-data.ts` |
| Pricing management (rent, deposit, fees) | All four | ○ Price is a single static number per listing. No deposit, no fees, no lease term, no bills-included flag. | `src/lib/types.ts` (`Property.price` is the only money field) |
| Availability (beds free, move-in date) | Booking.com (room inventory), Airbnb (calendar), UniAcco (intake terms) | ○ The data model has no availability, vacancy or move-in field at all — a full PG and an empty one are indistinguishable. | `src/lib/types.ts` (no availability field in `Property`) |
| Listing lifecycle / draft state | Airbnb, Booking.com | ○ No states; every seeded listing is simply "there". | `src/lib/types.ts`, `src/lib/mock-data.ts` |
| Host dashboard (enquiries received, listing performance) | Airbnb, Booking.com extranet | ○ Absent. | No route under `src/app/` |

## 3. Discovery

| Capability | Reference products | StudentStay | Evidence |
|---|---|---|---|
| Keyword / natural-language search | All four | ● Deterministic NL parser (budget, type, gender, amenities, distance) with an optional Gemini interpretation layer and a silent fallback ladder. | `src/lib/ranking.ts` (`parseNaturalQuery`), `src/app/actions.ts` (`performAiSearch`) |
| Structured filters | All four | ● Type, budget range, distance, gender, sharing, furnishing, amenities, verified-only; five sort orders. Applied client-side over the in-memory dataset. | `src/components/home/AdvancedFilters.tsx`, `src/lib/ranking.ts` (`filterListings`) |
| Ranking with an accountable method | Airbnb/Booking.com (opaque), UniAcco (curated) | ● Published weights, per-factor score breakdowns in the UI, and an offline evaluation harness (Precision@5 0.792 vs 0.167 storage-order baseline; `docs/EVALUATION.md`). This is ahead of the reference products in transparency. | `src/lib/ranking.ts`, `src/app/property/[id]/page.tsx` (breakdown bars), `scripts/evaluate.ts` |
| Map search (split list + map, price pins) | Airbnb, Booking.com, UniAcco | ◐ A Google Map with pins exists but only renders when a Maps key is configured; in production no key is set, so the page degrades to a distance-ordered ledger. Pins carry no price; list and map never interact. | `src/app/map/page.tsx`, `src/components/map/InteractiveMap.tsx` |
| Compare | UniAcco (up to 4 × 80+ parameters), Booking.com | ● Up to 3 stays, best-value highlighting, shareable `?ids=` links. Stored in localStorage only. | `src/app/compare/page.tsx`, `src/lib/property-utils.ts` |
| Availability-aware discovery (move-in, beds left) | Booking.com, UniAcco | ○ Cannot exist — no availability data (§2). | `src/lib/types.ts` |
| Saved searches / price alerts | Airbnb, Booking.com, UniAcco | ○ Absent. | No implementation in `src/` |
| Pagination / result windowing | All four | ◐ All 54 listings render at once; acceptable at seed scale, not at 500+. | `src/app/page.tsx` (browse section renders `browseCards` in full) |
| Neighbourhood / university landing structure | Stanza (locality pages), UniAcco (per-university) | ◐ Neighbourhood chips are computed from the dataset and filter the board, but there are no indexable per-area pages. | `src/app/page.tsx` (`neighbourhoods`) |

## 4. Trust & safety

| Capability | Reference products | StudentStay | Evidence |
|---|---|---|---|
| Listing verification with a process behind it | UniAcco ("100% verified"), Airbnb (ID-verified hosts), Stanza (managed stock) | ◐ A `verified` badge renders and the ranker boosts it, but the flag is a boolean typed into the seed file. No process, no verifier, no expiry. | `src/lib/types.ts` (`verified`), `src/lib/mock-data.ts` |
| Host identity verification (KYC) | Airbnb (government ID), Stanza (in-app KYC) | ○ Absent — hosts do not exist as users. | `src/lib/firebase/auth.ts` |
| Reviews by real residents | Booking.com (only after a completed stay), Airbnb (two-way, post-stay) | ◐ Reviews render on the detail page, but they are seeded marketing text inside the dataset file. There is no way to write one, and nothing ties a review to a stay. | `src/lib/mock-data.ts` (`reviews` arrays), `src/lib/types.ts` (`PropertyReview`) |
| Review moderation | All four | ○ Absent. | No implementation in `src/` |
| Report a listing / user / message | All four | ○ No report control exists anywhere in the UI. | No match for `report` in `src/components/` or `src/app/` |
| Platform testimonials clearly separated from reviews | — | ◐ Home-page testimonials are presented as student voices but are static copy in the page component. In production these must either be real or be labelled as illustrative. | `src/app/page.tsx` (`TestimonialCard` ×3) |
| Safety attributes (CCTV, warden, biometric entry) | Stanza (headline selling point) | ◐ `cctv` exists as one amenity id among many; there is no structured safety section on the detail page. | `src/lib/ranking.ts` (`AMENITY_KEYWORDS`), `src/lib/mock-data.ts` (`ALL_AMENITIES`) |

## 5. Enquiry, chat & transactions

| Capability | Reference products | StudentStay | Evidence |
|---|---|---|---|
| Enquiry reaches the host | UniAcco (expert callback), Airbnb (host inbox), Booking.com (property inbox) | ○ The enquiry form validates input, waits one simulated second, writes the enquiry to the sender's own localStorage, and redirects to a chat populated with scripted mock contacts. No host can ever receive it. | `src/components/enquiry/EnquiryForm.tsx` (`onSubmit`), `src/components/chat/ChatInterface.tsx` (`initialMockContacts`) |
| Two-way messaging | Airbnb, Booking.com | ◐ A chat UI exists, but both sides of every conversation live in the same browser. Messages are not persisted or delivered. | `src/components/chat/ChatInterface.tsx` |
| Visit scheduling | Stanza (schedule a visit), UniAcco (expert arranges) | ○ Absent — the enquiry form has no date/visit concept. | `src/components/enquiry/EnquiryForm.tsx` (schema: name, e-mail, phone, message only) |
| Booking / request-to-book / token payment | Airbnb, Booking.com, UniAcco | ○ Absent, and out of scope for the free-tier phase (see `docs/ARCHITECTURE_V2.md`); the honest production step is enquiry → visit → host-confirmed reservation state, without payments. | — |
| Contact-detail protection | Airbnb/Booking.com (in-platform messaging first, numbers masked) | ○ The form *requires* a 10-digit phone number and stores it in localStorage, where any script on the page can read it — collection without delivery or protection. | `src/components/enquiry/EnquiryForm.tsx` (phone regex + `localStorage.setItem`) |
| Notifications (e-mail/push on reply) | All four | ○ Absent. | No implementation in `src/` |

## 6. Retention

| Capability | Reference products | StudentStay | Evidence |
|---|---|---|---|
| Favourites / wishlist | All four | ◐ Works, but only in localStorage on one device; not attached to the account. | `src/lib/property-utils.ts` (`FAVORITES_KEY`), `src/app/favorites/page.tsx` |
| Recently viewed | Airbnb, Booking.com | ◐ Works, localStorage only. | `src/app/page.tsx`, `src/app/property/[id]/page.tsx` |
| Roommate matching | None of the four (a genuine StudentStay differentiator) | ● Six-factor compatibility model with published weights and per-factor breakdowns, over 10 seeded profiles. ◐ for production: profiles are seed data, there is no opt-in profile creation, and matches cannot contact each other. | `src/lib/roommate.ts`, `src/app/roommates/page.tsx`, `src/lib/mock-data.ts` (`mockRoommates`) |
| Alerts / digests | Booking.com, UniAcco | ○ Absent. | No implementation in `src/` |

## 7. Admin & operations

| Capability | Reference products | StudentStay | Evidence |
|---|---|---|---|
| Moderation queue (approve/reject listings) | All four (internal tooling) | ○ Absent. | No route under `src/app/` |
| User management (suspend abusive accounts) | All four | ○ Absent. | — |
| Content reports handling | All four | ○ Absent (no reports exist to handle). | — |
| Platform metrics (listings live, enquiries, conversion) | All four | ○ Absent. | — |
| Audit trail of privileged actions | Booking.com, Airbnb (internal) | ○ Absent. | — |

## 8. Platform engineering

| Capability | Production expectation | StudentStay | Evidence |
|---|---|---|---|
| Persistent database | Firestore/Postgres behind every screen | ○ No database is connected. Firestore initialisation is commented out; the only Firestore references in the repo are those two comments. There is no `firebase.json` and no security-rules file. | `src/lib/firebase/config.ts:4,25` |
| Server-side authorisation | Rules/policies enforced at the data layer | ○ Nothing to enforce — there is no data layer. The only server code is one search action. | `src/app/actions.ts` (sole `"use server"` module) |
| API surface / gateway concerns | Auth guard, validation, rate limits on every write | ○ No API routes exist (`src/app/api/` does not exist), no middleware exists (`src/middleware.ts` does not exist). The single server action performs no authentication, no rate limiting, and validates only that the query is a string. | `src/app/actions.ts` |
| Rate limiting / abuse controls | Per-user and per-IP budgets on writes and AI | ○ Absent. With a Gemini key configured, `performAiSearch` can be invoked by anyone, unbounded — each call spends the owner's free-tier quota. | `src/app/actions.ts` |
| Caching | CDN + data cache tuned to a read budget | ◐ Netlify CDN serves the static shell; all "data" is bundled JavaScript, so there is nothing to cache-manage yet — and every visitor downloads the whole 54-listing dataset inside the page bundle. | `src/lib/mock-data.ts` imported by `src/app/page.tsx`, `src/app/map/page.tsx`, `src/app/property/[id]/page.tsx` |
| Security headers / CSP | Set deliberately | ○ `next.config.ts` sets no headers at all. | `next.config.ts` |
| Build integrity | Type errors fail the build | ○ The opposite is configured: `typescript.ignoreBuildErrors: true` and `eslint.ignoreDuringBuilds: true` (the codebase does pass `tsc --noEmit` when run manually, but the build would not catch a regression). | `next.config.ts`, `package.json` (`typecheck` script) |
| Secrets handling | Server secrets in env only, never client-side | ● Done properly: `GEMINI_API_KEY` is read server-side only, `.env*` is git-ignored, `.env.example` is placeholders. The Maps key is a browser key by design and the code degrades honestly without it. | `.env.example`, `src/app/actions.ts`, `.gitignore` |
| Observability | Error boundaries, logs, usage dashboards | ◐ Friendly empty states exist throughout; errors are `console.*` only (the mock auth module logs every sign-in attempt, including e-mail addresses). No error boundary, no metrics. | `src/lib/firebase/auth.ts` (`console.log` in sign-in/sign-up), `src/app/actions.ts` |
| Tests / CI | Rules tests, E2E journeys, CI on PRs | ◐ An offline ranking evaluation exists and is genuinely good (`scripts/evaluate.ts`, `docs/EVALUATION.md`). There are no unit/integration/E2E tests and no CI configuration (`.github/` does not exist). | `scripts/`, repo root |

---

## The ten largest gaps (input to the architecture)

1. **No database.** Every screen reads a bundled constant; nothing any user
   does survives a page reload. (`src/lib/mock-data.ts`, `src/lib/firebase/config.ts`)
2. **No real authentication.** In-memory mock with plaintext passwords; the
   Firebase project the config points at is never used. (`src/lib/firebase/auth.ts`)
3. **No roles, therefore no supply side.** Hosts cannot exist, so listings
   can never be created, edited, priced or withdrawn. (§1, §2)
4. **Enquiries go nowhere.** The platform's core transaction is a
   localStorage write and a scripted chat. (`EnquiryForm.tsx`, `ChatInterface.tsx`)
5. **No trust machinery.** Verification is an asserted boolean, reviews are
   seed copy, reporting does not exist. (§4)
6. **No admin surface.** Nothing can be moderated, suspended or measured. (§7)
7. **No availability model.** The single most decision-relevant fact about a
   PG — whether a bed is free and from when — is not in the schema. (`src/lib/types.ts`)
8. **No abuse controls on the one real server endpoint.** The Gemini-backed
   search action is unauthenticated and unthrottled. (`src/app/actions.ts`)
9. **No persistence for retention features.** Favourites, compare and
   roommate profiles are per-device or seed data. (§6)
10. **No platform safety net.** No security headers, no rules file, no CI,
    build configured to ignore type errors. (§8)

What is *not* a gap, and must be protected during the rebuild: the ranking
engine and its evaluation harness, the roommate compatibility model, the
score-breakdown transparency pattern, and the noticeboard design system
(`DESIGN.md`). The production architecture in `docs/ARCHITECTURE_V2.md` is
built around keeping all four.
