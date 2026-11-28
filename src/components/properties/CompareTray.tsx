"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Scale, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { COMPARE_KEY, readIdList, writeIdList } from '@/lib/property-utils';
import { useCatalogue } from '@/hooks/useCatalogue';

/** Floating tray that appears once the student has picked stays to compare. */
export default function CompareTray() {
  const [ids, setIds] = useState<string[]>([]);
  const { properties } = useCatalogue();

  useEffect(() => {
    const sync = () => setIds(readIdList(COMPARE_KEY));
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  if (ids.length === 0) return null;

  const titles = ids
    .map(id => properties.find(p => p.id === id)?.title)
    .filter(Boolean) as string[];

  return (
    <div className="fixed bottom-6 left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2">
      <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 shadow-[0_18px_40px_-14px_hsl(var(--foreground)/0.4)]">
        <Scale className="h-5 w-5 flex-shrink-0 text-primary" />
        <p className="min-w-0 flex-1 truncate text-sm">
          <span className="figure font-semibold">{ids.length}</span>{' '}
          {ids.length === 1 ? 'stay' : 'stays'} to compare
          <span className="hidden text-muted-foreground sm:inline"> — {titles.join(' · ')}</span>
        </p>
        <Button asChild size="sm">
          <Link href="/compare">Compare</Link>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 flex-shrink-0"
          onClick={() => writeIdList(COMPARE_KEY, [])}
          aria-label="Clear compare tray"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
