// src/app/favorites/page.tsx
"use client";

import { useState, useEffect } from 'react';
import PropertyList from '@/components/properties/PropertyList';
import CompareTray from '@/components/properties/CompareTray';
import { Heart } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import type { PropertyCardData } from '@/lib/types';
import { mockProperties } from '@/lib/mock-data';
import { Skeleton } from '@/components/ui/skeleton';
import { FAVORITES_KEY, readIdList, toCardData } from '@/lib/property-utils';

const PropertyListSkeleton = ({ count = 4 }: { count?: number }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="flex flex-col space-y-3 bg-card p-4 rounded-lg border border-border">
        <Skeleton className="h-[180px] w-full rounded-lg" />
        <div className="space-y-2 pt-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-1/4 mt-2" />
        </div>
      </div>
    ))}
  </div>
);

export default function FavoritesPage() {
  const [favoriteProperties, setFavoriteProperties] = useState<PropertyCardData[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const sync = () => {
      const ids = readIdList(FAVORITES_KEY);
      setFavoriteProperties(
        mockProperties.filter(p => ids.includes(p.id)).map(p => toCardData(p)),
      );
      setIsLoading(false);
    };
    sync();
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === FAVORITES_KEY) sync();
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  return (
    <div className="container mx-auto px-4 py-10 md:py-14">
      <h1 className="section-title">Your favourite stays</h1>
      <p className="section-lede mt-2">
        Saved on this device. Add stays to the compare tray from any card
        when you are ready to decide.
      </p>

      <div className="mt-9 min-h-[300px]">
        {isLoading ? (
          <PropertyListSkeleton count={4} />
        ) : favoriteProperties.length === 0 ? (
          <div className="flex flex-col items-center rounded-lg border border-dashed border-border bg-card px-6 py-14 text-center">
            <Heart className="h-10 w-10 text-muted-foreground" />
            <p className="mt-3 font-medium">No favourites yet</p>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Tap the heart on any listing and it will wait for you here.
            </p>
            <Button asChild className="mt-5">
              <Link href="/">Browse stays</Link>
            </Button>
          </div>
        ) : (
          <PropertyList properties={favoriteProperties} />
        )}
      </div>

      <CompareTray />
    </div>
  );
}
