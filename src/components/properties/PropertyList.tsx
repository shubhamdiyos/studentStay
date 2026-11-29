import PropertyCard from './PropertyCard';
import type { PropertyCardData } from '@/lib/types';
import { cn } from '@/lib/utils';

interface PropertyListProps {
  properties: PropertyCardData[];
  /** 'grid' = full-width board (up to 4 across); 'rail' = beside the
   *  sticky filter rail (up to 3 across). */
  variant?: 'grid' | 'rail';
}

export default function PropertyList({ properties, variant = 'grid' }: PropertyListProps) {
  if (properties.length === 0) {
    return null; // Handled by parent component (HomePage)
  }

  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-5 sm:grid-cols-2',
        variant === 'grid' ? 'lg:grid-cols-3 xl:grid-cols-4' : 'lg:grid-cols-2 xl:grid-cols-3',
      )}
    >
      {properties.map((property) => (
        <PropertyCard key={property.id} {...property} />
      ))}
    </div>
  );
}
