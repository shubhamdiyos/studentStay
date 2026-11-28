// src/app/roommates/page.tsx
"use client";

import { useMemo, useState } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';
import { mockRoommates } from '@/lib/mock-data';
import { rankRoommates } from '@/lib/roommate';
import { formatINR } from '@/lib/property-utils';
import type {
  CleanlinessLevel,
  FoodPreference,
  GuestsPolicy,
  RoommatePreferences,
  SleepSchedule,
  StudyHabit,
} from '@/lib/types';

const SLEEP: SleepSchedule[] = ['Early riser', 'Night owl', 'Flexible'];
const FOOD: FoodPreference[] = ['Vegetarian', 'Eggetarian', 'Non-vegetarian', 'No preference'];
const STUDY: StudyHabit[] = ['Library regular', 'Quiet room', 'Music on', 'Group study'];
const CLEAN: CleanlinessLevel[] = ['Relaxed', 'Moderate', 'Spotless'];
const GUESTS: GuestsPolicy[] = ['No guests', 'Occasional guests', 'Guests welcome'];

const DEFAULT_PREFS: RoommatePreferences = {
  budgetMax: 9000,
  sleepSchedule: 'Flexible',
  foodPreference: 'No preference',
  studyHabits: 'Library regular',
  cleanliness: 'Moderate',
  guestsPolicy: 'Occasional guests',
};

function ChoiceRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        {label}
      </h3>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {options.map(option => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              value === option
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card hover:border-primary/60 hover:text-primary',
            )}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

function scoreTone(score: number): string {
  if (score >= 80) return 'bg-primary text-primary-foreground';
  if (score >= 60) return 'bg-accent text-accent-foreground';
  return 'bg-secondary text-secondary-foreground';
}

export default function RoommatesPage() {
  const [prefs, setPrefs] = useState<RoommatePreferences>(DEFAULT_PREFS);
  const [genderFilter, setGenderFilter] = useState<'Everyone' | 'Women' | 'Men'>('Everyone');

  const set = (patch: Partial<RoommatePreferences>) => setPrefs(prev => ({ ...prev, ...patch }));

  const results = useMemo(() => {
    const pool = mockRoommates.filter(p =>
      genderFilter === 'Everyone'
        ? true
        : genderFilter === 'Women'
          ? p.gender === 'Female'
          : p.gender === 'Male',
    );
    return rankRoommates(prefs, pool);
  }, [prefs, genderFilter]);

  return (
    <div className="container mx-auto px-4 py-10 md:py-14">
      <h1 className="section-title">Find a roommate you can actually live with</h1>
      <p className="section-lede mt-2">
        Six questions, one honest score. Every match shows its working —
        budget, sleep, food, study habits, cleanliness and guests — so an 87
        means something specific, not a vibe.
      </p>

      {/* The quiz */}
      <section aria-label="Your preferences" className="mt-9 rounded-lg border border-border bg-card p-5 sm:p-7">
        <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
          <div>
            <div className="flex items-baseline justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                Your monthly budget
              </h3>
              <span className="figure text-sm font-semibold">
                up to {formatINR(prefs.budgetMax)}
              </span>
            </div>
            <Slider
              min={4000}
              max={16000}
              step={500}
              value={[prefs.budgetMax]}
              onValueChange={v => set({ budgetMax: v[0] })}
              className="mt-4"
              aria-label="Your monthly budget"
            />
            <div className="mt-6">
              <ChoiceRow label="Sleep schedule" options={SLEEP} value={prefs.sleepSchedule} onChange={v => set({ sleepSchedule: v })} />
            </div>
            <div className="mt-6">
              <ChoiceRow label="Food preference" options={FOOD} value={prefs.foodPreference} onChange={v => set({ foodPreference: v })} />
            </div>
          </div>
          <div>
            <ChoiceRow label="Study habits" options={STUDY} value={prefs.studyHabits} onChange={v => set({ studyHabits: v })} />
            <div className="mt-6">
              <ChoiceRow label="Cleanliness" options={CLEAN} value={prefs.cleanliness} onChange={v => set({ cleanliness: v })} />
            </div>
            <div className="mt-6">
              <ChoiceRow label="Guests" options={GUESTS} value={prefs.guestsPolicy} onChange={v => set({ guestsPolicy: v })} />
            </div>
          </div>
        </div>
        <div className="mt-7 flex flex-wrap items-center gap-2 border-t border-dashed border-border pt-5">
          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            Looking for
          </span>
          {(['Everyone', 'Women', 'Men'] as const).map(g => (
            <button
              key={g}
              type="button"
              aria-pressed={genderFilter === g}
              onClick={() => setGenderFilter(g)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                genderFilter === g
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card hover:border-primary/60 hover:text-primary',
              )}
            >
              {g}
            </button>
          ))}
        </div>
      </section>

      {/* Ranked matches */}
      <section aria-label="Your matches" className="mt-10">
        <h2 className="font-display text-2xl font-semibold">
          {results.length} {results.length === 1 ? 'student' : 'students'}, best match first
        </h2>
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          {results.map(({ profile, score, factors }) => (
            <article key={profile.id} className="flex flex-col rounded-lg border border-border bg-card p-5 shadow-[0_1px_2px_hsl(var(--foreground)/0.06),0_10px_28px_-14px_hsl(var(--foreground)/0.2)] sm:p-6">
              <div className="flex items-start gap-4">
                <Avatar className="h-16 w-16 border border-border">
                  <AvatarImage src={profile.avatarUrl} alt={profile.name} />
                  <AvatarFallback className="bg-secondary font-display text-lg font-semibold text-secondary-foreground">
                    {profile.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-xl font-semibold leading-snug">{profile.name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {profile.program} · looking in {profile.area}
                  </p>
                </div>
                <div className={cn('figure rounded-lg px-3 py-2 text-center', scoreTone(score))}>
                  <span className="block text-2xl font-semibold leading-none">{score}</span>
                  <span className="mt-1 block text-[10px] font-medium uppercase tracking-wide opacity-80">
                    match
                  </span>
                </div>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{profile.bio}</p>

              <dl className="mt-5 space-y-2.5 border-t border-dashed border-border pt-4">
                {factors.map(f => (
                  <div key={f.key} className="grid grid-cols-[92px_1fr] items-baseline gap-x-3 sm:grid-cols-[92px_110px_1fr]">
                    <dt className="text-xs font-semibold">{f.label}</dt>
                    <dd className="flex items-center gap-2">
                      <span className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <span
                          className={cn('block h-full rounded-full', f.agreement >= 0.6 ? 'bg-primary' : 'bg-accent')}
                          style={{ width: `${Math.round(f.agreement * 100)}%` }}
                        />
                      </span>
                      <span className="figure text-xs font-medium">{Math.round(f.agreement * 100)}</span>
                    </dd>
                    <dd className="col-span-2 mt-0.5 text-xs text-muted-foreground sm:col-span-1 sm:mt-0">
                      {f.note}
                    </dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
        <p className="mt-8 max-w-2xl text-sm text-muted-foreground">
          How the score is built: budget agreement counts 20%, sleep and study
          habits 18% each, cleanliness 16%, food and guests 14% each. The full
          formula — and why it is a rule, not a black box — is in the project
          research notes.
        </p>
      </section>
    </div>
  );
}
