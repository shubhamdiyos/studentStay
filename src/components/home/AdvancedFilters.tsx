// src/components/home/AdvancedFilters.tsx
"use client";

import React from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { BadgeCheck, RotateCcw, TrainFront, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ALL_AMENITIES } from '@/lib/mock-data';
import { amenityIcons } from '@/components/properties/amenityIcons';
import {
  DEFAULT_FILTERS,
  type ListingFilters,
  type SortKey,
} from '@/lib/ranking';
import type { FurnishingStatus, GenderPolicy, PropertyType } from '@/lib/types';
import { formatINR } from '@/lib/property-utils';

/** Facet counts computed by the caller against the unfiltered base set
 *  (the catalogue in scope), so every chip can say how much it would
 *  keep — the pattern Booking and Airbnb both use. */
export interface FacetCounts {
  types: Partial<Record<PropertyType, number>>;
  genders: Partial<Record<GenderPolicy, number>>;
  furnishing: Partial<Record<FurnishingStatus, number>>;
  amenities: Record<string, number>;
  verified: number;
  nearTransit: number;
}

interface AdvancedFiltersProps {
  filters: ListingFilters;
  onChange: (filters: ListingFilters) => void;
  resultCount: number;
  counts?: FacetCounts;
  /** Prices of the base set, for the budget histogram. */
  prices?: number[];
  /** 'panel' = the original card (default); 'rail' = a single-column
   *  sticky rail for the browse split layout. */
  layout?: 'panel' | 'rail';
}

const PROPERTY_TYPES: PropertyType[] = ['PG', 'Hostel', 'Apartment', 'Room', 'House'];
const GENDERS: GenderPolicy[] = ['Boys', 'Girls', 'Co-ed'];
const FURNISHING: FurnishingStatus[] = ['Fully Furnished', 'Semi Furnished', 'Unfurnished'];
const OCCUPANCY_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: null, label: 'Any sharing' },
  { value: 1, label: 'Single' },
  { value: 2, label: '2 sharing' },
  { value: 3, label: '3 sharing' },
  { value: 4, label: '4 sharing' },
  { value: 6, label: '6 sharing' },
];

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
        active
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border bg-card text-foreground hover:border-primary/60 hover:text-primary',
      )}
    >
      {children}
    </button>
  );
}

function Count({ n }: { n?: number }) {
  if (n === undefined) return null;
  return <span className="figure ml-1 opacity-70">{n}</span>;
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
      {children}
    </h3>
  );
}

/** A 12-bucket price histogram over the base set; buckets inside the
 *  selected budget range are pine, the rest are hairline grey. */
function PriceHistogram({ prices, range }: { prices: number[]; range: [number, number] }) {
  const buckets = React.useMemo(() => {
    const min = 3000;
    const max = 30000;
    const n = 12;
    const width = (max - min) / n;
    const counts = new Array(n).fill(0);
    for (const p of prices) {
      const i = Math.min(n - 1, Math.max(0, Math.floor((p - min) / width)));
      counts[i] += 1;
    }
    return counts.map((count, i) => ({
      count,
      from: min + i * width,
      to: min + (i + 1) * width,
    }));
  }, [prices]);
  const peak = Math.max(1, ...buckets.map(b => b.count));
  return (
    <div className="mt-3 flex h-10 items-end gap-[3px]" aria-hidden="true">
      {buckets.map((b, i) => (
        <div
          key={i}
          className={cn(
            'flex-1 rounded-t-sm',
            b.to > range[0] && b.from < range[1] ? 'bg-primary' : 'bg-border',
          )}
          style={{ height: `${Math.max(8, (b.count / peak) * 100)}%` }}
          title={`${b.count} stays between ${formatINR(b.from)} and ${formatINR(b.to)}`}
        />
      ))}
    </div>
  );
}

export default function AdvancedFilters({
  filters,
  onChange,
  resultCount,
  counts,
  prices,
  layout = 'panel',
}: AdvancedFiltersProps) {
  const set = (patch: Partial<ListingFilters>) => onChange({ ...filters, ...patch });

  const toggleInList = <T,>(list: T[], item: T): T[] =>
    list.includes(item) ? list.filter(x => x !== item) : [...list, item];

  const isDefault = JSON.stringify({ ...filters, sort: 'recommended' }) ===
    JSON.stringify({ ...DEFAULT_FILTERS, sort: 'recommended' });

  /* Active-filter summary: every engaged filter as a removable chip. */
  const active: Array<{ label: string; clear: () => void }> = [
    ...filters.types.map(t => ({
      label: t,
      clear: () => set({ types: filters.types.filter(x => x !== t) }),
    })),
    ...(filters.gender
      ? [{ label: `For: ${filters.gender}`, clear: () => set({ gender: null }) }]
      : []),
    ...(filters.occupancy !== null
      ? [{
          label: OCCUPANCY_OPTIONS.find(o => o.value === filters.occupancy)?.label ?? '',
          clear: () => set({ occupancy: null }),
        }]
      : []),
    ...filters.furnishing.map(f => ({
      label: f,
      clear: () => set({ furnishing: filters.furnishing.filter(x => x !== f) }),
    })),
    ...filters.amenities.map(a => ({
      label: a,
      clear: () => set({ amenities: filters.amenities.filter(x => x !== a) }),
    })),
    ...(filters.verifiedOnly
      ? [{ label: 'Verified only', clear: () => set({ verifiedOnly: false }) }]
      : []),
    ...(filters.nearTransit
      ? [{ label: 'Near transit', clear: () => set({ nearTransit: false }) }]
      : []),
    ...(filters.maxDistanceKm !== null
      ? [{
          label: `Within ${filters.maxDistanceKm.toFixed(1)} km`,
          clear: () => set({ maxDistanceKm: null }),
        }]
      : []),
    ...(filters.budget[0] !== DEFAULT_FILTERS.budget[0] || filters.budget[1] !== DEFAULT_FILTERS.budget[1]
      ? [{
          label: `${formatINR(filters.budget[0])} – ${formatINR(filters.budget[1])}`,
          clear: () => set({ budget: DEFAULT_FILTERS.budget }),
        }]
      : []),
  ];

  const rail = layout === 'rail';

  return (
    <div className={cn(!rail && 'sheet p-5 sm:p-6')}>
      <div className={cn('flex flex-wrap items-center justify-between gap-3', rail && 'flex-col items-stretch')}>
        <p className="text-sm text-muted-foreground">
          <span className="figure font-semibold text-foreground">{resultCount}</span>{' '}
          {resultCount === 1 ? 'stay matches' : 'stays match'} your filters
        </p>
        <div className="flex items-center gap-3">
          <label htmlFor="sort-select" className="text-xs font-medium text-muted-foreground">
            Sort by
          </label>
          <Select value={filters.sort} onValueChange={v => set({ sort: v as SortKey })}>
            <SelectTrigger id="sort-select" className="h-9 w-[190px] bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="recommended">Recommended score</SelectItem>
              <SelectItem value="price-asc">Price: low to high</SelectItem>
              <SelectItem value="price-desc">Price: high to low</SelectItem>
              <SelectItem value="distance">Nearest to campus</SelectItem>
              <SelectItem value="rating">Top rated</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onChange(DEFAULT_FILTERS)}
            disabled={isDefault && filters.sort === 'recommended'}
            className="text-muted-foreground hover:text-primary"
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset
          </Button>
        </div>
      </div>

      {active.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5" aria-label="Active filters">
          {active.map((a, i) => (
            <button
              key={a.label + i}
              type="button"
              onClick={a.clear}
              className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs font-medium capitalize text-primary-foreground transition-opacity hover:opacity-85"
              aria-label={`Remove filter ${a.label}`}
            >
              {a.label} <X className="h-3 w-3" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => onChange(DEFAULT_FILTERS)}
            className="text-xs font-medium text-primary underline-offset-2 hover:underline"
          >
            Clear all
          </button>
        </div>
      )}

      <div className={cn('mt-6', rail ? 'space-y-7' : 'grid gap-x-8 gap-y-6 md:grid-cols-2')}>
        {/* Budget */}
        <div>
          <div className="flex items-baseline justify-between">
            <SectionLabel>Monthly budget</SectionLabel>
            <span className="figure text-sm font-medium">
              {formatINR(filters.budget[0])} – {formatINR(filters.budget[1])}
            </span>
          </div>
          {prices && prices.length > 0 && (
            <PriceHistogram prices={prices} range={filters.budget} />
          )}
          <Slider
            min={3000}
            max={30000}
            step={500}
            value={filters.budget}
            onValueChange={v => set({ budget: v as [number, number] })}
            className="mt-3.5"
            aria-label="Monthly budget range"
          />
        </div>

        {/* Distance */}
        <div>
          <div className="flex items-baseline justify-between">
            <SectionLabel>Distance from campus</SectionLabel>
            <span className="figure text-sm font-medium">
              {filters.maxDistanceKm === null ? 'Any distance' : `Within ${filters.maxDistanceKm.toFixed(1)} km`}
            </span>
          </div>
          <Slider
            min={0.5}
            max={7}
            step={0.5}
            value={[filters.maxDistanceKm ?? 7]}
            onValueChange={v => set({ maxDistanceKm: v[0] >= 7 ? null : v[0] })}
            className="mt-3.5"
            aria-label="Maximum distance from campus in kilometres"
          />
        </div>

        {/* Type */}
        <div>
          <SectionLabel>Property type</SectionLabel>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {PROPERTY_TYPES.map(t => (
              <Chip
                key={t}
                active={filters.types.includes(t)}
                onClick={() => set({ types: toggleInList(filters.types, t) })}
              >
                {t}<Count n={counts?.types[t]} />
              </Chip>
            ))}
          </div>
        </div>

        {/* Gender + sharing */}
        <div className={cn(!rail && 'grid grid-cols-2 gap-4', rail && 'space-y-5')}>
          <div>
            <SectionLabel>For</SectionLabel>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {GENDERS.map(g => (
                <Chip
                  key={g}
                  active={filters.gender === g}
                  onClick={() => set({ gender: filters.gender === g ? null : g })}
                >
                  {g}<Count n={counts?.genders[g]} />
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <SectionLabel>Sharing</SectionLabel>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {OCCUPANCY_OPTIONS.map(o => (
                <Chip
                  key={o.label}
                  active={filters.occupancy === o.value}
                  onClick={() => set({ occupancy: o.value })}
                >
                  {o.label}
                </Chip>
              ))}
            </div>
          </div>
        </div>

        {/* Furnishing + verified */}
        <div>
          <SectionLabel>Furnishing</SectionLabel>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {FURNISHING.map(f => (
              <Chip
                key={f}
                active={filters.furnishing.includes(f)}
                onClick={() => set({ furnishing: toggleInList(filters.furnishing, f) })}
              >
                {f}<Count n={counts?.furnishing[f]} />
              </Chip>
            ))}
          </div>
          <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-sm">
            <Switch
              checked={filters.verifiedOnly}
              onCheckedChange={v => set({ verifiedOnly: v })}
              aria-label="Show verified listings only"
            />
            <span className="flex items-center gap-1.5 font-medium">
              <BadgeCheck className="h-4 w-4 text-primary" /> Verified listings only
              {counts && <span className="figure text-xs text-muted-foreground">{counts.verified}</span>}
            </span>
          </label>
          <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-sm">
            <Switch
              checked={filters.nearTransit ?? false}
              onCheckedChange={v => set({ nearTransit: v })}
              aria-label="Show stays near transit only"
            />
            <span className="flex items-center gap-1.5 font-medium">
              <TrainFront className="h-4 w-4 text-primary" /> Near transit (≤ 1.5 km)
              {counts && <span className="figure text-xs text-muted-foreground">{counts.nearTransit}</span>}
            </span>
          </label>
        </div>

        {/* Amenities */}
        <div>
          <SectionLabel>Must-have amenities</SectionLabel>
          <div className={cn('mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2', rail ? 'sm:grid-cols-3 lg:grid-cols-2' : 'sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3')}>
            {ALL_AMENITIES.map(amenity => {
              const Icon = amenityIcons[amenity];
              const id = `filter-amenity-${amenity.replace(/\s/g, '-')}`;
              return (
                <label
                  key={amenity}
                  htmlFor={id}
                  className="flex cursor-pointer items-center gap-2 text-[13px] capitalize"
                >
                  <Checkbox
                    id={id}
                    checked={filters.amenities.includes(amenity)}
                    onCheckedChange={() => set({ amenities: toggleInList(filters.amenities, amenity) })}
                  />
                  {Icon && <Icon className="h-3.5 w-3.5 text-primary" />}
                  {amenity}
                  {counts && (
                    <span className="figure ml-auto text-[11px] text-muted-foreground">
                      {counts.amenities[amenity] ?? 0}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
