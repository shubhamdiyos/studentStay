# StudentStay — product brief

## What it is

A student-housing discovery system for the area around Sharda
University, Greater Noida: PGs, hostels, single rooms, flats and houses,
plus roommate matching. Built as an MCA capstone; the academic artefact
is as important as the app — the ranking method is published in
`docs/RESEARCH.md` and measured in `docs/EVALUATION.md`.

## Who it serves

- **Students** (primary): incoming and current Sharda students choosing
  housing under time pressure, mostly on phones, mostly in daylight.
  Their success = a shortlist that respects budget, gender policy and
  distance, with scores they can interrogate.
- **Hosts** (secondary, represented in data): PG owners, wardens and
  landlords whose listings carry a verified flag when physically visited.
- **Examiners/reviewers**: the codebase must read as defensible work —
  documented dataset, deterministic engine, reproducible evaluation.

## Product truths that design must honour

1. Scores are computed, never decorative. Every number in the UI can be
   recomputed from the dataset by hand.
2. Empty means empty. When nothing matches, the product says so instead
   of padding results.
3. Seed data is labelled as seed data (footer note) — the demo never
   pretends listings are live offers.
4. The AI layer is optional. Without a Gemini key the product loses
   nothing essential and shows no errors.
5. Mode: **Operate** for search/listings/compare/roommates (task
   completion, scanability), with a **Persuade**-lite home hero.

## Surfaces

`/` home + search + browse · `/property/[id]` · `/map` · `/compare` ·
`/roommates` · `/favorites` · `/chat` · `/login` · `/signup` ·
`/profile`
