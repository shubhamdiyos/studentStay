"use client";

/**
 * Host dashboard — my listings, their lifecycle states, and the
 * actions the rules allow from each state (ARCHITECTURE_V2 §4).
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { becomeHost } from '@/lib/firebase/auth';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import {
  deleteHostListing,
  fetchMyListings,
  listingToFormValues,
  transitionHostListing,
  validateListingValues,
  type HostListing,
  type ListingStatus,
} from '@/lib/host-listings';
import { formatINR } from '@/lib/property-utils';
import HostVisits from '@/components/host/HostVisits';
import HostVerification from '@/components/host/HostVerification';
import { Building2, Loader2, Pencil, Plus, Send, Trash2, Undo2, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

const STATUS_LABEL: Record<ListingStatus, string> = {
  draft: 'Draft',
  pending_review: 'In review',
  published: 'Published',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

const STATUS_CLASS: Record<ListingStatus, string> = {
  draft: 'bg-secondary text-secondary-foreground',
  pending_review: 'bg-accent text-accent-foreground',
  published: 'bg-primary text-primary-foreground',
  rejected: 'bg-destructive text-destructive-foreground',
  suspended: 'bg-destructive/15 text-destructive border border-destructive/40',
};

export default function HostDashboardPage() {
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const [listings, setListings] = useState<HostListing[]>([]);
  const [fetching, setFetching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState(false);

  const refresh = useCallback(async () => {
    if (!user || !isFirebaseConfigured) return;
    setFetching(true);
    try {
      setListings(await fetchMyListings(user.uid));
    } finally {
      setFetching(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <p className="font-display text-2xl italic text-muted-foreground">Loading your dashboard…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="section-title">Host on StudentStay</h1>
        <p className="section-lede mt-3">
          List your PG, flat or hostel room in front of students at every campus hub. Sign in first —
          hosting starts from your account.
        </p>
        <Button asChild size="lg" className="mt-6">
          <Link href="/login">Sign in to continue</Link>
        </Button>
      </div>
    );
  }

  if (user.role === 'student') {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Building2 className="h-6 w-6" />
        </span>
        <h1 className="section-title mt-5">Host on StudentStay</h1>
        <p className="section-lede mt-3">
          Run a PG, rent out a flat, or manage hostel rooms near a campus hub? Switch this account
          to a host account and publish your first listing. Every listing is reviewed by our
          team before it goes live, and your exact address and phone stay private until you
          choose to share them in a chat.
        </p>
        <Button
          size="lg"
          className="mt-6"
          disabled={upgrading}
          onClick={async () => {
            setUpgrading(true);
            const { error } = await becomeHost(user);
            setUpgrading(false);
            if (error) {
              toast({ title: 'Could not switch', description: error, variant: 'destructive' });
            } else {
              toast({ title: 'You are a host now', description: 'Create your first listing whenever you are ready.' });
            }
          }}
        >
          {upgrading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Become a host
        </Button>
      </div>
    );
  }

  const act = async (listing: HostListing, action: 'submit' | 'withdraw' | 'unpublish' | 'delete') => {
    setBusyId(listing.id);
    try {
      if (action === 'delete') {
        const { error } = await deleteHostListing(listing);
        if (error) {
          toast({ title: 'Could not delete', description: error, variant: 'destructive' });
        } else {
          toast({ title: 'Listing deleted', description: `"${listing.title}" is gone.` });
        }
        return;
      }
      if (action === 'submit') {
        const problems = validateListingValues(listingToFormValues(listing), true);
        if (problems.length) {
          toast({
            title: 'Not ready for review yet',
            description: problems[0],
            variant: 'destructive',
          });
          return;
        }
      }
      const to: ListingStatus =
        action === 'submit' ? 'pending_review' : action === 'withdraw' ? 'draft' : 'draft';
      const { error } = await transitionHostListing(listing, to);
      if (error) {
        toast({ title: 'Change refused', description: error, variant: 'destructive' });
      } else {
        toast({
          title: action === 'submit' ? 'Sent for review' : action === 'withdraw' ? 'Withdrawn to drafts' : 'Unpublished',
          description:
            action === 'submit'
              ? 'Our team will check the listing before it goes live.'
              : `"${listing.title}" is back in your drafts.`,
        });
      }
    } finally {
      setBusyId(null);
      void refresh();
    }
  };

  return (
    <div className="container mx-auto px-4 py-10 md:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="section-title">Your listings</h1>
          <p className="section-lede mt-2">
            Drafts are private. A listing goes public only after our team approves it.
          </p>
        </div>
        <Button asChild size="lg">
          <Link href="/host/listings/new">
            <Plus className="mr-2 h-5 w-5" /> New listing
          </Link>
        </Button>
      </div>

      {!isFirebaseConfigured && (
        <div className="mt-6 rounded-lg border border-accent/50 bg-accent/10 p-4 text-sm">
          <span className="font-semibold">Demo mode.</span> The live backend is not connected
          in this build, so listings cannot be saved yet. The full host workflow — drafts,
          review, publishing — activates the moment Firebase is configured.
        </div>
      )}

      <div className="mt-8">
        {fetching ? (
          <p className="py-10 text-center font-display text-xl italic text-muted-foreground">
            Loading your listings…
          </p>
        ) : listings.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-card px-6 py-14 text-center">
            <Building2 className="mx-auto h-10 w-10 text-primary/40" />
            <p className="mt-4 font-display text-2xl font-semibold">No listings yet</p>
            <p className="mx-auto mt-2 max-w-md text-muted-foreground">
              Your first listing starts as a private draft. Add photos, set the rent, and send
              it for review when it is ready.
            </p>
            <Button asChild className="mt-6">
              <Link href="/host/listings/new">
                <Plus className="mr-2 h-4 w-4" /> Create a listing
              </Link>
            </Button>
          </div>
        ) : (
          <ul className="space-y-4">
            {listings.map(listing => (
              <li key={listing.id} className="rounded-lg border border-border bg-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-xl font-semibold">{listing.title}</h2>
                      <Badge className={cn('border-transparent', STATUS_CLASS[listing.status])}>
                        {STATUS_LABEL[listing.status]}
                      </Badge>
                      {listing.verified && <Badge variant="secondary">Verified</Badge>}
                    </div>
                    <p className="figure mt-1.5 text-sm text-muted-foreground">
                      {formatINR(listing.price)}/mo · {listing.area} · {listing.distanceKm?.toFixed(2)} km from campus
                      {listing.bedsAvailable !== undefined && ` · ${listing.bedsAvailable} beds free`}
                    </p>
                    {listing.status === 'rejected' && listing.rejectionReason && (
                      <p className="mt-2 max-w-prose text-sm text-destructive">
                        Reviewer note: {listing.rejectionReason}
                      </p>
                    )}
                    {listing.status === 'suspended' && (
                      <p className="mt-2 max-w-prose text-sm text-destructive">
                        Suspended by the moderation team. If you think this is a mistake, reply
                        to any of your enquiry threads or file a report from the listing page
                        once it is reinstated.
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {listing.status !== 'suspended' && (
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/host/listings/${listing.id}/edit`}>
                          <Pencil className="mr-1.5 h-4 w-4" /> Edit
                        </Link>
                      </Button>
                    )}
                    {(listing.status === 'draft' || listing.status === 'rejected') && (
                      <>
                        <Button size="sm" disabled={busyId === listing.id}
                          onClick={() => void act(listing, 'submit')}>
                          <Send className="mr-1.5 h-4 w-4" /> Submit for review
                        </Button>
                        <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive"
                          disabled={busyId === listing.id}
                          onClick={() => void act(listing, 'delete')}>
                          <Trash2 className="mr-1.5 h-4 w-4" /> Delete
                        </Button>
                      </>
                    )}
                    {listing.status === 'pending_review' && (
                      <Button variant="outline" size="sm" disabled={busyId === listing.id}
                        onClick={() => void act(listing, 'withdraw')}>
                        <Undo2 className="mr-1.5 h-4 w-4" /> Withdraw
                      </Button>
                    )}
                    {listing.status === 'published' && (
                      <Button variant="outline" size="sm" disabled={busyId === listing.id}
                        onClick={() => void act(listing, 'unpublish')}>
                        <EyeOff className="mr-1.5 h-4 w-4" /> Unpublish
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <HostVisits />
      <HostVerification />
    </div>
  );
}
