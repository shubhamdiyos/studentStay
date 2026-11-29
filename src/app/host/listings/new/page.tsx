"use client";

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import ListingForm from '@/components/host/ListingForm';
import { createHostListing, type ListingFormValues } from '@/lib/host-listings';
import { ChevronLeft } from 'lucide-react';

const BLANK: ListingFormValues = {
  title: '',
  type: 'PG',
  gender: 'Co-ed',
  furnishing: 'Semi Furnished',
  occupancy: 1,
  price: 0,
  deposit: null,
  billsIncluded: false,
  bedsAvailable: null,
  moveInFrom: '',
  area: '',
  hubId: 'sharda-greater-noida',
  lat: 28.4733,
  lng: 77.4822,
  description: '',
  amenities: [],
  photos: [],
};

export default function NewListingPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <p className="font-display text-2xl italic text-muted-foreground">Loading…</p>
      </div>
    );
  }

  if (!user || user.role === 'student') {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="section-title">Hosts only</h1>
        <p className="section-lede mt-3">
          Listing creation needs a host account. Head to your host dashboard to switch.
        </p>
        <Button asChild className="mt-6">
          <Link href="/host">Go to the host dashboard</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-3xl px-4 py-10 md:py-14">
      <Button asChild variant="ghost" className="mb-5 -ml-2 text-muted-foreground hover:text-primary">
        <Link href="/host">
          <ChevronLeft className="mr-1.5 h-4 w-4" /> Back to your listings
        </Link>
      </Button>
      <h1 className="section-title">New listing</h1>
      <p className="section-lede mt-2">
        Start with the basics — the listing is saved as a private draft you can keep editing.
        You can create up to 3 new listings a day and hold up to 10 drafts.
      </p>
      <div className="mt-8">
        <ListingForm
          initialValues={BLANK}
          initialDetails={{ addressLine: '', hostPhone: user.phone ?? '', landmarkNotes: '' }}
          submitLabel="Save draft"
          onSubmit={async (values, details) => {
            const result = await createHostListing(user, values, details);
            if (result.error) return { error: result.error };
            toast({
              title: 'Draft saved',
              description: 'Your listing is private until you submit it for review.',
            });
            router.push('/host');
            return { error: null };
          }}
        />
      </div>
    </div>
  );
}
