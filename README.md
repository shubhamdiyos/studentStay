# StudentStay

**Student housing near Sharda University, Greater Noida — ranked by a
transparent scoring engine, with roommate compatibility matching.**

StudentStay lists PGs, hostels, single rooms, flats and houses around
campus and orders them with a deterministic ranking engine whose weights
are published in the app itself: budget fit, distance from the campus
gate, amenity overlap, a Bayesian-averaged resident rating, and a
verification signal. Every match score can be recomputed by hand from
the listing data — there are no random numbers and no black box. An
optional Gemini layer can interpret free-text queries, but the product
is complete without it.

> **Academic context.** StudentStay is an MCA capstone project
> (Sharda University). The method is written up as a technical report in
> [`docs/RESEARCH.md`](docs/RESEARCH.md) and measured in
> [`docs/EVALUATION.md`](docs/EVALUATION.md).

## Screenshots

| Home | A listing |
|---|---|
| ![Home](docs/screenshots/home-desktop.png) | ![Property detail](docs/screenshots/property-desktop.png) |

| Roommate matching | Compare |
|---|---|
| ![Roommates](docs/screenshots/roommates-desktop.png) | ![Compare](docs/screenshots/compare-desktop.png) |

## Features

- **Ranked search** — type "girls PG under ₹8,000 with laundry near
  campus" and a deterministic parser turns it into structured criteria;
  results are ranked by the engine, with the two strongest reasons shown
  on every card. If a Gemini key is configured, it may interpret the
  query first — the ranking is identical either way, and a missing key
  never produces an error.
- **Advanced filters** — type, budget range, sharing, gender,
  furnishing, must-have amenities, maximum distance, verified-only,
  and five sort orders, all applied instantly against the dataset.
- **Score breakdowns** — every listing page shows its five factor
  scores against a typical student budget, as a ruled ledger.
- **Compare tray** — pin up to three stays from any card and read them
  side by side, with best-value marks for rent, distance and rating.
- **Roommate matching** — a six-question quiz (budget, sleep, food,
  study habits, cleanliness, guests) scores every candidate with a
  published weighted formula and a per-factor breakdown.
- **Map + distance ledger** — an interactive Google Map when a key is
  configured; otherwise an honest notice plus every stay ordered by its
  real haversine distance from the campus gate.
- **Favourites, recently viewed, enquiries → chat** — the full student
  journey, persisted locally.
- **54-listing seed dataset** — hand-authored PGs, hostels, rooms,
  flats and houses across Knowledge Park and the Alpha–Omega sectors,
  with coordinates, verified flags, ratings and resident reviews.

## How ranking works

```
score = 0.30·budgetFit + 0.25·distance + 0.20·amenityOverlap
      + 0.15·bayesianRating + 0.10·verifiedBoost
```

Hard constraints (budget ceiling, gender policy, type, distance,
required amenities) filter first; the weighted score orders what
survives. Measured on 24 labelled intents, the engine lifts
Precision@5 from **0.167** (unordered baseline) to **0.792** — the
maximum the dataset's scarcity allows. Full method, formulae and
per-query results: [`docs/RESEARCH.md`](docs/RESEARCH.md) ·
[`docs/EVALUATION.md`](docs/EVALUATION.md)

## Architecture

```mermaid
flowchart TD
    UI["Next.js UI<br/>(App Router, React 18)"]
    SA["Server actions<br/>src/app/actions.ts"]
    RANK["Ranking engine<br/>src/lib/ranking.ts"]
    ROOM["Roommate matcher<br/>src/lib/roommate.ts"]
    DATA["Seed dataset<br/>src/lib/mock-data.ts"]
    GENKIT["Genkit flows (optional)<br/>semantic search · recommendations"]
    GEMINI["Google Gemini"]
    AUTH["Firebase Auth<br/>(mock adapter in dev)"]

    UI -->|search| SA
    UI -->|filters, recommendations| RANK
    UI -->|roommate quiz| ROOM
    SA -->|criteria| RANK
    SA -.->|only when GEMINI_API_KEY set| GENKIT
    GENKIT -.-> GEMINI
    GENKIT -->|listing ids, re-ranked by engine| RANK
    RANK --> DATA
    ROOM --> DATA
    UI --> AUTH
```

## Tech stack

Next.js 15 (App Router) · React 18 · TypeScript · Tailwind CSS ·
shadcn/ui (Radix) · Genkit + Google Gemini (optional) · Firebase Auth ·
Google Maps (optional) · Lucide icons

## Getting started

```bash
npm install
cp .env.example .env.local   # placeholders are fine for local dev
npm run dev                  # http://localhost:9002
```

The app runs fully on placeholders: auth is mocked locally, ranking is
deterministic, and the map shows its distance ledger. Fill in real
Firebase values in `.env.local` to point at a live project, and set
`GEMINI_API_KEY` (server-only, never commit it) to enable the optional
semantic-search interpretation layer.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 9002 (Turbopack) |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npx tsx scripts/evaluate.ts` | Run the ranking evaluation harness |

## Project structure

```
src/
  app/            routes: home, property, map, compare, roommates,
                  favorites, chat, login, signup, profile + actions
  ai/             Genkit flows (optional Gemini layer)
  components/     layout, properties, search, home, chat, auth, ui
  lib/
    ranking.ts    the ranking engine (constraints + weighted score)
    roommate.ts   compatibility matcher
    mock-data.ts  documented 54-listing seed dataset + roommates
    types.ts      domain model
scripts/
  evaluate.ts     offline evaluation harness (P@5, nDCG@5)
docs/
  RESEARCH.md     capstone technical report
  EVALUATION.md   measured results + methodology
  screenshots/    UI captures
DESIGN.md         the design system ("campus noticeboard")
```

## A note on the data

Listings are a documented seed dataset for demonstration and
evaluation — realistic for Greater Noida, but not live offers. The
dataset is the seam where a Firestore collection would attach; the UI
consumes it through the same types either way.
