// src/components/properties/PropertyCard.tsx
"use client";

import Image from 'next/image';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  BadgeCheck,
  BedDouble,
  Eye,
  Heart,
  MapPin,
  MessageCircle,
  Scale,
  Star,
} from 'lucide-react';
import type { PropertyCardData } from '@/lib/types';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';
import EnquiryForm from '@/components/enquiry/EnquiryForm';
import { cn } from '@/lib/utils';
import { useToast } from "@/hooks/use-toast";
import {
  COMPARE_KEY,
  FAVORITES_KEY,
  MAX_COMPARE,
  formatHubMoney,
  readIdList,
  writeIdList,
} from '@/lib/property-utils';
import { TrainFront } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { setAccountFavourite } from '@/lib/favourites';

/** Turn the two strongest score factors into a plain-English reason, so a
 *  match score never appears without its justification. */
function scoreReasons(data: PropertyCardData): string[] {
  if (!data.scoreBreakdown) return [];
  const b = data.scoreBreakdown;
  const factors: Array<[number, string]> = [
    [b.budgetFit, 'Well within budget'],
    [b.distance, `${data.distanceKm.toFixed(1)} km from campus`],
    [b.amenityOverlap, 'Has the amenities you asked for'],
    [b.rating, 'Well rated by residents'],
    [b.verifiedBoost, 'Verified listing'],
  ];
  return factors
    .filter(([v]) => v >= 0.6)
    .sort((a, c) => c[0] - a[0])
    .slice(0, 2)
    .map(([, label]) => label);
}

export default function PropertyCard(data: PropertyCardData) {
  const {
    id, title, amenities, price, locationText, imageUrl,
    imageHint = "property image", matchScore, type, gender, occupancy,
    distanceKm, verified, rating, reviewsCount, hubId, nearestTransit,
  } = data;
  const { user } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [isEnquiryFormOpen, setIsEnquiryFormOpen] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [inCompare, setInCompare] = useState(false);

  useEffect(() => {
    setIsFavorite(readIdList(FAVORITES_KEY).includes(id));
    setInCompare(readIdList(COMPARE_KEY).includes(id));
    const onStorage = (e: StorageEvent) => {
      if (e.key === FAVORITES_KEY) setIsFavorite(readIdList(FAVORITES_KEY).includes(id));
      if (e.key === COMPARE_KEY) setInCompare(readIdList(COMPARE_KEY).includes(id));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [id]);

  const toggleFavorite = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const ids = readIdList(FAVORITES_KEY);
    if (ids.includes(id)) {
      writeIdList(FAVORITES_KEY, ids.filter(f => f !== id));
      if (user) void setAccountFavourite(user.uid, id, false);
      toast({ title: "Removed from favourites", description: `"${title}" removed.` });
    } else {
      writeIdList(FAVORITES_KEY, [...ids, id]);
      if (user) void setAccountFavourite(user.uid, id, true);
      toast({ title: "Added to favourites", description: `"${title}" saved.` });
    }
  };

  const toggleCompare = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const ids = readIdList(COMPARE_KEY);
    if (ids.includes(id)) {
      writeIdList(COMPARE_KEY, ids.filter(f => f !== id));
    } else if (ids.length >= MAX_COMPARE) {
      toast({
        title: "Compare tray is full",
        description: `You can compare up to ${MAX_COMPARE} stays. Remove one first.`,
        variant: "destructive",
      });
    } else {
      writeIdList(COMPARE_KEY, [...ids, id]);
      toast({ title: "Added to compare", description: `"${title}" added to the compare tray.` });
    }
  };

  const reasons = scoreReasons(data);

  return (
    <>
      <article className="sheet group flex w-full flex-col overflow-hidden transition-shadow duration-300 hover:shadow-[0_2px_3px_hsl(var(--foreground)/0.07),0_20px_40px_-16px_hsl(var(--foreground)/0.3)]">
        <div className="relative">
          <Link href={`/property/${id}`} className="block">
            <div className="relative aspect-[4/3] w-full overflow-hidden">
              <Image
                src={imageUrl}
                alt={title}
                fill
                style={{ objectFit: 'cover' }}
                className="transition-transform duration-500 group-hover:scale-[1.04]"
                data-ai-hint={imageUrl.startsWith('https://picsum.photos') ? imageHint : undefined}
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
              />
            </div>
          </Link>

          <div className="absolute top-3 left-3 flex flex-col items-start gap-1.5">
            {verified && (
              <Badge className="bg-primary text-primary-foreground border-transparent shadow-sm">
                <BadgeCheck className="h-3.5 w-3.5 mr-1" /> Verified
              </Badge>
            )}
            {matchScore !== undefined && (
              <Badge className="bg-accent text-accent-foreground border-transparent shadow-sm figure">
                {matchScore}% match
              </Badge>
            )}
          </div>

          <div className="absolute top-3 right-3 flex gap-1.5">
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                "rounded-full h-9 w-9 bg-card/90 hover:bg-card shadow-sm border border-border/60",
                inCompare ? "text-primary" : "text-muted-foreground"
              )}
              onClick={toggleCompare}
              aria-label={inCompare ? "Remove from compare" : "Add to compare"}
              title={inCompare ? "Remove from compare" : "Compare this stay"}
            >
              <Scale className={cn("h-4.5 w-4.5", inCompare && "fill-primary/20")} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="rounded-full h-9 w-9 bg-card/90 hover:bg-card shadow-sm border border-border/60"
              onClick={toggleFavorite}
              aria-label={isFavorite ? "Remove from favourites" : "Add to favourites"}
            >
              <Heart className={cn("h-4.5 w-4.5", isFavorite ? "fill-destructive stroke-destructive" : "text-muted-foreground")} />
            </Button>
          </div>
        </div>

        <div className="flex flex-grow flex-col px-4 pb-4 pt-3.5">
          {/* Price leads: the figure a student actually decides on. */}
          <div className="flex items-start justify-between gap-3">
            <p className="figure text-[1.35rem] font-semibold leading-none text-foreground">
              {formatHubMoney(price, hubId)}
              <span className="ml-1 text-xs font-normal text-muted-foreground">/ month</span>
            </p>
            <p className="flex flex-shrink-0 items-center gap-1 text-xs text-muted-foreground">
              <Star className="h-3.5 w-3.5 fill-accent stroke-accent" />
              <span className="figure font-semibold text-foreground">{rating.toFixed(1)}</span>
              <span>({reviewsCount})</span>
            </p>
          </div>

          <Link href={`/property/${id}`} className="mt-2 block">
            <h3 className="font-display text-lg font-semibold leading-snug text-foreground transition-colors line-clamp-1 group-hover:text-primary">
              {title}
            </h3>
          </Link>
          <div className="flex items-center pt-1 text-sm text-muted-foreground">
            <MapPin className="mr-1.5 h-4 w-4 flex-shrink-0 text-primary" />
            <span className="truncate">{locationText}</span>
            <span className="figure ml-2 flex-shrink-0 text-xs">{distanceKm.toFixed(1)} km</span>
          </div>
          {nearestTransit && (
            <p className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
              <TrainFront className="h-3.5 w-3.5 text-primary" />
              {nearestTransit.name} · {nearestTransit.distanceKm.toFixed(1)} km
            </p>
          )}

          {reasons.length > 0 && (
            <p className="mt-2 text-xs font-medium text-primary">
              {reasons.join(' · ')}
            </p>
          )}

          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge variant="secondary" className="text-xs font-medium">
              {type} · {gender}
            </Badge>
            <Badge variant="secondary" className="text-xs font-medium">
              <BedDouble className="mr-1 h-3 w-3" />
              {occupancy === 1 ? 'Single occupancy' : `${occupancy} sharing`}
            </Badge>
            {amenities.length > 0 && (
              <Badge variant="outline" className="text-xs font-medium">
                {amenities.length} amenities
              </Badge>
            )}
          </div>

          <div className="flex-grow" />
          <div className="mt-3.5 flex gap-2 border-t border-dashed border-border pt-3.5">
            <Button
              size="sm"
              className="flex-1"
              onClick={() => router.push(`/property/${id}`)}
            >
              <Eye className="mr-2 h-4 w-4" /> View details
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex-1"
              onClick={(e) => { e.preventDefault(); setIsEnquiryFormOpen(true); }}
            >
              <MessageCircle className="mr-2 h-4 w-4" /> Enquiry
            </Button>
          </div>
        </div>
      </article>

      <EnquiryForm
        isOpen={isEnquiryFormOpen}
        onOpenChange={setIsEnquiryFormOpen}
        propertyId={id}
        propertyTitle={title}
        onSuccess={() => { setIsEnquiryFormOpen(false); router.push('/chat'); }}
      />
    </>
  );
}
