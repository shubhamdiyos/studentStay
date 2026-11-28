# StudentStay: Transparent Hybrid Ranking and Roommate Compatibility Matching for Student Housing

**An MCA capstone technical report — Sharda University, Greater Noida**

---

## Abstract

Students searching for off-campus housing face listing platforms optimised
for advertisers, not for fit: results arrive in paid or arbitrary order,
"match scores" are unexplained, and the constraints that actually decide
a student's life — budget ceiling, gender policy, distance from campus,
food — are treated as afterthought filters. This project designs,
implements and evaluates **StudentStay**, a housing discovery system for
the area around Sharda University built around two transparent scoring
models: (1) a **hybrid ranking engine** that combines hard-constraint
filtering with a weighted soft score over budget fit, distance decay,
amenity overlap, a Bayesian-averaged resident rating and a verification
signal; and (2) a **roommate compatibility matcher** that scores pairs of
students over six lifestyle factors with published weights and per-factor
explanations. On a labelled set of 24 housing intents over a 54-listing
seed dataset, the ranking engine raises Precision@5 from 0.167 (storage
order baseline) to 0.792 — the maximum attainable given dataset scarcity —
while exposing a complete score breakdown for every result. An optional
large-language-model layer (Google Gemini via Genkit) can interpret
free-text queries, but the system is fully functional and fully evaluated
without it: ranking is deterministic, reproducible and inspectable.

**Keywords:** recommender systems, learning-to-rank (hand-crafted),
information retrieval evaluation, roommate matching, student housing,
explainable AI

---

## 1. Problem statement

A first-year student arriving in Greater Noida must choose housing under
time pressure, with incomplete information, in a market of PGs, hostels,
owner-let rooms and flats whose offerings are described inconsistently.
Three concrete failures of incumbent platforms motivate this work:

1. **Ordering without accountability.** Listings are ordered by payment
   or recency. The student cannot tell *why* a result appears first, and
   stated constraints (budget, gender) are routinely violated in results.
2. **Scores without semantics.** Where "match scores" exist, they are
   opaque — in the first version of this very system, they were literally
   random numbers in [70, 100). A score that cannot be recomputed by hand
   cannot be trusted, audited or improved.
3. **The roommate is invisible.** Housing choice is joint with roommate
   choice, yet platforms treat them as unrelated problems, although
   lifestyle friction (sleep, food, guests) is a primary cause of
   mid-semester moves.

**Research question.** Can a fully transparent, deterministic scoring
system — no learned model, no black box — deliver measurably better
housing search results than unordered presentation, while explaining
every score it assigns?

## 2. Approach overview

StudentStay answers with a pipeline of inspectable stages:

```
query ──► interpretation ──► hard constraints ──► weighted soft score ──► ranked results + breakdown
             │                        │                      │
   deterministic parser        budget, gender,        five published terms
   (always available)          type, distance,        with fixed weights
   + optional Gemini           required amenities
     (only rephrases
      into criteria)
```

Design principles:

- **Determinism first.** The ranking path has no external dependency and
  no randomness; the same input always yields the same output, which is
  what makes the offline evaluation in §5 reproducible.
- **The LLM is an interpreter, never the ranker.** Gemini (via Genkit
  flows) may rephrase a free-text query into structured criteria. The
  criteria are then ranked by the same engine, and any LLM failure —
  including a missing API key — falls back silently to a deterministic
  keyword parser with equivalent output shape.
- **Every score ships its working.** The UI displays the factors behind
  each match score; the roommate matcher displays all six factor
  agreements behind each compatibility score.

## 3. The ranking model

Let *P* be the set of listings and *c* a criteria object assembled from
the student's filters and/or parsed query.

### 3.1 Hard constraints

A listing *p* is eligible iff all of the following hold:

- `price(p) ≤ budgetMax(c)` when a budget is given;
- `type(p) ∈ types(c)` when types are given;
- gender compatibility: a *Girls* seeker matches *Girls* and *Co-ed*
  listings (symmetrically for *Boys*); a *Co-ed* seeker matches all;
- `distance(p) ≤ maxDistance(c)` when given, where distance is the
  haversine distance from the campus gate computed from coordinates at
  dataset build time — never a hand-written claim;
- `requiredAmenities(c) ⊆ amenities(p)`;
- `verified(p)` when verified-only is requested.

### 3.2 Soft score

For eligible listings,

```
score(p, c) = 0.30 · budgetFit + 0.25 · distance + 0.20 · amenityOverlap
            + 0.15 · rating    + 0.10 · verifiedBoost            ∈ [0, 1]
```

with components in [0, 1]:

- **Budget fit** — `0.5 + 0.5·(1 − price/budgetMax)`; any in-budget
  listing keeps at least half credit, so the term rewards thrift without
  making the cheapest listing win automatically. Neutral 0.5 with no
  stated budget.
- **Distance** — exponential decay `exp(−d / 2.0)` with *d* in km:
  ≈ 0.61 at 1 km, 0.37 at 2 km, 0.08 at 5 km. The decay constant encodes
  the observation that walking-distance differences matter most close to
  campus.
- **Amenity overlap** — `|preferred ∩ offered| / |preferred|`; neutral
  0.5 when the student named no preferences.
- **Rating** — Bayesian average `(v/(v+m))·R + (m/(v+m))·C` with
  *v* = review count, *R* = listing mean, *m* = 10 prior strength,
  *C* = dataset mean, normalised by 5. A 4.9 from 3 reviews therefore
  ranks below a 4.6 from 90 — the standard correction for small-sample
  rating inflation.
- **Verified boost** — 1 if the listing was physically visited, else 0.

Weights were fixed *a priori* from the relative cost of each failure
mode to a student (an unaffordable or far listing is worse than a
slightly lower-rated one) and then validated, not fitted, on the
evaluation harness.

### 3.3 Natural-language interpretation

The deterministic parser (`parseNaturalQuery`) maps free text to
criteria with explicit rules: budget phrases ("under 8000", "₹10,000",
"8k"), distance phrases ("within 2 km", "near campus" → 1.5 km),
gender and type keywords, and a 16-amenity keyword dictionary. Amenities
found in prose become *preferred* (soft) rather than required, so a
query like "with laundry and AC" ranks imperfect matches instead of
returning an empty page — and when hard constraints match nothing, the
search layer relaxes to soft-only ranking and says so in the UI.

## 4. The roommate compatibility model

Given seeker preferences *a* and candidate preferences *b* over six
factors, compatibility is a weighted sum of factor agreements
`agreeᵢ ∈ [0, 1]`:

```
compat(a, b) = Σᵢ wᵢ · agreeᵢ(a, b),   Σwᵢ = 1
```

| Factor | Weight | Agreement rule |
|---|---|---|
| Budget | 0.20 | `min/max` of the two budget ceilings |
| Sleep schedule | 0.18 | exact = 1; either *Flexible* = 0.7; *Early riser* vs *Night owl* = 0.15 |
| Study habits | 0.18 | 4×4 matrix; *Quiet room* vs *Music on* = 0.2 (the known friction pair) |
| Cleanliness | 0.16 | ordinal (Relaxed/Moderate/Spotless), −0.4 per step |
| Food preference | 0.14 | 4×4 matrix; *Vegetarian* vs *Non-vegetarian* = 0.25 |
| Guests policy | 0.14 | ordinal (No/Occasional/Welcome), −0.45 per step |

The model is deliberately rule-based: with ten seed profiles there is no
data from which to learn weights, and a formula a student can read —
shown factor by factor in the UI — is preferable to an opaque embedding
similarity that neither the student nor the examiner can audit.

## 5. Evaluation

**Protocol.** 24 labelled intents over the 54-listing seed dataset.
Relevance is graded by rule: grade 2 = satisfies all hard criteria and
all must-have amenities; grade 1 = satisfies hard criteria only; grade 0
= violates a hard criterion. Judgement reuses the engine's own
`passesHardConstraints()`, guaranteeing one shared definition of a match.
Metrics: Precision@5 and nDCG@5, macro-averaged; unfilled top-5 slots
(when fewer than five listings are relevant) count as non-relevant.

**Results.**

| System | Precision@5 | nDCG@5 |
|---|---|---|
| Baseline (storage order) | 0.167 | 0.167 |
| Ranking engine | **0.792** | **1.000** |

The engine attains the maximum Precision@5 the dataset permits on every
query: every sub-1.000 score coincides with fewer than five relevant
listings existing at all (scarcity, surfaced honestly in the product).
Full per-query results and a discussion of the nDCG saturation caveat —
grade 2 is defined partly by amenity coverage, which the ranker also
scores, so nDCG is reported for completeness while Precision@5 carries
the evidential weight — are in [`EVALUATION.md`](EVALUATION.md).
Reproduce with `npx tsx scripts/evaluate.ts`.

## 6. Limitations

1. **Seed data.** All listings and reviews are authored seed data
   standing in for a Firestore collection; distances and prices are
   realistic for Greater Noida but no listing is a live offer.
2. **Rule-derived judgements.** Evaluation validates constraint handling
   and ordering logic against stated intents. It cannot validate taste:
   whether students *prefer* the top-ranked stay needs human judgements.
3. **Hand-set weights.** Both models' weights are reasoned, not learned.
   With interaction data, learning-to-rank (e.g. LambdaMART) over the
   same five features is the natural successor — the feature design here
   is deliberately the feature set such a model would consume.
4. **Mock authentication.** The auth layer is an in-memory mock behind
   the same interface as Firebase Auth, so the ranking work could be
   evaluated without a live backend; wiring real Firebase is
   configuration, not research.
5. **Single campus.** Distances, neighbourhoods and the amenity
   dictionary are tuned to one university's geography.

## 7. Future work

- **Field study:** collect relevance judgements and roommate outcomes
  from a cohort of incoming students; re-evaluate, and test whether
  predicted compatibility correlates with semester-end satisfaction.
- **Learned ranking:** log impressions/clicks (with consent), fit a
  learning-to-rank model over the five interpretable features, and
  compare against the hand-set weights under the same harness.
- **Semantic retrieval:** replace the keyword dictionary with embedding
  retrieval (Gemini embeddings over listing descriptions) fused with the
  structured score — the optional Genkit layer is the seam for this.
- **Firestore migration:** move the seed dataset behind the repository
  interface the UI already consumes, enabling live listings, host
  onboarding and review submission.
- **Fairness audit:** verify the gender-policy constraint and verified
  boost do not systematically bury new or unverified-but-legitimate
  hosts; add a small exploration slot in results if they do.

## 8. Artefacts

| Artefact | Location |
|---|---|
| Ranking engine | `src/lib/ranking.ts` |
| Roommate matcher | `src/lib/roommate.ts` |
| Seed dataset (documented) | `src/lib/mock-data.ts` |
| Evaluation harness | `scripts/evaluate.ts` |
| Evaluation report | `docs/EVALUATION.md` |
| Optional LLM layer | `src/ai/flows/`, `src/app/actions.ts` |
