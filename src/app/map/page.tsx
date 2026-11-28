"use client"; // This page uses client-side components for map

import Link from 'next/link';
import InteractiveMap from '@/components/map/InteractiveMap';
import { useCatalogue } from '@/hooks/useCatalogue';
import { BadgeCheck, Info, MapPin, Star } from 'lucide-react';
import { formatINR } from '@/lib/property-utils';

export default function MapPage() {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  const shardaUniversityLocation = { lat: 28.4733, lng: 77.4822 }; // Sharda University main gate

  /* The map reuses the same cached catalogue payload as the board —
   * no extra reads (docs/ARCHITECTURE_V2.md §6.3). */
  const { properties, loading } = useCatalogue();

  const mapProperties = properties.map(p => ({
    id: p.id,
    title: p.title,
    location: p.location,
    propertyTitle: p.title,
  }));

  const byDistance = [...properties].sort(
    (a, b) => a.distanceToCampusKm - b.distanceToCampusKm,
  );

  return (
    <div className="container mx-auto px-4 py-10 md:py-14">
      <h1 className="section-title">Every stay, in relation to campus</h1>
      <p className="section-lede mt-2">
        Distances are measured from the Sharda University main gate — the
        same figures the ranking engine uses, never rounded up for effect.
      </p>

      <div className="mt-9">
        {apiKey ? (
          <InteractiveMap
            properties={mapProperties}
            defaultCenter={shardaUniversityLocation}
            defaultZoom={14}
          />
        ) : (
          <div className="flex items-start gap-3 rounded-lg border border-border bg-card px-5 py-4 text-sm">
            <Info className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" />
            <p className="leading-relaxed text-muted-foreground">
              <span className="font-semibold text-foreground">The interactive map needs a Google Maps key.</span>{' '}
              Set <code className="figure rounded bg-muted px-1.5 py-0.5 text-xs">NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code>{' '}
              in <code className="figure rounded bg-muted px-1.5 py-0.5 text-xs">.env.local</code> to enable it.
              Until then, here is every stay ordered by its real distance from campus.
            </p>
          </div>
        )}
      </div>

      {/* Distance ledger — useful with or without the interactive map. */}
      <section className="mt-10" aria-label="Stays by distance from campus">
        <h2 className="font-display text-2xl font-semibold">The distance ledger</h2>
        {loading && <p className="mt-5 text-muted-foreground">Loading the board…</p>}
        <ol className="mt-5 overflow-hidden rounded-lg border border-border bg-card">
          {byDistance.map((p, i) => (
            <li key={p.id} className={i !== 0 ? 'border-t border-dashed border-border' : ''}>
              <Link
                href={`/property/${p.id}`}
                className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 px-5 py-3.5 transition-colors hover:bg-secondary/50 sm:grid-cols-[1fr_auto_auto_auto] sm:px-6"
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-medium">
                    <span className="truncate">{p.title}</span>
                    {p.verified && <BadgeCheck className="h-4 w-4 flex-shrink-0 text-primary" />}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="h-3 w-3" /> {p.location.address}
                  </span>
                </span>
                <span className="figure text-sm font-semibold">{p.distanceToCampusKm.toFixed(2)} km</span>
                <span className="figure hidden text-sm text-muted-foreground sm:block">{formatINR(p.price)}/mo</span>
                <span className="hidden items-center gap-1 text-sm sm:flex">
                  <Star className="h-3.5 w-3.5 fill-accent stroke-accent" />
                  <span className="figure">{p.rating.toFixed(1)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
