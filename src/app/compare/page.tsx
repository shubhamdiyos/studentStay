// src/app/compare/page.tsx
"use client";

import { Suspense, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { BadgeCheck, Scale, Star, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCatalogue } from '@/hooks/useCatalogue';
import type { Property } from '@/lib/types';
import { COMPARE_KEY, formatINR, readIdList, writeIdList } from '@/lib/property-utils';
import { amenityIcons } from '@/components/properties/amenityIcons';
import { cn } from '@/lib/utils';

function bestIds(properties: Property[], pick: (p: Property) => number, mode: 'min' | 'max'): Set<string> {
  if (properties.length < 2) return new Set();
  const values = properties.map(pick);
  const best = mode === 'min' ? Math.min(...values) : Math.max(...values);
  return new Set(properties.filter(p => pick(p) === best).map(p => p.id));
}

function CompareInner() {
  const searchParams = useSearchParams();
  const [ids, setIds] = useState<string[]>([]);
  const { properties: catalogue, loading } = useCatalogue();

  useEffect(() => {
    const fromParam = searchParams.get('ids');
    if (fromParam) {
      // Unknown ids are dropped by the catalogue lookup below once the
      // catalogue resolves (it is synchronous in demo mode).
      const parsed = fromParam.split(',').filter(Boolean).slice(0, 3);
      if (parsed.length > 0) {
        setIds(parsed);
        return;
      }
    }
    setIds(readIdList(COMPARE_KEY));
    const onStorage = (e: StorageEvent) => {
      if (e.key === COMPARE_KEY) setIds(readIdList(COMPARE_KEY));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [searchParams]);

  const properties = useMemo(
    () => ids.map(id => catalogue.find(p => p.id === id)).filter(Boolean) as Property[],
    [ids, catalogue],
  );

  const remove = (id: string) => {
    const next = ids.filter(i => i !== id);
    setIds(next);
    writeIdList(COMPARE_KEY, next);
  };

  const bestPrice = bestIds(properties, p => p.price, 'min');
  const bestDistance = bestIds(properties, p => p.distanceToCampusKm, 'min');
  const bestRating = bestIds(properties, p => p.rating, 'max');

  const rows: Array<{
    label: string;
    render: (p: Property) => React.ReactNode;
  }> = [
    {
      label: 'Rent',
      render: p => (
        <span className={cn('figure font-semibold', bestPrice.has(p.id) && 'text-primary')}>
          {formatINR(p.price)}
          <span className="font-normal text-muted-foreground">/mo</span>
          {bestPrice.has(p.id) && <BestTag />}
        </span>
      ),
    },
    {
      label: 'From campus',
      render: p => (
        <span className={cn('figure', bestDistance.has(p.id) && 'font-semibold text-primary')}>
          {p.distanceToCampusKm.toFixed(2)} km{bestDistance.has(p.id) && <BestTag />}
        </span>
      ),
    },
    {
      label: 'Resident rating',
      render: p => (
        <span className={cn('flex items-center gap-1.5', bestRating.has(p.id) && 'font-semibold text-primary')}>
          <Star className="h-4 w-4 fill-accent stroke-accent" />
          <span className="figure">{p.rating.toFixed(1)}</span>
          <span className="text-muted-foreground">({p.reviewsCount})</span>
          {bestRating.has(p.id) && <BestTag />}
        </span>
      ),
    },
    { label: 'Type', render: p => p.type },
    { label: 'For', render: p => p.gender },
    {
      label: 'Sharing',
      render: p => (p.occupancy === 1 ? 'Single occupancy' : `${p.occupancy} students`),
    },
    { label: 'Furnishing', render: p => p.furnishing },
    {
      label: 'Verified',
      render: p =>
        p.verified ? (
          <span className="flex items-center gap-1.5 font-medium text-primary">
            <BadgeCheck className="h-4 w-4" /> Visited &amp; verified
          </span>
        ) : (
          <span className="text-muted-foreground">Not yet visited</span>
        ),
    },
    {
      label: 'Amenities',
      render: p => (
        <span className="flex flex-wrap gap-1.5">
          {p.amenities.map(a => {
            const Icon = amenityIcons[a];
            return (
              <span key={a} className="chip capitalize">
                {Icon && <Icon className="h-3 w-3 text-primary" />}
                {a}
              </span>
            );
          })}
        </span>
      ),
    },
  ];

  return (
    <div className="container mx-auto px-4 py-10 md:py-14">
      <h1 className="section-title">Compare stays, side by side</h1>
      <p className="section-lede mt-2">
        The same facts the cards show, lined up so the differences do the
        talking. Best value in each row is marked.
      </p>

      {properties.length === 0 ? (
        <div className="mt-10 flex flex-col items-center rounded-lg border border-dashed border-border bg-card px-6 py-14 text-center">
          <Scale className="h-10 w-10 text-muted-foreground" />
          <p className="mt-3 font-medium">{loading ? 'Loading your comparison…' : 'Your compare tray is empty'}</p>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Tap the scales icon on any listing to add it here — up to three
            stays at a time.
          </p>
          <Button asChild className="mt-5">
            <Link href="/">Browse stays</Link>
          </Button>
        </div>
      ) : (
        <div className="mt-9 overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="w-36 p-4 text-left align-bottom text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  The facts
                </th>
                {properties.map(p => (
                  <th key={p.id} className="min-w-[210px] p-4 text-left align-top">
                    <div className="relative overflow-hidden rounded-md border border-border">
                      <Image
                        src={p.photos[0]}
                        alt={p.title}
                        width={420}
                        height={240}
                        className="aspect-[16/9] w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => remove(p.id)}
                        aria-label={`Remove ${p.title} from comparison`}
                        className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-card/90 shadow-sm transition-colors hover:bg-card"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <Link
                      href={`/property/${p.id}`}
                      className="mt-3 block font-display text-lg font-semibold leading-snug hover:text-primary"
                    >
                      {p.title}
                    </Link>
                    <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                      {p.location.address}
                    </span>
                  </th>
                ))}
                {properties.length < 3 && (
                  <th className="min-w-[210px] p-4 align-top">
                    <Link
                      href="/"
                      className="flex aspect-[16/9] items-center justify-center rounded-md border border-dashed border-border text-sm font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                    >
                      + Add another stay
                    </Link>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.label} className={i !== 0 ? 'border-t border-dashed border-border' : ''}>
                  <th className="p-4 text-left align-top text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                    {row.label}
                  </th>
                  {properties.map(p => (
                    <td key={p.id} className="p-4 align-top">
                      {row.render(p)}
                    </td>
                  ))}
                  {properties.length < 3 && <td />}
                </tr>
              ))}
              <tr className="border-t border-border">
                <th className="p-4" />
                {properties.map(p => (
                  <td key={p.id} className="p-4">
                    <Button asChild size="sm">
                      <Link href={`/property/${p.id}`}>View this stay</Link>
                    </Button>
                  </td>
                ))}
                {properties.length < 3 && <td />}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function BestTag() {
  return (
    <span className="ml-2 rounded-full bg-accent px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-accent-foreground">
      Best
    </span>
  );
}

export default function ComparePage() {
  return (
    <Suspense fallback={<div className="container mx-auto px-4 py-14 text-muted-foreground">Loading comparison…</div>}>
      <CompareInner />
    </Suspense>
  );
}
