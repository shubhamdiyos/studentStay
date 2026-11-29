// src/components/search/AISearchBar.tsx
"use client";

import { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search } from 'lucide-react';

interface AISearchBarProps {
  onSearchStart: () => void;
  onSearch: (query: string) => void;
  /** Rotating example queries, phrased by the caller in the active
   *  hub's currency — the bar itself names no place and no currency. */
  samples?: string[];
}

const DEFAULT_SAMPLES = [
  'Try "girls PG with laundry near campus"',
  'Try "quiet single room with a study desk"',
  'Try "AC flat with parking"',
  'Try "hostel with food and gym within 2 km"',
];

export default function AISearchBar({
  onSearchStart,
  onSearch,
  samples = DEFAULT_SAMPLES,
}: AISearchBarProps) {
  const [query, setQuery] = useState('');
  const [sampleIndex, setSampleIndex] = useState(0);

  useEffect(() => {
    const intervalId = setInterval(() => {
      setSampleIndex(i => (i + 1) % samples.length);
    }, 4000);
    return () => clearInterval(intervalId);
  }, [samples.length]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!query.trim()) return;
    onSearchStart();
    onSearch(query);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="sheet flex h-14 w-full items-center p-1.5"
    >
      <Search className="ml-3 mr-2 h-5 w-5 flex-shrink-0 text-primary" />
      <Input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={samples[sampleIndex]}
        className="h-full flex-grow border-0 bg-transparent pl-0 text-base shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
        aria-label="Search for properties"
      />
      <Button
        type="submit"
        className="m-0.5 h-[calc(100%-0.25rem)] px-5 text-base font-semibold sm:px-7"
        aria-label="Search"
      >
        Search
      </Button>
    </form>
  );
}
