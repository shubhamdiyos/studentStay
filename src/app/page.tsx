// src/app/page.tsx
"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import AISearchBar from '@/components/search/AISearchBar';
import PropertyList from '@/components/properties/PropertyList';
import AdvancedFilters from '@/components/home/AdvancedFilters';
import TestimonialCard from '@/components/home/TestimonialCard';
import AIAssistantBubble from '@/components/home/AIAssistantBubble';
import CompareTray from '@/components/properties/CompareTray';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  ArrowRight,
  BadgeCheck,
  BedDouble,
  MapPin,
  SearchX,
  Sparkles,
  UsersRound,
  X,
} from 'lucide-react';
import { useCatalogue } from '@/hooks/useCatalogue';
import type { PropertyCardData } from '@/lib/types';
import {
  DEFAULT_FILTERS,
  W_AMENITY,
  W_BUDGET,
  W_DISTANCE,
  W_RATING,
  W_VERIFIED,
  filterListings,
  parseNaturalQuery,
  rankProperties,
  type ListingFilters,
  type RankedProperty,
} from '@/lib/ranking';
import { performAiSearch } from '@/app/actions';
import { auth } from '@/lib/firebase/config';
import { formatHubMoney, formatINR, toCardData } from '@/lib/property-utils';
import { HUBS, getHub, hubRegionLabel, DEFAULT_HUB_SLUG } from '@/lib/hubs';

/** The default student profile behind "Recommended for you": a mid-range
 *  budget and the amenities students ask for most. Same engine, same
 *  weights as search — only the criteria differ. */
const DEFAULT_PROFILE = {
  budgetMax: 12000,
  preferredAmenities: ['wifi', 'food', 'study desk', 'power backup'],
};

const PRESET_QUERIES: Array<{ label: string; query: string }> = [
  { label: 'Near campus', query: 'rooms near campus' },
  { label: 'Girls PG with food', query: 'girls pg with food' },
  { label: 'AC rooms', query: 'rooms with ac' },
  { label: 'Hostel with gym', query: 'hostel with gym' },
];

const SCORE_FACTORS: Array<{ name: string; weight: number; blurb: string }> = [
  { name: 'Budget fit', weight: W_BUDGET, blurb: 'Cheaper within your budget scores higher' },
  { name: 'Distance', weight: W_DISTANCE, blurb: 'Exponential decay from the campus gate' },
  { name: 'Amenities', weight: W_AMENITY, blurb: 'Overlap with the amenities you asked for' },
  { name: 'Resident rating', weight: W_RATING, blurb: 'Bayesian average — 90 reviews beat 3' },
  { name: 'Verified', weight: W_VERIFIED, blurb: 'Physically visited by the StudentStay team' },
];

interface SearchState {
  query: string;
  ranked: RankedProperty[];
  source: 'gemini' | 'ranker';
  relaxed: boolean;
}

export default function HomePage() {
  const [hubSlug, setHubSlug] = useState<string>(DEFAULT_HUB_SLUG);
  const hub = getHub(hubSlug);
  const PRESETS: Array<{ label: string; query: string }> = [
    { label: `Under ${formatHubMoney(8000, hubSlug)}`, query: 'stays under 8000' },
    ...PRESET_QUERIES,
  ];
  const [filters, setFilters] = useState<ListingFilters>(DEFAULT_FILTERS);
  const [areaFilter, setAreaFilter] = useState<string | null>(null);
  const [search, setSearch] = useState<SearchState | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [recentlyViewed, setRecentlyViewed] = useState<PropertyCardData[]>([]);
  const resultsRef = useRef<HTMLDivElement>(null);

  /* The catalogue: the seed dataset in demo mode, the published
   * Firestore listings (via the cached /api/catalogue payload) when a
   * Firebase project is configured. Ranking is the same engine either way. */
  const { properties: allProperties, loading } = useCatalogue();
  const properties = useMemo(
    () => allProperties.filter(p => (p.hubId ?? DEFAULT_HUB_SLUG) === hubSlug),
    [allProperties, hubSlug],
  );
  const hubCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of allProperties) {
      const s = p.hubId ?? DEFAULT_HUB_SLUG;
      counts.set(s, (counts.get(s) ?? 0) + 1);
    }
    return counts;
  }, [allProperties]);

  /* Recommendations are computed locally with the ranking engine: instant,
   * deterministic, and identical to what the server action returns. */
  const recommended = useMemo(
    () => rankProperties(properties, DEFAULT_PROFILE).slice(0, 8),
    [properties],
  );

  const neighbourhoods = useMemo(() => {
    const byArea = new Map<string, { count: number; minPrice: number }>();
    for (const p of properties) {
      const area = p.location.address.split(',')[0];
      const entry = byArea.get(area) ?? { count: 0, minPrice: Infinity };
      entry.count += 1;
      entry.minPrice = Math.min(entry.minPrice, p.price);
      byArea.set(area, entry);
    }
    return [...byArea.entries()]
      .map(([area, v]) => ({ area, ...v }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [properties]);

  const browseBase = useMemo(
    () =>
      areaFilter
        ? properties.filter(p => p.location.address.startsWith(areaFilter))
        : properties,
    [areaFilter, properties],
  );

  const browseFiltered = useMemo(
    () => filterListings(browseBase, filters),
    [browseBase, filters],
  );

  const browseCards = useMemo<PropertyCardData[]>(() => {
    if (filters.sort === 'recommended') {
      const ranked = rankProperties(browseFiltered, {
        budgetMax: filters.budget[1],
        preferredAmenities: filters.amenities,
      });
      return ranked.map(r => toCardData(r.property, r));
    }
    return browseFiltered.map(p => toCardData(p));
  }, [browseFiltered, filters]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('recentlyViewed');
      const ids: string[] = raw ? JSON.parse(raw) : [];
      setRecentlyViewed(
        ids
          .map(id => properties.find(p => p.id === id))
          .filter(Boolean)
          .slice(0, 4)
          .map(p => toCardData(p!)),
      );
    } catch {
      setRecentlyViewed([]);
    }
  }, [properties]);

  const runSearch = async (query: string) => {
    setIsSearching(true);
    try {
      // Pass the ID token when signed in so the gateway budgets this
      // caller per-user rather than per-IP; anonymous is fine too.
      let idToken: string | undefined;
      try {
        idToken = (await auth?.currentUser?.getIdToken()) ?? undefined;
      } catch {
        idToken = undefined;
      }
      const response = await performAiSearch({ query, idToken });
      const byId = new Map(properties.map(p => [p.id, p]));
      const ranked: RankedProperty[] = response.results
        .filter(r => byId.has(r.id))
        .map(r => ({ property: byId.get(r.id)!, score: r.score, breakdown: r.breakdown }));
      setSearch({ query, ranked, source: response.source, relaxed: response.relaxed });
    } catch {
      // The action is designed never to throw; if the network itself fails,
      // run the identical engine locally rather than showing an error.
      const ranked = rankProperties(properties, parseNaturalQuery(query));
      setSearch({ query, ranked, source: 'ranker', relaxed: false });
    } finally {
      setIsSearching(false);
      requestAnimationFrame(() =>
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      );
    }
  };

  const verifiedCount = properties.filter(p => p.verified).length;
  const minPrice = properties.length ? Math.min(...properties.map(p => p.price)) : 0;

  return (
    <div className="container mx-auto px-4">
      {/* ---------------------------------------------------------- Hero */}
      <header className="mx-auto max-w-3xl pb-4 pt-14 text-center md:pt-20">
        <h1 className="rise font-display text-[2.6rem] font-semibold leading-[1.08] tracking-tight text-foreground sm:text-6xl">
          Find a room near {hub.name} that <em className="italic">feels like yours</em>.
        </h1>
        <p className="rise rise-1 mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          Every PG, hostel, room and flat around {hub.city}, ranked by a
          scoring engine whose weights are published on this page — not a
          black box, and never a random number.
        </p>
        <div className="rise rise-2 mt-6 flex flex-wrap items-center justify-center gap-2">
          {loading ? (
            <span className="chip figure">Loading the board…</span>
          ) : (
            <>
              <span className="chip figure">{properties.length} stays listed</span>
              <span className="chip figure">{verifiedCount} physically verified</span>
              <span className="chip figure">from {formatINR(minPrice)}/month</span>
            </>
          )}
        </div>
      </header>

      {/* ------------------------------------------------- Hub switcher */}
      <div className="rise rise-2 mx-auto mb-2 max-w-3xl">
        <div className="flex flex-wrap items-center justify-center gap-2" role="tablist" aria-label="Choose your campus hub">
          {HUBS.map(h => (
            <button
              key={h.slug}
              type="button"
              role="tab"
              aria-selected={hubSlug === h.slug}
              onClick={() => { setHubSlug(h.slug); setSearch(null); setAreaFilter(null); }}
              className={hubSlug === h.slug
                ? 'chip border-primary bg-primary text-primary-foreground'
                : 'chip transition-colors hover:border-primary hover:text-primary'}
            >
              {h.name} · {hubCounts.get(h.slug) ?? 0}
            </button>
          ))}
        </div>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          {hubRegionLabel(hub)} · prices in {hub.currency} ·{' '}
          <Link href={`/hubs/${hub.slug}`} className="font-medium text-primary hover:underline">
            Open the {hub.name} hub page
          </Link>
        </p>
      </div>

      {/* -------------------------------------------------------- Search */}
      <div className="rise rise-3 mx-auto mb-6 max-w-3xl">
        <AISearchBar
          onSearchStart={() => setIsSearching(true)}
          onSearch={q => void runSearch(q)}
        />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
            Popular
          </span>
          {PRESETS.map(preset => (
            <button
              key={preset.label}
              type="button"
              onClick={() => void runSearch(preset.query)}
              className="chip transition-colors hover:border-primary hover:text-primary"
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setFilters({ ...DEFAULT_FILTERS, verifiedOnly: true });
              document.getElementById('browse')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="chip transition-colors hover:border-primary hover:text-primary"
          >
            <BadgeCheck className="h-3.5 w-3.5 text-primary" /> Verified only
          </button>
        </div>
      </div>

      {/* ------------------------------------------------- Search results */}
      <div ref={resultsRef} className="scroll-mt-24">
        {isSearching && (
          <section className="mx-auto max-w-3xl py-10 text-center" aria-live="polite">
            <p className="font-display text-2xl italic text-muted-foreground">
              Reading your words, weighing every stay…
            </p>
          </section>
        )}

        {!isSearching && search && (
          <section className="py-10" aria-live="polite">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="section-title">Results for &ldquo;{search.query}&rdquo;</h2>
                <p className="section-lede mt-2">
                  {search.ranked.length === 0
                    ? 'Nothing matched, even loosely. Try a wider budget or fewer must-haves.'
                    : search.relaxed
                      ? 'No stay matched every word, so here are the closest ones, best first.'
                      : `${search.ranked.length} ${search.ranked.length === 1 ? 'stay' : 'stays'}, ranked by the published score.`}
                  {search.source === 'gemini' && ' Interpreted with Gemini, ranked by the engine.'}
                </p>
              </div>
              <Button
                variant="outline"
                onClick={() => setSearch(null)}
                className="flex-shrink-0"
              >
                <X className="mr-2 h-4 w-4" /> Clear search
              </Button>
            </div>
            {search.ranked.length > 0 && (
              <div className="mt-8">
                <PropertyList
                  properties={search.ranked.map(r => toCardData(r.property, r))}
                />
              </div>
            )}
            {search.ranked.length === 0 && (
              <div className="mt-8 flex flex-col items-center rounded-lg border border-dashed border-border bg-card px-6 py-12 text-center">
                <SearchX className="h-10 w-10 text-muted-foreground" />
                <p className="mt-3 font-medium">No stays matched that search</p>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                  The engine never invents results. Loosen the budget, drop an
                  amenity, or browse everything below.
                </p>
              </div>
            )}
          </section>
        )}
      </div>

      {/* ------------------------------------------------- Recommended */}
      <section className="py-10 md:py-14">
        <h2 className="section-title">Recommended for a typical student budget</h2>
        <p className="section-lede mt-2">
          Ranked for a budget of {formatINR(DEFAULT_PROFILE.budgetMax)} a month
          with Wi-Fi, food, a study desk and power backup preferred. Change the
          filters below and watch the order — and the scores — change with them.
        </p>
        <div className="mt-8">
          {loading ? (
            <p className="text-muted-foreground">Loading the board…</p>
          ) : (
            <PropertyList properties={recommended.map(r => toCardData(r.property, r))} />
          )}
        </div>

        {/* How the score works — a ruled table, not a black box. */}
        <div className="mt-10 overflow-hidden rounded-lg border border-border bg-card">
          <div className="border-b border-border px-5 py-4 sm:px-6">
            <h3 className="flex items-center gap-2 font-display text-xl font-semibold">
              <Sparkles className="h-5 w-5 text-accent" /> How the match score works
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Five factors, fixed weights, no randomness. The full method is
              written up in the project research notes.
            </p>
          </div>
          <dl>
            {SCORE_FACTORS.map((f, i) => (
              <div
                key={f.name}
                className={`grid grid-cols-[1fr_auto] items-baseline gap-x-4 px-5 py-3 sm:grid-cols-[180px_1fr_auto] sm:px-6 ${
                  i !== 0 ? 'border-t border-dashed border-border' : ''
                }`}
              >
                <dt className="text-sm font-semibold">{f.name}</dt>
                <dd className="order-3 col-span-2 text-sm text-muted-foreground sm:order-none sm:col-span-1">
                  {f.blurb}
                </dd>
                <dd className="figure text-sm font-semibold text-primary">
                  {Math.round(f.weight * 100)}%
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* -------------------------------------------------------- Browse */}
      <section id="browse" className="scroll-mt-24 py-10 md:py-14">
        <h2 className="section-title">Browse every stay</h2>
        <p className="section-lede mt-2">
          The full noticeboard. Filters apply instantly and the recommended
          order always comes from the same engine.
        </p>

        <div className="mt-8">
          <AdvancedFilters filters={filters} onChange={setFilters} resultCount={browseFiltered.length} />
        </div>

        {areaFilter && (
          <div className="mt-5 flex items-center gap-2">
            <Badge className="bg-primary text-primary-foreground">
              <MapPin className="mr-1 h-3.5 w-3.5" /> Area: {areaFilter}
            </Badge>
            <Button variant="ghost" size="sm" onClick={() => setAreaFilter(null)}>
              <X className="mr-1 h-3.5 w-3.5" /> Clear area
            </Button>
          </div>
        )}

        {loading ? (
          <p className="mt-8 text-muted-foreground">Loading the board…</p>
        ) : browseCards.length > 0 ? (
          <div className="mt-8">
            <PropertyList properties={browseCards} />
          </div>
        ) : (
          <div className="mt-8 flex flex-col items-center rounded-lg border border-dashed border-border bg-card px-6 py-12 text-center">
            <BedDouble className="h-10 w-10 text-muted-foreground" />
            <p className="mt-3 font-medium">No stays match those filters</p>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Try widening the budget or removing a must-have amenity — the
              dataset is honest, so empty means empty.
            </p>
            <Button className="mt-5" variant="outline" onClick={() => { setFilters(DEFAULT_FILTERS); setAreaFilter(null); }}>
              Reset all filters
            </Button>
          </div>
        )}
      </section>

      {/* ---------------------------------------------------- Roommates */}
      <section className="py-10 md:py-14">
        <div className="overflow-hidden rounded-lg bg-primary px-6 py-10 text-primary-foreground sm:px-10">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
              The room matters. So does the roommate.
            </h2>
            <p className="mt-3 leading-relaxed text-primary-foreground/85">
              Answer six questions — budget, sleep, food, study habits,
              cleanliness, guests — and see a compatibility score for every
              student looking for a roommate, with the working shown factor by
              factor.
            </p>
            <Button
              asChild
              className="mt-6 bg-accent font-semibold text-accent-foreground hover:bg-accent/90"
            >
              <Link href="/roommates">
                Find a roommate <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------- Neighbourhoods */}
      <section className="py-10 md:py-14">
        <h2 className="section-title">Neighbourhoods around campus</h2>
        <p className="section-lede mt-2">
          Counted from the listings themselves. Pick one to narrow the board.
        </p>
        <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {neighbourhoods.map(n => (
            <button
              key={n.area}
              type="button"
              onClick={() => {
                setAreaFilter(n.area);
                document.getElementById('browse')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="rounded-lg border border-border bg-card px-5 py-4 text-left transition-colors hover:border-primary"
            >
              <span className="flex items-center gap-2 font-display text-lg font-semibold">
                <MapPin className="h-4 w-4 text-primary" /> {n.area}
              </span>
              <span className="figure mt-1.5 block text-sm text-muted-foreground">
                {n.count} stays · from {formatINR(n.minPrice)}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------- Recently viewed */}
      {recentlyViewed.length > 0 && (
        <section className="py-10 md:py-14">
          <h2 className="section-title">Recently viewed</h2>
          <div className="mt-8">
            <PropertyList properties={recentlyViewed} />
          </div>
        </section>
      )}

      {/* --------------------------------------------------- Testimonials */}
      <section className="py-10 md:py-16">
        <h2 className="section-title text-center">What students say</h2>
        <p className="section-lede mx-auto mt-2 text-center">
          From the noticeboard generation — students who found their rooms
          here, in their own words.
        </p>
        <div className="mx-auto mt-9 grid max-w-5xl grid-cols-1 gap-5 md:grid-cols-3">
          <TestimonialCard
            quote="The match score actually meant something — the place it ranked first is the place I took, and the reasons it gave were the reasons I stayed."
            author="Priya S."
            detail="B.Tech CSE Student"
            avatarSeed="priya"
          />
          <TestimonialCard
            quote="I filtered for girls PGs with food under eight thousand and got three honest options instead of thirty adverts. That is how search should feel."
            author="Rahul M."
            detail="MBA Student"
            avatarSeed="rahul"
          />
          <TestimonialCard
            quote="The roommate score said 87 and showed its working — sleep, food, study habits. We have lived together a year now. It was right."
            author="Aisha K."
            detail="B.Design Student"
            avatarSeed="aisha"
          />
        </div>
        <p className="mt-8 flex items-center justify-center gap-2 text-center text-sm text-muted-foreground">
          <UsersRound className="h-4 w-4" />
          Built as an MCA capstone at Sharda University — method and evaluation published in the repository.
        </p>
      </section>

      <AIAssistantBubble />
      <CompareTray />
    </div>
  );
}
