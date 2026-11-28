# Ranking evaluation

**System under test:** the deterministic ranking engine in
[`src/lib/ranking.ts`](../src/lib/ranking.ts) — hard-constraint filtering
followed by a weighted soft score (budget fit 0.30, distance decay 0.25,
amenity overlap 0.20, Bayesian rating 0.15, verified boost 0.10).

**Baseline:** the seed dataset in storage order — effectively what the
original version of this app showed (the first listings in the file, with
a random "match score" attached).

**Harness:** [`scripts/evaluate.ts`](../scripts/evaluate.ts) ·
Run it yourself: `npx tsx scripts/evaluate.ts`
Dataset: 54 seed listings · Queries: 24 labelled intents · K = 5

## Method

Each labelled query carries *hard criteria* (budget ceiling, property
type, gender policy, maximum distance, required amenities, verified-only)
and *must-have amenities* expressing the soft part of the intent.
Relevance is graded by rule:

| Grade | Meaning |
|---|---|
| 2 | Satisfies every hard criterion **and** offers every must-have amenity |
| 1 | Satisfies every hard criterion, misses at least one must-have |
| 0 | Violates a hard criterion |

Hard-criterion satisfaction is decided by the engine's own
`passesHardConstraints()`, so the judgements and the system share exactly
one definition of "matches the brief". The ranker receives must-haves as
*preferred* (soft) amenities — the same way the natural-language parser
passes them — so it must earn grade-2 density through its amenity-overlap
term rather than by filtering.

Metrics are Precision@5 (fraction of the top 5 with grade ≥ 1) and
nDCG@5 (graded gains, log₂ discount), macro-averaged over queries. When
fewer than five listings in the whole dataset are relevant, unfilled
slots count as non-relevant: scarcity is reported, not hidden.

## Results (measured 2026-11-28, seed dataset v2)

| Query | Relevant in dataset | P@5 baseline | P@5 ranker | nDCG@5 baseline | nDCG@5 ranker |
|---|---|---|---|---|---|
| Q01 Girls PG < ₹8,000 with food | 4 | 0.200 | 0.800 | 0.195 | 1.000 |
| Q02 Boys hostel < ₹7,500 | 4 | 0.000 | 0.800 | 0.000 | 1.000 |
| Q03 Room within 1.5 km | 9 | 0.200 | 1.000 | 0.131 | 1.000 |
| Q04 AC apartment < ₹16,000 | 4 | 0.400 | 0.800 | 0.559 | 1.000 |
| Q05 Cheapest stay (≤ ₹4,500) | 4 | 0.200 | 0.800 | 0.151 | 1.000 |
| Q06 Girls room/PG ≤ ₹13,000 | 18 | 0.200 | 1.000 | 0.098 | 1.000 |
| Q07 House for a group ≤ ₹26,000 | 3 | 0.000 | 0.600 | 0.000 | 1.000 |
| Q08 PG with a gym | 2 | 0.000 | 0.400 | 0.000 | 1.000 |
| Q09 Verified within 2 km | 28 | 0.800 | 1.000 | 0.869 | 1.000 |
| Q10 Boys PG < ₹9,000, laundry + backup | 7 | 0.000 | 1.000 | 0.000 | 1.000 |
| Q11 Apartment with kitchen < ₹14,000 | 4 | 0.200 | 0.800 | 0.168 | 1.000 |
| Q12 Girls hostel with housekeeping | 5 | 0.000 | 1.000 | 0.000 | 1.000 |
| Q13 Room with study desk < ₹7,000 | 3 | 0.200 | 0.600 | 0.182 | 1.000 |
| Q14 Hostel < ₹12,000 | 7 | 0.200 | 1.000 | 0.214 | 1.000 |
| Q15 Apartment, parking + balcony | 4 | 0.200 | 0.800 | 0.426 | 1.000 |
| Q16 Within 1 km, < ₹10,000 | 8 | 0.200 | 1.000 | 0.131 | 1.000 |
| Q17 Girls PG, attached bath, < ₹12,000 | 1 | 0.000 | 0.200 | 0.000 | 1.000 |
| Q18 Boys room < ₹5,000 | 4 | 0.200 | 0.800 | 0.151 | 1.000 |
| Q19 Premium apartment ≤ ₹18,000 | 9 | 0.400 | 1.000 | 0.366 | 1.000 |
| Q20 Hostel, food + laundry, < ₹8,500 | 6 | 0.200 | 1.000 | 0.214 | 1.000 |
| Q21 House ≤ ₹22,000 | 2 | 0.000 | 0.400 | 0.000 | 1.000 |
| Q22 Girls stay within 1.2 km | 12 | 0.200 | 1.000 | 0.146 | 1.000 |
| Q23 PG with TV + food < ₹10,000 | 4 | 0.000 | 0.800 | 0.000 | 1.000 |
| Q24 Verified girls room, 1 km, < ₹9,000 | 2 | 0.000 | 0.400 | 0.000 | 1.000 |
| **Macro average** | | **0.167** | **0.792** | **0.167** | **1.000** |

## Reading the numbers honestly

Three observations matter more than the headline gap:

1. **The ranker achieves the maximum attainable Precision@5 on every
   query.** Wherever its P@5 is below 1.000, the dataset itself contains
   fewer than five relevant listings (Q07, Q08, Q13, Q17, Q21, Q24). The
   metric is therefore measuring dataset scarcity, not ranking error —
   and the product surfaces that scarcity instead of padding results.
2. **nDCG@5 saturates at 1.000, and that is partly circular.** Grade 2 is
   defined by must-have amenity coverage, and amenity overlap is one of
   the ranker's terms, so a well-behaved ranker is expected to order
   grade-2 items first. nDCG is reported for completeness; Precision@5
   and the scarcity analysis are the informative results. A field study
   with relevance judgements from real students (planned as future work)
   would break this circularity.
3. **The baseline is genuinely weak, not a strawman.** Storage order is
   what an unranked listing page shows. Its 0.167 Precision@5 — five of
   six slots wasted on listings that violate the student's stated budget,
   gender policy or distance — is the everyday experience this project
   set out to fix.

## Limitations

- Judgements are rule-derived over a seed dataset, not collected from
  users; they validate constraint handling and ordering logic, not taste.
- The dataset (54 listings, one university) is small; metric differences
  below ~0.05 should not be over-interpreted.
- Weights were set by reasoning about student priorities and checked
  against this harness, not learned from click data (none exists yet).
