/**
 * StudentStay ranking evaluation harness.
 *
 * Run:  npx tsx scripts/evaluate.ts
 *
 * Method (see docs/EVALUATION.md for the full write-up):
 * - 24 labelled queries. Each query carries structured criteria (the hard
 *   intent a student expressed — budget, type, gender, distance, required
 *   amenities) plus a set of "must-have" amenities that express the soft
 *   part of the intent.
 * - Relevance is graded by rule, not by opinion:
 *     grade 2 — listing satisfies all hard criteria AND all must-haves
 *     grade 1 — listing satisfies all hard criteria, misses a must-have
 *     grade 0 — listing violates a hard criterion
 *   Hard-criterion satisfaction reuses passesHardConstraints() from the
 *   ranking engine itself, so judgements and system share one definition.
 * - The ranker receives must-haves as *preferred* amenities (soft), exactly
 *   as the natural-language parser would pass them — it must earn grade-2
 *   density through its amenity-overlap term, not by filtering.
 * - Baseline = the seed dataset in storage order (what the original app
 *   effectively showed: the first listings in the file).
 * - Metrics: Precision@5 (grade ≥ 1) and nDCG@5 (graded gains), macro-
 *   averaged over queries. Slots the ranker cannot fill because fewer
 *   than five listings pass the hard constraints count as non-relevant —
 *   scarcity is reported, not hidden.
 */

import { mockProperties } from '../src/lib/mock-data';
import {
  passesHardConstraints,
  rankProperties,
  type RankCriteria,
} from '../src/lib/ranking';
import type { Property } from '../src/lib/types';

interface LabelledQuery {
  id: string;
  intent: string;
  criteria: RankCriteria;
  mustHave: string[];
}

const QUERIES: LabelledQuery[] = [
  { id: 'Q01', intent: 'Girls PG under ₹8,000 with food', criteria: { budgetMax: 8000, types: ['PG'], gender: 'Girls', requiredAmenities: ['food'] }, mustHave: ['wifi'] },
  { id: 'Q02', intent: 'Boys hostel under ₹7,500', criteria: { budgetMax: 7500, types: ['Hostel'], gender: 'Boys' }, mustHave: ['food'] },
  { id: 'Q03', intent: 'Single room within 1.5 km of campus', criteria: { types: ['Room'], maxDistanceKm: 1.5 }, mustHave: ['wifi', 'study desk'] },
  { id: 'Q04', intent: 'AC apartment under ₹16,000', criteria: { types: ['Apartment'], budgetMax: 16000, requiredAmenities: ['ac'] }, mustHave: ['wifi'] },
  { id: 'Q05', intent: 'Cheapest possible stay (≤ ₹4,500)', criteria: { budgetMax: 4500 }, mustHave: [] },
  { id: 'Q06', intent: 'Girls room or PG up to ₹13,000, attached bath preferred', criteria: { budgetMax: 13000, gender: 'Girls', types: ['Room', 'PG'] }, mustHave: ['attached bathroom'] },
  { id: 'Q07', intent: 'Full house for a group, up to ₹26,000', criteria: { types: ['House'], budgetMax: 26000 }, mustHave: ['parking'] },
  { id: 'Q08', intent: 'PG with a gym', criteria: { types: ['PG'], requiredAmenities: ['gym'] }, mustHave: ['food'] },
  { id: 'Q09', intent: 'Verified stays within 2 km', criteria: { maxDistanceKm: 2, verifiedOnly: true }, mustHave: ['wifi'] },
  { id: 'Q10', intent: 'Boys PG under ₹9,000 with laundry and power backup', criteria: { types: ['PG'], gender: 'Boys', budgetMax: 9000, requiredAmenities: ['laundry', 'power backup'] }, mustHave: ['food'] },
  { id: 'Q11', intent: 'Apartment with kitchen under ₹14,000', criteria: { types: ['Apartment'], budgetMax: 14000, requiredAmenities: ['kitchen'] }, mustHave: ['fridge'] },
  { id: 'Q12', intent: 'Girls hostel with housekeeping', criteria: { types: ['Hostel'], gender: 'Girls', requiredAmenities: ['housekeeping'] }, mustHave: ['food'] },
  { id: 'Q13', intent: 'Room with a study desk under ₹7,000', criteria: { types: ['Room'], budgetMax: 7000, requiredAmenities: ['study desk'] }, mustHave: ['wifi'] },
  { id: 'Q14', intent: 'Co-ed friendly hostel under ₹12,000', criteria: { types: ['Hostel'], budgetMax: 12000 }, mustHave: ['wifi', 'food'] },
  { id: 'Q15', intent: 'Apartment with parking and a balcony', criteria: { types: ['Apartment'], requiredAmenities: ['parking', 'balcony'] }, mustHave: ['kitchen'] },
  { id: 'Q16', intent: 'Anything within 1 km, under ₹10,000', criteria: { maxDistanceKm: 1, budgetMax: 10000 }, mustHave: ['wifi'] },
  { id: 'Q17', intent: 'Girls PG with attached bathroom under ₹12,000', criteria: { types: ['PG'], gender: 'Girls', budgetMax: 12000, requiredAmenities: ['attached bathroom'] }, mustHave: ['wifi'] },
  { id: 'Q18', intent: 'Boys room under ₹5,000', criteria: { types: ['Room'], gender: 'Boys', budgetMax: 5000 }, mustHave: [] },
  { id: 'Q19', intent: 'Premium apartment up to ₹18,000', criteria: { types: ['Apartment'], budgetMax: 18000 }, mustHave: ['ac', 'attached bathroom'] },
  { id: 'Q20', intent: 'Hostel with food and laundry under ₹8,500', criteria: { types: ['Hostel'], budgetMax: 8500, requiredAmenities: ['food', 'laundry'] }, mustHave: ['wifi'] },
  { id: 'Q21', intent: 'House up to ₹22,000', criteria: { types: ['House'], budgetMax: 22000 }, mustHave: ['kitchen'] },
  { id: 'Q22', intent: 'Any girls stay within 1.2 km', criteria: { gender: 'Girls', maxDistanceKm: 1.2 }, mustHave: ['wifi'] },
  { id: 'Q23', intent: 'PG with TV and food under ₹10,000', criteria: { types: ['PG'], budgetMax: 10000, requiredAmenities: ['tv', 'food'] }, mustHave: ['laundry'] },
  { id: 'Q24', intent: 'Verified girls room within 1 km under ₹9,000 (scarce)', criteria: { types: ['Room'], gender: 'Girls', maxDistanceKm: 1, budgetMax: 9000, verifiedOnly: true }, mustHave: ['wifi'] },
];

const K = 5;

function grade(p: Property, q: LabelledQuery): 0 | 1 | 2 {
  if (!passesHardConstraints(p, q.criteria)) return 0;
  if (q.mustHave.length > 0 && !q.mustHave.every(a => p.amenities.includes(a))) return 1;
  return 2;
}

function precisionAtK(ordered: Property[], q: LabelledQuery): number {
  const top = ordered.slice(0, K);
  const relevant = top.filter(p => grade(p, q) >= 1).length;
  return relevant / K; // unfilled slots count as non-relevant
}

function dcg(grades: number[]): number {
  return grades.reduce((sum, g, i) => sum + g / Math.log2(i + 2), 0);
}

function ndcgAtK(ordered: Property[], q: LabelledQuery, all: Property[]): number {
  const actual = ordered.slice(0, K).map(p => grade(p, q));
  const ideal = all.map(p => grade(p, q)).sort((a, b) => b - a).slice(0, K);
  const idcg = dcg(ideal);
  return idcg === 0 ? 0 : dcg(actual) / idcg;
}

interface Row {
  id: string;
  intent: string;
  relevant: number;
  baseP: number;
  rankP: number;
  baseN: number;
  rankN: number;
}

const rows: Row[] = QUERIES.map(q => {
  const baseline = mockProperties; // storage order
  const ranked = rankProperties(mockProperties, {
    ...q.criteria,
    preferredAmenities: q.mustHave,
  }).map(r => r.property);
  return {
    id: q.id,
    intent: q.intent,
    relevant: mockProperties.filter(p => grade(p, q) >= 1).length,
    baseP: precisionAtK(baseline, q),
    rankP: precisionAtK(ranked, q),
    baseN: ndcgAtK(baseline, q, mockProperties),
    rankN: ndcgAtK(ranked, q, mockProperties),
  };
});

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const f = (n: number) => n.toFixed(3);

console.log(`StudentStay ranking evaluation — ${QUERIES.length} labelled queries, ${mockProperties.length} listings, K=${K}\n`);
console.log('ID   Relevant  P@5 base  P@5 ranker  nDCG@5 base  nDCG@5 ranker  Intent');
for (const r of rows) {
  console.log(
    `${r.id}  ${String(r.relevant).padStart(8)}  ${f(r.baseP).padStart(8)}  ${f(r.rankP).padStart(10)}  ${f(r.baseN).padStart(11)}  ${f(r.rankN).padStart(13)}  ${r.intent}`,
  );
}
console.log('\nMacro averages:');
console.log(`  Precision@5  baseline ${f(avg(rows.map(r => r.baseP)))}   ranker ${f(avg(rows.map(r => r.rankP)))}`);
console.log(`  nDCG@5       baseline ${f(avg(rows.map(r => r.baseN)))}   ranker ${f(avg(rows.map(r => r.rankN)))}`);
