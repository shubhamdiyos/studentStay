// src/components/search/AISearchBar.tsx
"use client";

import { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, MapPin as LocationIcon } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface AISearchBarProps {
  onSearchStart: () => void;
  onSearch: (query: string, campus: string) => void;
  initialCampus?: string;
  onCampusChange?: (campus: string) => void;
}

const sampleQueries = [
  'Try "girls PG under ₹8,000 with laundry near campus"',
  'Try "quiet single room with a study desk"',
  'Try "AC flat with parking under ₹15,000"',
  'Try "hostel with food and gym within 2 km"',
];

export default function AISearchBar({
  onSearchStart,
  onSearch,
  initialCampus = "sharda_university",
  onCampusChange,
}: AISearchBarProps) {
  const [query, setQuery] = useState('');
  const [currentPlaceholder, setCurrentPlaceholder] = useState(sampleQueries[0]);
  const [selectedCampus, setSelectedCampus] = useState<string>(initialCampus);

  useEffect(() => {
    setSelectedCampus(initialCampus);
  }, [initialCampus]);

  useEffect(() => {
    let currentIndex = 0;
    const intervalId = setInterval(() => {
      currentIndex = (currentIndex + 1) % sampleQueries.length;
      setCurrentPlaceholder(sampleQueries[currentIndex]);
    }, 4000);
    return () => clearInterval(intervalId);
  }, []);

  const handleCampusSelectionChange = (campus: string) => {
    setSelectedCampus(campus);
    onCampusChange?.(campus);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!query.trim()) return;
    onSearchStart();
    onSearch(query, selectedCampus);
  };

  return (
    <div className="space-y-3">
      <form
        onSubmit={handleSubmit}
        className="flex items-center w-full p-1.5 border border-border rounded-lg bg-card shadow-[0_1px_2px_hsl(var(--foreground)/0.06),0_12px_32px_-16px_hsl(var(--foreground)/0.25)] h-14"
      >
        <Search className="h-5 w-5 text-muted-foreground ml-3 mr-2 flex-shrink-0" />
        <Input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={currentPlaceholder}
          className="flex-grow border-0 focus-visible:ring-0 focus-visible:ring-offset-0 shadow-none text-base bg-transparent pl-0 h-full placeholder:text-muted-foreground/80"
          aria-label="Search for properties"
        />
        <Button
          type="submit"
          className="px-5 sm:px-7 m-0.5 h-[calc(100%-0.25rem)] text-base font-semibold"
          aria-label="Search"
        >
          Search
        </Button>
      </form>

      <div className="flex items-center gap-2 text-sm text-muted-foreground pl-1">
        <LocationIcon className="h-4 w-4 text-primary" />
        <span>Searching near:</span>
        <Select value={selectedCampus} onValueChange={handleCampusSelectionChange}>
          <SelectTrigger className="w-[210px] h-8 text-xs bg-card">
            <SelectValue placeholder="Select Campus" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="sharda_university">Sharda University</SelectItem>
            <SelectItem value="galgotias_university">Galgotias University</SelectItem>
            <SelectItem value="gla_university">GLA University, Mathura</SelectItem>
            <SelectItem value="delhi_university_north">Delhi University (North)</SelectItem>
            <SelectItem value="delhi_university_south">Delhi University (South)</SelectItem>
            <SelectItem value="generic_area">Any Area (Generic)</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
