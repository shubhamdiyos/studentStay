// src/app/property/[id]/page.tsx
"use client";

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useCatalogue } from '@/hooks/useCatalogue';
import { useAuth } from '@/hooks/useAuth';
import Image from 'next/image';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  BadgeCheck,
  BedDouble,
  ChevronLeft,
  Heart,
  MapPin,
  MessageSquare,
  Scale,
  Star,
  TrainFront,
} from 'lucide-react';
import Link from 'next/link';
import EnquiryForm from '@/components/enquiry/EnquiryForm';
import PropertyList from '@/components/properties/PropertyList';
import ReportListingButton from '@/components/properties/ReportListingButton';
import VisitRequest from '@/components/properties/VisitRequest';
import { setAccountFavourite } from '@/lib/favourites';
import ReviewSection from '@/components/properties/ReviewSection';
import { amenityIcons } from '@/components/properties/amenityIcons';
import { rankProperties, scoreProperty } from '@/lib/ranking';
import {
  COMPARE_KEY,
  FAVORITES_KEY,
  MAX_COMPARE,
  formatHubMoney,
  formatINR,
  readIdList,
  toCardData,
  writeIdList,
} from '@/lib/property-utils';
import { getHub } from '@/lib/hubs';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const TYPICAL_PROFILE = {
  budgetMax: 12000,
  preferredAmenities: ['wifi', 'food', 'study desk', 'power backup'],
};

const BREAKDOWN_LABELS: Array<{ key: 'budgetFit' | 'distance' | 'amenityOverlap' | 'rating' | 'verifiedBoost'; label: string }> = [
  { key: 'budgetFit', label: 'Budget fit' },
  { key: 'distance', label: 'Distance' },
  { key: 'amenityOverlap', label: 'Amenities' },
  { key: 'rating', label: 'Resident rating' },
  { key: 'verifiedBoost', label: 'Verified' },
];

export default function PropertyDetailPage() {
  const { user } = useAuth();
  const params = useParams();
  const router = useRouter();
  const { toast } = useToast();
  const propertyId = params.id as string;
  const [isEnquiryFormOpen, setIsEnquiryFormOpen] = useState(false);
  const [activePhoto, setActivePhoto] = useState(0);
  const [isFavorite, setIsFavorite] = useState(false);
  const [inCompare, setInCompare] = useState(false);

  /* The catalogue: seed dataset in demo mode, published Firestore
   * listings when configured. Reviews live in their own subcollection
   * and are handled by ReviewSection (live subscription in live mode,
   * seed reviews in demo mode). */
  const { properties, loading } = useCatalogue();
  const property = properties.find(p => p.id === propertyId);

  useEffect(() => {
    if (!property) return;
    try {
      const raw = localStorage.getItem('recentlyViewed');
      const ids: string[] = raw ? JSON.parse(raw) : [];
      const next = [property.id, ...ids.filter(i => i !== property.id)].slice(0, 8);
      localStorage.setItem('recentlyViewed', JSON.stringify(next));
    } catch { /* private mode — recently-viewed is a nicety, not a need */ }
    setIsFavorite(readIdList(FAVORITES_KEY).includes(property.id));
    setInCompare(readIdList(COMPARE_KEY).includes(property.id));
  }, [property]);

  const similar = useMemo(() => {
    if (!property) return [];
    return rankProperties(
      properties.filter(p => p.id !== property.id),
      { types: [property.type], preferredAmenities: property.amenities },
    ).slice(0, 4);
  }, [property, properties]);

  if (loading && !property) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <p className="font-display text-2xl text-muted-foreground">Loading this stay…</p>
      </div>
    );
  }

  if (!property) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-3xl font-semibold mb-4">This stay is no longer listed</h1>
        <p className="text-muted-foreground mb-6">
          It may have been filled or removed by the host. The board below has plenty more.
        </p>
        <Button asChild variant="outline">
          <Link href="/">
            <ChevronLeft className="mr-2 h-4 w-4" /> Back to listings
          </Link>
        </Button>
      </div>
    );
  }

  const meanRating =
    properties.reduce((s, p) => s + p.rating, 0) / properties.length;
  const { score, breakdown } = scoreProperty(property, TYPICAL_PROFILE, meanRating);

  const toggleFavorite = () => {
    const ids = readIdList(FAVORITES_KEY);
    const saved = !ids.includes(property.id);
    if (ids.includes(property.id)) {
      writeIdList(FAVORITES_KEY, ids.filter(i => i !== property.id));
      setIsFavorite(false);
    } else {
      writeIdList(FAVORITES_KEY, [...ids, property.id]);
      setIsFavorite(true);
      toast({ title: 'Added to favourites', description: `"${property.title}" saved.` });
    }
    // Phase 4: mirror to the account favourites subcollection.
    if (user) void setAccountFavourite(user.uid, property.id, saved);
  };

  const toggleCompare = () => {
    const ids = readIdList(COMPARE_KEY);
    if (ids.includes(property.id)) {
      writeIdList(COMPARE_KEY, ids.filter(i => i !== property.id));
      setInCompare(false);
    } else if (ids.length >= MAX_COMPARE) {
      toast({ title: 'Compare tray is full', description: `Up to ${MAX_COMPARE} stays at a time.`, variant: 'destructive' });
    } else {
      writeIdList(COMPARE_KEY, [...ids, property.id]);
      setInCompare(true);
      toast({ title: 'Added to compare', description: `"${property.title}" added to the compare tray.` });
    }
  };

  const figures: Array<{ label: string; value: string }> = [
    { label: 'Rent', value: `${formatHubMoney(property.price, property.hubId)}/mo` },
    ...(property.deposit !== undefined
      ? [{ label: 'Deposit', value: formatINR(property.deposit) }]
      : []),
    ...(property.billsIncluded !== undefined
      ? [{ label: 'Bills', value: property.billsIncluded ? 'Included in rent' : 'Charged separately' }]
      : []),
    { label: 'From campus', value: `${property.distanceToCampusKm.toFixed(2)} km` },
    ...(property.nearestTransit
      ? [{
          label: `Nearest ${property.nearestTransit.mode}`,
          value: `${property.nearestTransit.name} · ${property.nearestTransit.distanceKm.toFixed(1)} km`,
        }]
      : []),
    { label: 'Rating', value: `${property.rating.toFixed(1)} · ${property.reviewsCount} reviews` },
    { label: 'Sharing', value: property.occupancy === 1 ? 'Single' : `${property.occupancy} students` },
    ...(property.bedsAvailable !== undefined
      ? [{
          label: 'Beds free',
          value: property.bedsAvailable === 0 ? 'Full right now' : String(property.bedsAvailable),
        }]
      : []),
    ...(property.moveInFrom
      ? [{ label: 'Move in', value: property.moveInFrom }]
      : []),
    { label: 'Furnishing', value: property.furnishing },
    { label: 'For', value: property.gender },
  ];

  const hubName = getHub(property.hubId).name;

  const verifiedDateLabel = property.verifiedAt
    ? new Date(property.verifiedAt).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;

  /* The two photographs shown beside the lead in the mosaic. */
  const sidePhotoIdx =
    property.photos.length > 2
      ? [1, 2].map(k => (activePhoto + k) % property.photos.length)
      : property.photos.length === 2
        ? [1 - activePhoto]
        : [];

  return (
    <div className="container mx-auto px-4 py-8">
      <Button asChild variant="ghost" className="mb-5 -ml-2 text-muted-foreground hover:text-primary">
        <Link href="/">
          <ChevronLeft className="mr-1.5 h-4 w-4" /> Back to listings
        </Link>
      </Button>

      {/* Title block + trust row — the facts a student checks first,
          stated before a single photograph. */}
      <div className="max-w-3xl">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{property.type}</Badge>
          <Badge variant="secondary">{property.gender}</Badge>
          <Badge variant="secondary">
            <BedDouble className="mr-1 h-3.5 w-3.5" />
            {property.occupancy === 1 ? 'Single occupancy' : `${property.occupancy} sharing`}
          </Badge>
          {property.verified && (
            <Badge className="border-transparent bg-primary text-primary-foreground">
              <BadgeCheck className="mr-1 h-3.5 w-3.5" /> Verified listing
            </Badge>
          )}
        </div>
        <h1 className="page-title mt-3">{property.title}</h1>
        <p className="mt-1.5 flex items-center gap-1.5 text-muted-foreground">
          <MapPin className="h-4 w-4 text-primary" /> {property.location.address}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-dashed border-border py-3 text-sm">
          {property.verified ? (
            <span className="flex items-center gap-1.5 font-medium text-primary">
              <BadgeCheck className="h-4 w-4" />
              Physically verified
              {verifiedDateLabel && <span className="figure font-normal text-muted-foreground">· {verifiedDateLabel}</span>}
            </span>
          ) : (
            <span className="text-muted-foreground">Not yet physically verified</span>
          )}
          <span className="flex items-center gap-1.5">
            <Star className="h-4 w-4 fill-accent stroke-accent" />
            <span className="figure font-semibold">{property.rating.toFixed(1)}</span>
            <span className="text-muted-foreground">· {property.reviewsCount} reviews</span>
          </span>
          <span className="figure text-muted-foreground">
            {property.distanceToCampusKm.toFixed(1)} km from {hubName}
          </span>
          {property.nearestTransit && (
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <TrainFront className="h-4 w-4 text-primary" />
              {property.nearestTransit.name} · {property.nearestTransit.distanceKm.toFixed(1)} km
            </span>
          )}
          {property.bedsAvailable !== undefined && (
            <span className="figure font-medium">
              {property.bedsAvailable === 0 ? 'Full right now' : `${property.bedsAvailable} beds free`}
            </span>
          )}
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        {/* Gallery — mosaic: one lead photograph, the next two beside
            it; clicking any cell promotes it to the lead. */}
        <div>
          <div className={cn('grid gap-3', property.photos.length > 1 && 'sm:grid-cols-3')}>
            <div className="relative overflow-hidden rounded-lg border border-border sm:col-span-2">
              <Image
                src={property.photos[activePhoto]}
                alt={property.title}
                width={1200}
                height={750}
                className="aspect-[16/10] h-full w-full object-cover"
                priority
              />
            </div>
            {property.photos.length > 1 && (
              <div className={cn('grid gap-3', property.photos.length > 2 ? 'grid-rows-2' : 'grid-rows-1')}>
                {sidePhotoIdx.map(i => (
                  <button
                    key={property.photos[i] + i}
                    type="button"
                    onClick={() => setActivePhoto(i)}
                    aria-label={`Show photo ${i + 1}`}
                    className="relative min-h-24 overflow-hidden rounded-lg border border-border opacity-90 transition-opacity hover:opacity-100"
                  >
                    <Image src={property.photos[i]} alt="" fill className="object-cover" sizes="400px" />
                  </button>
                ))}
              </div>
            )}
          </div>
          {property.photos.length > 3 && (
            <div className="mt-3 flex gap-3">
              {property.photos.map((photo, i) => (
                <button
                  key={photo + i}
                  type="button"
                  onClick={() => setActivePhoto(i)}
                  aria-label={`Photo ${i + 1}`}
                  className={cn(
                    'relative h-20 w-32 overflow-hidden rounded-md border-2 transition-colors',
                    i === activePhoto ? 'border-accent' : 'border-transparent opacity-70 hover:opacity-100',
                  )}
                >
                  <Image src={photo} alt="" fill className="object-cover" sizes="128px" />
                </button>
              ))}
            </div>
          )}

          {/* Description */}
          <div className="mt-8">
            <h2 className="font-display text-2xl font-semibold">About this stay</h2>
            <p className="mt-3 max-w-prose leading-relaxed text-muted-foreground">
              {property.description}
            </p>
          </div>

          {/* Amenities */}
          <div className="mt-8">
            <h2 className="font-display text-2xl font-semibold">Amenities</h2>
            <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              {property.amenities.map(amenity => {
                const Icon = amenityIcons[amenity.toLowerCase()];
                return (
                  <li key={amenity} className="flex items-center gap-2.5 text-sm capitalize">
                    {Icon && <Icon className="h-4.5 w-4.5 text-primary" />}
                    {amenity}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Location */}
          <div className="mt-8">
            <h2 className="font-display text-2xl font-semibold">Location</h2>
            <div className="mt-4 rounded-lg border border-border bg-card p-5">
              <p className="flex items-center gap-2 font-medium">
                <MapPin className="h-5 w-5 text-primary" /> {property.location.address}
              </p>
              <p className="figure mt-2 text-sm text-muted-foreground">
                {property.location.lat.toFixed(4)}, {property.location.lng.toFixed(4)} ·{' '}
                {property.distanceToCampusKm.toFixed(2)} km from the {hubName} main gate
              </p>
              <Button asChild variant="outline" size="sm" className="mt-4">
                <Link href="/map">See it on the map</Link>
              </Button>
            </div>
          </div>

          {/* Reviews — live subcollection (or seed reviews in demo mode),
              with the signed-in user's own review form. */}
          <ReviewSection propertyId={property.id} propertyTitle={property.title} />
        </div>

        {/* Sidebar: one sticky action card (price, figures, host,
            actions), then the score breakdown. */}
        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <div className="sheet p-5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="figure text-[1.7rem] font-semibold leading-none">
                {formatHubMoney(property.price, property.hubId)}
                <span className="ml-1 text-sm font-normal text-muted-foreground">/ month</span>
              </p>
              <p className="flex flex-shrink-0 items-center gap-1 text-sm text-muted-foreground">
                <Star className="h-4 w-4 fill-accent stroke-accent" />
                <span className="figure font-semibold text-foreground">{property.rating.toFixed(1)}</span>
                ({property.reviewsCount})
              </p>
            </div>

            <dl className="mt-4">
              {figures.slice(1).map((f, i) => (
                <div
                  key={f.label}
                  className={cn(
                    'flex items-baseline justify-between py-2.5',
                    i !== 0 && 'border-t border-dashed border-border',
                  )}
                >
                  <dt className="text-sm text-muted-foreground">{f.label}</dt>
                  <dd className="figure text-sm font-semibold">{f.value}</dd>
                </div>
              ))}
            </dl>

            <div className="border-t border-dashed border-border pt-4">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                Hosted by
              </p>
              <p className="mt-1.5 font-display text-xl font-semibold">{property.host.name}</p>
              <p className="text-sm text-muted-foreground">
                {property.host.role} · hosting since {property.host.since}
              </p>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <Button size="lg" onClick={() => setIsEnquiryFormOpen(true)}>
                <MessageSquare className="mr-2 h-5 w-5" /> Send enquiry
              </Button>
              <VisitRequest propertyId={property.id} propertyTitle={property.title} />
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={toggleFavorite}>
                  <Heart className={cn('mr-2 h-4 w-4', isFavorite && 'fill-destructive stroke-destructive')} />
                  {isFavorite ? 'Saved' : 'Save'}
                </Button>
                <Button variant="outline" className="flex-1" onClick={toggleCompare}>
                  <Scale className="mr-2 h-4 w-4" />
                  {inCompare ? 'In compare tray' : 'Compare'}
                </Button>
              </div>
              <div className="flex justify-center pt-1">
                <ReportListingButton
                  propertyId={property.id}
                  propertyTitle={property.title}
                  propertyPrice={property.price}
                />
              </div>
            </div>
          </div>

          <div className="sheet p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-lg font-semibold">Match for a typical budget</h2>
              <span className="figure text-2xl font-semibold text-primary">
                {Math.round(score * 100)}%
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Scored against a {formatINR(TYPICAL_PROFILE.budgetMax)} budget with Wi-Fi, food,
              a study desk and power backup preferred.
            </p>
            <div className="mt-4 space-y-2.5">
              {BREAKDOWN_LABELS.map(({ key, label }) => (
                <div key={key} className="grid grid-cols-[110px_1fr_36px] items-center gap-3 text-xs">
                  <span className="font-medium">{label}</span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-accent"
                      style={{ width: `${Math.round(breakdown[key] * 100)}%` }}
                    />
                  </span>
                  <span className="figure text-right font-medium">
                    {Math.round(breakdown[key] * 100)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Similar stays */}
      <section id="similar" className="mt-14">
        <h2 className="section-title">Similar stays</h2>
        <p className="section-lede mt-2">
          Same type, ranked by how much of this stay&rsquo;s amenity set they share.
        </p>
        <div className="mt-8">
          <PropertyList properties={similar.map(r => toCardData(r.property, r))} />
        </div>
      </section>

      <EnquiryForm
        isOpen={isEnquiryFormOpen}
        onOpenChange={setIsEnquiryFormOpen}
        propertyId={property.id}
        propertyTitle={property.title}
        propertyPrice={property.price}
        propertyPhoto={property.photos[0]}
        onSuccess={() => { setIsEnquiryFormOpen(false); router.push('/chat'); }}
      />
    </div>
  );
}
