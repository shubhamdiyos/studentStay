// src/components/home/AdvancedFilters.tsx
"use client";

import React from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { BadgeCheck, RotateCcw, TrainFront } from 'lucide-react';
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

interface AdvancedFiltersProps {
  filters: ListingFilters;
  onChange: (filters: ListingFilters) => void;
  resultCount: number;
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

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h4 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
      {children}
    </h4>
  );
}

export default function AdvancedFilters({ filters, onChange, resultCount }: AdvancedFiltersProps) {
  const set = (patch: Partial<ListingFilters>) => onChange({ ...filters, ...patch });

  const toggleInList = <T,>(list: T[], item: T): T[] =>
    list.includes(item) ? list.filter(x => x !== item) : [...list, item];

  const isDefault = JSON.stringify({ ...filters, sort: 'recommended' }) ===
    JSON.stringify({ ...DEFAULT_FILTERS, sort: 'recommended' });

  return (
    <div className="rounded-lg border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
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

      <div className="mt-6 grid gap-x-8 gap-y-6 md:grid-cols-2">
        {/* Budget */}
        <div>
          <div className="flex items-baseline justify-between">
            <SectionLabel>Monthly budget</SectionLabel>
            <span className="figure text-sm font-medium">
              {formatINR(filters.budget[0])} – {formatINR(filters.budget[1])}
            </span>
          </div>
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
                {t}
              </Chip>
            ))}
          </div>
        </div>

        {/* Gender + sharing */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <SectionLabel>For</SectionLabel>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {GENDERS.map(g => (
                <Chip
                  key={g}
                  active={filters.gender === g}
                  onClick={() => set({ gender: filters.gender === g ? null : g })}
                >
                  {g}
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
                {f}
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
            </span>
          </label>
        </div>

        {/* Amenities */}
        <div>
          <SectionLabel>Must-have amenities</SectionLabel>
          <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3">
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
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
