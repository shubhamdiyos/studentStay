/**
 * Roommate compatibility matching.
 *
 * Given the seeker's own preferences (from the /roommates quiz) and a
 * candidate's stated preferences, produce a 0–100 compatibility score with
 * a per-factor breakdown. The model is a weighted sum of six factor
 * agreements, each in [0, 1]:
 *
 *   score = Σ wᵢ · agreeᵢ        with Σ wᵢ = 1
 *
 * Factor agreements are defined by small, inspectable rules (exact-match /
 * ordinal-distance / fixed matrices) rather than a learned model: with ten
 * seed profiles there is no data to learn from, and a rule the user can
 * read beats a black box they cannot. See docs/RESEARCH.md §4.
 */

import type {
  CleanlinessLevel,
  FoodPreference,
  GuestsPolicy,
  RoommatePreferences,
  RoommateProfile,
  SleepSchedule,
  StudyHabit,
} from './types';

/** Factor weights — budget and daily rhythm dominate lived compatibility. */
export const COMPATIBILITY_WEIGHTS = {
  budget: 0.2,
  sleepSchedule: 0.18,
  foodPreference: 0.14,
  studyHabits: 0.18,
  cleanliness: 0.16,
  guestsPolicy: 0.14,
} as const;

export type CompatibilityFactorKey = keyof typeof COMPATIBILITY_WEIGHTS;

export interface CompatibilityFactor {
  key: CompatibilityFactorKey;
  label: string;
  /** Agreement in [0, 1]. */
  agreement: number;
  weight: number;
  /** One-line human explanation, shown in the UI breakdown. */
  note: string;
}

export interface CompatibilityResult {
  profile: RoommateProfile;
  /** Weighted compatibility, 0–100. */
  score: number;
  factors: CompatibilityFactor[];
}

/* ------------------------- factor agreements ----------------------- */

/** Budgets agree in proportion to their overlap: equal budgets score 1,
 *  a budget half the other's scores 0.5. */
function budgetAgreement(a: RoommatePreferences, b: RoommatePreferences): number {
  return Math.min(a.budgetMax, b.budgetMax) / Math.max(a.budgetMax, b.budgetMax);
}

function sleepAgreement(a: SleepSchedule, b: SleepSchedule): number {
  if (a === b) return 1;
  if (a === 'Flexible' || b === 'Flexible') return 0.7;
  return 0.15; // Early riser vs Night owl — the classic friction pair
}

const FOOD_MATRIX: Record<FoodPreference, Record<FoodPreference, number>> = {
  Vegetarian: { Vegetarian: 1, Eggetarian: 0.6, 'Non-vegetarian': 0.25, 'No preference': 0.8 },
  Eggetarian: { Vegetarian: 0.6, Eggetarian: 1, 'Non-vegetarian': 0.7, 'No preference': 0.85 },
  'Non-vegetarian': { Vegetarian: 0.25, Eggetarian: 0.7, 'Non-vegetarian': 1, 'No preference': 0.85 },
  'No preference': { Vegetarian: 0.8, Eggetarian: 0.85, 'Non-vegetarian': 0.85, 'No preference': 1 },
};

function foodAgreement(a: FoodPreference, b: FoodPreference): number {
  return FOOD_MATRIX[a][b];
}

const STUDY_MATRIX: Record<StudyHabit, Record<StudyHabit, number>> = {
  'Library regular': { 'Library regular': 1, 'Quiet room': 0.9, 'Music on': 0.55, 'Group study': 0.7 },
  'Quiet room': { 'Library regular': 0.9, 'Quiet room': 1, 'Music on': 0.2, 'Group study': 0.5 },
  'Music on': { 'Library regular': 0.55, 'Quiet room': 0.2, 'Music on': 1, 'Group study': 0.65 },
  'Group study': { 'Library regular': 0.7, 'Quiet room': 0.5, 'Music on': 0.65, 'Group study': 1 },
};

function studyAgreement(a: StudyHabit, b: StudyHabit): number {
  return STUDY_MATRIX[a][b];
}

const CLEANLINESS_ORDER: Record<CleanlinessLevel, number> = { Relaxed: 0, Moderate: 1, Spotless: 2 };
const GUESTS_ORDER: Record<GuestsPolicy, number> = { 'No guests': 0, 'Occasional guests': 1, 'Guests welcome': 2 };

/** Ordinal factors: full agreement at distance 0, decaying per step. */
function ordinalAgreement(distance: number, perStep: number): number {
  return Math.max(0, 1 - distance * perStep);
}

/* ----------------------------- scoring ----------------------------- */

export function compatibility(
  mine: RoommatePreferences,
  candidate: RoommateProfile,
): CompatibilityResult {
  const theirs = candidate.preferences;

  const factors: CompatibilityFactor[] = [
    {
      key: 'budget',
      label: 'Budget',
      agreement: budgetAgreement(mine, theirs),
      weight: COMPATIBILITY_WEIGHTS.budget,
      note: `You up to ₹${mine.budgetMax.toLocaleString('en-IN')} · they up to ₹${theirs.budgetMax.toLocaleString('en-IN')}`,
    },
    {
      key: 'sleepSchedule',
      label: 'Sleep schedule',
      agreement: sleepAgreement(mine.sleepSchedule, theirs.sleepSchedule),
      weight: COMPATIBILITY_WEIGHTS.sleepSchedule,
      note: `You: ${mine.sleepSchedule} · them: ${theirs.sleepSchedule}`,
    },
    {
      key: 'foodPreference',
      label: 'Food',
      agreement: foodAgreement(mine.foodPreference, theirs.foodPreference),
      weight: COMPATIBILITY_WEIGHTS.foodPreference,
      note: `You: ${mine.foodPreference} · them: ${theirs.foodPreference}`,
    },
    {
      key: 'studyHabits',
      label: 'Study habits',
      agreement: studyAgreement(mine.studyHabits, theirs.studyHabits),
      weight: COMPATIBILITY_WEIGHTS.studyHabits,
      note: `You: ${mine.studyHabits} · them: ${theirs.studyHabits}`,
    },
    {
      key: 'cleanliness',
      label: 'Cleanliness',
      agreement: ordinalAgreement(
        Math.abs(CLEANLINESS_ORDER[mine.cleanliness] - CLEANLINESS_ORDER[theirs.cleanliness]),
        0.4,
      ),
      weight: COMPATIBILITY_WEIGHTS.cleanliness,
      note: `You: ${mine.cleanliness} · them: ${theirs.cleanliness}`,
    },
    {
      key: 'guestsPolicy',
      label: 'Guests',
      agreement: ordinalAgreement(
        Math.abs(GUESTS_ORDER[mine.guestsPolicy] - GUESTS_ORDER[theirs.guestsPolicy]),
        0.45,
      ),
      weight: COMPATIBILITY_WEIGHTS.guestsPolicy,
      note: `You: ${mine.guestsPolicy} · them: ${theirs.guestsPolicy}`,
    },
  ];

  const weighted = factors.reduce((sum, f) => sum + f.weight * f.agreement, 0);
  return { profile: candidate, score: Math.round(weighted * 100), factors };
}

/** Rank all candidate profiles for a seeker, best match first. */
export function rankRoommates(
  mine: RoommatePreferences,
  profiles: RoommateProfile[],
): CompatibilityResult[] {
  return profiles
    .map(p => compatibility(mine, p))
    .sort((a, b) => b.score - a.score);
}
