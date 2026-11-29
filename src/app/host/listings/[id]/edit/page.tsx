"use client";

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import ListingForm from '@/components/host/ListingForm';
import {
  fetchHostListing,
  fetchPrivateDetails,
  listingToFormValues,
  updateHostListing,
  type HostListing,
  type PrivateDetailsValues,
} from '@/lib/host-listings';
import { ChevronLeft } from 'lucide-react';

export default function EditListingPage() {
  const params = useParams();
  const router = useRouter();
  const { toast } = useToast();
  const { user, loading } = useAuth();
  const listingId = params.id as string;
  const [listing, setListing] = useState<HostListing | null>(null);
  const [details, setDetails] = useState<PrivateDetailsValues | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');

  useEffect(() => {
    if (!user) return;
    let live = true;
    void (async () => {
      const fetched = await fetchHostListing(listingId);
      if (!live) return;
      if (!fetched || fetched.hostId !== user.uid) {
        setState('missing');
        return;
      }
      setListing(fetched);
      setDetails(await fetchPrivateDetails(listingId));
      setState('ready');
    })();
    return () => {
      live = false;
    };
  }, [user, listingId]);

  if (loading || state === 'loading') {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <p className="font-display text-2xl italic text-muted-foreground">Loading the listing…</p>
      </div>
    );
  }

  if (!user || state === 'missing' || !listing || !details) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="section-title">Listing not found</h1>
        <p className="section-lede mt-3">
          It may have been deleted, or it belongs to a different host account.
        </p>
        <Button asChild className="mt-6">
          <Link href="/host">Back to your listings</Link>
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
      <h1 className="section-title">Edit listing</h1>
      <p className="section-lede mt-2">
        Status: <span className="font-semibold text-foreground">{listing.status.replace('_', ' ')}</span>
        {listing.status === 'rejected' && listing.rejectionReason && (
          <> — reviewer note: <span className="text-destructive">{listing.rejectionReason}</span></>
        )}
      </p>
      <div className="mt-8">
        <ListingForm
          listing={listing}
          initialValues={listingToFormValues(listing)}
          initialDetails={details}
          submitLabel="Save changes"
          onSubmit={async (values, formDetails) => {
            const result = await updateHostListing(user, listing, values, formDetails);
            if (result.error) return { error: result.error };
            toast({
              title: result.wentBackToReview ? 'Saved — and back in review' : 'Listing saved',
              description: result.wentBackToReview
                ? 'You changed the rent, photos, location, type or occupancy, so the team will re-check the listing before the update goes public.'
                : 'Your changes are saved.',
            });
            router.push('/host');
            return { error: null };
          }}
        />
      </div>
    </div>
  );
}
