"use client";

/**
 * Resident reviews for a listing.
 *
 * Live mode: the published reviews subcollection, subscribed in real
 * time, plus the signed-in user's own review (one per listing — the
 * document id is their uid). Submitting adjusts the listing's rating
 * aggregates in the same transaction; the rules verify the delta.
 *
 * Demo mode: the seed dataset's reviews, read-only, with the form
 * replaced by a note — there is no database behind a demo.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { getListingReviews } from '@/lib/listings';
import {
  getMyReview,
  hasClosedEnquiry,
  removeReview,
  submitReview,
  subscribeListingReviews,
  type FirestoreReview,
} from '@/lib/reviews';
import type { PropertyReview } from '@/lib/types';
import { cn } from '@/lib/utils';
import { BadgeCheck, Loader2, Star } from 'lucide-react';

interface ReviewSectionProps {
  propertyId: string;
  propertyTitle: string;
}

function StarRow({ rating, className }: { rating: number; className?: string }) {
  return (
    <div className={cn('flex items-center gap-1', className)} aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }).map((_, s) => (
        <Star
          key={s}
          className={cn('h-4 w-4', s < rating ? 'fill-accent stroke-accent' : 'stroke-border')}
        />
      ))}
    </div>
  );
}

export default function ReviewSection({ propertyId, propertyTitle }: ReviewSectionProps) {
  const live = isFirebaseConfigured;
  return live ? (
    <LiveReviewSection propertyId={propertyId} propertyTitle={propertyTitle} />
  ) : (
    <DemoReviewSection propertyId={propertyId} />
  );
}

function DemoReviewSection({ propertyId }: { propertyId: string }) {
  const [reviews, setReviews] = useState<PropertyReview[]>([]);
  useEffect(() => {
    let mounted = true;
    void getListingReviews(propertyId).then(fetched => {
      if (mounted) setReviews(fetched);
    });
    return () => {
      mounted = false;
    };
  }, [propertyId]);

  if (reviews.length === 0) return null;
  return (
    <div className="mt-8">
      <h2 className="font-display text-2xl font-semibold">Resident reviews</h2>
      <div className="mt-4 space-y-4">
        {reviews.map((review, i) => (
          <figure key={i} className="rounded-lg border border-border bg-card p-5">
            <StarRow rating={review.rating} />
            <blockquote className="mt-2.5 leading-relaxed text-foreground">{review.text}</blockquote>
            <figcaption className="mt-2.5 text-sm text-muted-foreground">
              {review.author} · {review.program} · {review.date}
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        Demo mode: reviews are read-only here. Writing a review arrives with the live backend.
      </p>
    </div>
  );
}

function LiveReviewSection({ propertyId, propertyTitle }: ReviewSectionProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [reviews, setReviews] = useState<FirestoreReview[]>([]);
  const [myReview, setMyReview] = useState<FirestoreReview | null>(null);
  const [stayOnRecord, setStayOnRecord] = useState(false);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => subscribeListingReviews(propertyId, setReviews), [propertyId]);

  useEffect(() => {
    if (!user) {
      setMyReview(null);
      return;
    }
    let mounted = true;
    void getMyReview(propertyId, user.uid).then(found => {
      if (!mounted) return;
      setMyReview(found);
      if (found && found.status === 'published') {
        setRating(found.rating);
        setText(found.text);
      }
    });
    void hasClosedEnquiry(propertyId, user.uid).then(closed => {
      if (mounted) setStayOnRecord(closed);
    });
    return () => {
      mounted = false;
    };
  }, [user, propertyId]);

  // Keep my-review state in step with the live list (my doc is in it
  // while published).
  useEffect(() => {
    if (!user) return;
    const mine = reviews.find(r => r.id === user.uid);
    if (mine) setMyReview(mine);
  }, [reviews, user]);

  const handleSubmit = async () => {
    if (!user) return;
    if (rating < 1) {
      toast({ title: 'Pick a rating', description: 'Tap the stars to rate this stay.', variant: 'destructive' });
      return;
    }
    setBusy(true);
    const { error } = await submitReview(user, propertyId, rating, text, myReview);
    setBusy(false);
    if (error) {
      toast({ title: 'Review not saved', description: error, variant: 'destructive' });
    } else {
      toast({ title: 'Review posted', description: 'Thanks — your review now counts toward this listing’s rating.' });
      const refreshed = await getMyReview(propertyId, user.uid);
      setMyReview(refreshed);
    }
  };

  const handleRemove = async () => {
    if (!user || !myReview) return;
    setBusy(true);
    const { error } = await removeReview(user, propertyId, myReview);
    setBusy(false);
    if (error) {
      toast({ title: 'Could not withdraw', description: error, variant: 'destructive' });
    } else {
      toast({ title: 'Review withdrawn', description: 'Your review no longer counts toward the rating.' });
      setMyReview({ ...myReview, status: 'removed' });
      setRating(0);
      setText('');
    }
  };

  return (
    <div className="mt-8">
      <h2 className="font-display text-2xl font-semibold">Resident reviews</h2>

      {reviews.length === 0 ? (
        <p className="mt-4 text-muted-foreground">
          No reviews yet — the first resident to write one sets the tone.
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {reviews.map(review => (
            <figure key={review.id} className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center gap-2">
                <StarRow rating={review.rating} />
                {review.stayVerified && (
                  <span className="flex items-center gap-1 text-xs font-medium text-primary">
                    <BadgeCheck className="h-3.5 w-3.5" /> Stay verified
                  </span>
                )}
                {review.seed && (
                  <span className="text-xs text-muted-foreground">(early community)</span>
                )}
              </div>
              <blockquote className="mt-2.5 leading-relaxed text-foreground">{review.text}</blockquote>
              <figcaption className="mt-2.5 text-sm text-muted-foreground">
                {review.authorName}
                {review.programme && ` · ${review.programme}`}
                {review.createdAt && ` · ${review.createdAt.toISOString().slice(0, 7)}`}
                {review.editedAt && ' · edited'}
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {/* My review */}
      <div className="mt-6 rounded-lg border border-border bg-card p-5">
        <h3 className="font-display text-lg font-semibold">
          {myReview?.status === 'published' ? 'Your review' : `Review ${propertyTitle}`}
        </h3>
        {!user ? (
          <p className="mt-2 text-sm text-muted-foreground">
            <Link href="/login" className="font-medium text-primary hover:underline">
              Sign in
            </Link>{' '}
            to write a review. One review per person per stay — it carries your name.
          </p>
        ) : (
          <>
            {stayOnRecord && (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-primary">
                <BadgeCheck className="h-4 w-4" /> Your stay enquiry on this listing is closed
                and on record.
              </p>
            )}
            {myReview?.status === 'removed' && (
              <p className="mt-2 text-sm text-muted-foreground">
                You withdrew your earlier review. Posting again replaces it.
              </p>
            )}
            <div className="mt-3 flex items-center gap-1" role="radiogroup" aria-label="Your rating">
              {Array.from({ length: 5 }).map((_, s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={rating === s + 1}
                  aria-label={`${s + 1} star${s === 0 ? '' : 's'}`}
                  onClick={() => setRating(s + 1)}
                  className="p-0.5"
                >
                  <Star
                    className={cn(
                      'h-6 w-6 transition-colors',
                      s < rating ? 'fill-accent stroke-accent' : 'stroke-border hover:stroke-accent',
                    )}
                  />
                </button>
              ))}
              <span className="figure ml-2 text-sm text-muted-foreground">
                {rating > 0 ? `${rating}/5` : 'Tap to rate'}
              </span>
            </div>
            <Textarea
              value={text}
              onChange={e => setText(e.target.value)}
              rows={4}
              maxLength={1000}
              className="mt-3 bg-background"
              placeholder="How was the food, the quiet, the water, the walk to campus?"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Reviews can be edited for 7 days. Your name and programme show with the review.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => void handleSubmit()} disabled={busy}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {myReview?.status === 'published' ? 'Update review' : 'Post review'}
              </Button>
              {myReview?.status === 'published' && (
                <Button variant="ghost" className="text-muted-foreground hover:text-destructive"
                  onClick={() => void handleRemove()} disabled={busy}>
                  Withdraw review
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
