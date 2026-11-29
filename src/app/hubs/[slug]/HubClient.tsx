"use client";

import { useMemo, useState } from 'react';
import Link from 'next/link';
import PropertyList from '@/components/properties/PropertyList';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCatalogue } from '@/hooks/useCatalogue';
import { getHub, hubRegionLabel } from '@/lib/hubs';
import { stationsForHub } from '@/lib/transit';
import { formatHubMoney, toCardData } from '@/lib/property-utils';
import { BellRing, MapPin, TrainFront } from 'lucide-react';

export default function HubClient({ slug }: { slug: string }) {
  const hub = getHub(slug);
  const { properties, loading } = useCatalogue();
  const [email, setEmail] = useState('');
  const [joined, setJoined] = useState(false);

  const listings = useMemo(
    () => properties.filter(p => (p.hubId ?? 'sharda-greater-noida') === hub.slug),
    [properties, hub.slug],
  );
  const stations = stationsForHub(hub.slug);
  const minPrice = listings.length ? Math.min(...listings.map(p => p.price)) : null;

  const joinWaitlist = () => {
    if (!email.includes('@')) return;
    try {
      const key = `studentstay.waitlist.${hub.slug}`;
      const list = JSON.parse(localStorage.getItem(key) ?? '[]') as string[];
      localStorage.setItem(key, JSON.stringify([...new Set([...list, email])]));
    } catch { /* ignore */ }
    setJoined(true);
  };

  return (
    <div>
      {/* Hub header — a pine band, like the home hero: the hub is a
          place chapter of the same noticeboard. */}
      <section className="bg-primary text-primary-foreground">
        <div className="container mx-auto px-4 py-12 md:py-16">
          <h1 className="display-hero max-w-3xl text-primary-foreground">
            Student stays near {hub.name}
          </h1>
          <p className="lede-on-pine mt-4">
            {listings.length > 0
              ? `${listings.length} ${listings.length === 1 ? 'stay' : 'stays'} listed around ${hub.name}${minPrice !== null ? `, from ${formatHubMoney(minPrice, hub.slug)}/month` : ''}. Distances are measured from the hub centre; prices are shown in ${hub.currency}.`
              : `Listings near ${hub.name} are opening soon. Join the waitlist and we will tell you the moment the first verified stays go live — we never invent listings to fill a page.`}
          </p>
          <p className="mt-4 text-xs font-medium text-primary-foreground/80">
            {hubRegionLabel(hub)} · {hub.timezone}
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            {hub.nearbyAreas.slice(0, 8).map(area => (
              <span key={area} className="chip-on-pine px-3 py-1.5">
                <MapPin className="mr-1 h-3.5 w-3.5 text-accent" /> {area}
              </span>
            ))}
          </div>
          {stations.length > 0 && (
            <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-primary-foreground/80">
              <span className="flex items-center gap-1.5 font-medium text-primary-foreground">
                <TrainFront className="h-4 w-4 text-accent" /> {hub.transitLabel ? hub.transitLabel[0].toUpperCase() + hub.transitLabel.slice(1) : 'Transit'} stations:
              </span>
              {stations.slice(0, 5).map(s => (
                <span key={s.name + s.line}>{s.name} ({s.line})</span>
              ))}
            </p>
          )}
        </div>
      </section>

      <div className="container mx-auto px-4 py-10 md:py-14">
      <h2 className="sr-only">
        {listings.length > 0 ? `All stays near ${hub.name}` : `Join the ${hub.name} waitlist`}
      </h2>
      <div>
        {loading ? (
          <p className="text-muted-foreground">Loading stays…</p>
        ) : listings.length > 0 ? (
          <PropertyList properties={listings.map(p => toCardData(p))} />
        ) : (
          <div className="rounded-lg border border-dashed border-border bg-card px-6 py-12 text-center">
            <BellRing className="mx-auto h-10 w-10 text-primary/50" />
            <p className="mt-3 font-display text-2xl font-semibold">Listings opening soon</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Hosts near {hub.name} are being onboarded and every listing passes review before
              it appears here. Leave an email and we will write when the first stays open.
            </p>
            {joined ? (
              <p className="mt-5 font-medium text-primary">You are on the waitlist for {hub.name}.</p>
            ) : (
              <div className="mx-auto mt-5 flex max-w-md gap-2">
                <Input type="email" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com" className="bg-background" aria-label="Email for the waitlist" />
                <Button onClick={joinWaitlist} disabled={!email.includes('@')}>Join waitlist</Button>
              </div>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Waitlist sign-ups are stored on this device in the current build.
            </p>
            <Button asChild variant="outline" className="mt-6">
              <Link href="/">Browse stays in live hubs</Link>
            </Button>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
