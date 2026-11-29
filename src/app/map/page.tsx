"use client"; // This page uses client-side components for map

import Link from 'next/link';
import InteractiveMap from '@/components/map/InteractiveMap';
import PropertyCard from '@/components/properties/PropertyCard';
import { useCatalogue } from '@/hooks/useCatalogue';
import { BadgeCheck, Info, MapPin, Star } from 'lucide-react';
import { formatHubMoney, toCardData } from '@/lib/property-utils';
import { DEFAULT_HUB_SLUG, getHub } from '@/lib/hubs';

export default function MapPage() {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  const hub = getHub(DEFAULT_HUB_SLUG);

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
      <h1 className="page-title">Every stay, in relation to campus</h1>
      <p className="section-lede mt-2">
        Distances are measured from the {hub.name} main gate — the
        same figures the ranking engine uses, never rounded up for effect.
      </p>

      {/* Map-split: the results on the left, the map panel sticky on
          the right — the pattern the benchmark products use. */}
      <h2 className="sr-only">All stays, nearest first</h2>
      <div className="mt-9 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
        <div>
          {loading ? (
            <p className="text-muted-foreground">Loading the board…</p>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {byDistance.map(p => (
                <PropertyCard key={p.id} {...toCardData(p)} />
              ))}
            </div>
          )}
        </div>

        <div className="mt-8 lg:sticky lg:top-24 lg:mt-0">
          {apiKey ? (
            <InteractiveMap
              properties={mapProperties}
              defaultCenter={hub.centre}
              defaultZoom={14}
            />
          ) : (
            <div className="sheet flex items-start gap-3 px-5 py-4 text-sm">
              <Info className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" />
              <p className="leading-relaxed text-muted-foreground">
                <span className="font-semibold text-foreground">The interactive map needs a Google Maps key.</span>{' '}
                Set <code className="figure rounded bg-muted px-1.5 py-0.5 text-xs">NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code>{' '}
                in <code className="figure rounded bg-muted px-1.5 py-0.5 text-xs">.env.local</code> to enable it.
                Until then, here is every stay ordered by its real distance from campus.
              </p>
            </div>
          )}

          {/* Distance ledger — useful with or without the map. */}
          <section className="sheet mt-5 overflow-hidden" aria-label="Stays by distance from campus">
            <h2 className="border-b border-border px-5 py-4 font-display text-lg font-semibold">
              The distance ledger
            </h2>
            <ol className="max-h-[420px] overflow-y-auto">
              {byDistance.map((p, i) => (
                <li key={p.id} className={i !== 0 ? 'border-t border-dashed border-border' : ''}>
                  <Link
                    href={`/property/${p.id}`}
                    className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 px-5 py-3 transition-colors hover:bg-secondary/50"
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <span className="truncate">{p.title}</span>
                        {p.verified && <BadgeCheck className="h-4 w-4 flex-shrink-0 text-primary" />}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="h-3 w-3" /> {p.location.address}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="figure block text-sm font-semibold">{p.distanceToCampusKm.toFixed(2)} km</span>
                      <span className="figure block text-xs text-muted-foreground">
                        {formatHubMoney(p.price, p.hubId)}/mo · <Star className="inline h-3 w-3 fill-accent stroke-accent" /> {p.rating.toFixed(1)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
