"use client";

/**
 * Student dashboard (Phase 4) — one home for everything a signed-in
 * student is tracking: enquiries, visits, synced favourites,
 * recently viewed, my reviews, saved searches with honest "new
 * since" counts, and the roommate profile shortcut. In demo mode the
 * local lists stand in and the page says so.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import PropertyList from '@/components/properties/PropertyList';
import { useAuth } from '@/hooks/useAuth';
import { useCatalogue } from '@/hooks/useCatalogue';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { subscribeMyEnquiries, type Enquiry } from '@/lib/enquiries';
import { subscribeMyVisits, updateVisitStatus, type Visit } from '@/lib/visits';
import { fetchMyReviews, type FirestoreReview } from '@/lib/reviews';
import { deleteSavedSearch, fetchSavedSearches, newSinceCount, saveSearch, type SavedSearch } from '@/lib/saved-searches';
import { FAVORITES_KEY, RECENTLY_VIEWED_KEY, readIdList, toCardData } from '@/lib/property-utils';
import { formatHubMoney } from '@/lib/property-utils';
import { getHub } from '@/lib/hubs';
import {
  CalendarClock, Heart, History, LayoutDashboard, MessageSquare, Search, Star, Trash2, Users, X,
} from 'lucide-react';

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const { properties } = useCatalogue();
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [reviews, setReviews] = useState<Array<FirestoreReview & { listingId: string }>>([]);
  const [saved, setSaved] = useState<SavedSearch[]>([]);
  const [newQuery, setNewQuery] = useState('');

  useEffect(() => {
    if (!user) return;
    const un1 = isFirebaseConfigured ? subscribeMyEnquiries(user, setEnquiries) : () => undefined;
    const un2 = subscribeMyVisits(user.uid, setVisits);
    void fetchMyReviews(user.uid).then(setReviews);
    void fetchSavedSearches(user.uid).then(setSaved);
    return () => { un1(); un2(); };
  }, [user]);

  const favourites = useMemo(
    () => properties.filter(p => readIdList(FAVORITES_KEY).includes(p.id)),
    [properties],
  );
  const recent = useMemo(
    () => readIdList(RECENTLY_VIEWED_KEY)
      .map(id => properties.find(p => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p)),
    [properties],
  );
  const myVisits = useMemo(() => visits.filter(v => v.studentId === user?.uid), [visits, user]);

  if (authLoading) return <div className="container mx-auto px-4 py-16 text-muted-foreground">Loading…</div>;
  if (!user) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center">
        <LayoutDashboard className="mx-auto h-10 w-10 text-primary/50" />
        <h1 className="section-title mt-4">Your dashboard</h1>
        <p className="section-lede mt-2">Sign in to see your enquiries, visits, saved stays and searches in one place.</p>
        <Button asChild className="mt-6"><Link href="/login">Sign in</Link></Button>
      </div>
    );
  }

  const addSearch = async () => {
    if (!newQuery.trim()) return;
    const { error } = await saveSearch(user.uid, newQuery.trim(), properties);
    if (!error) {
      setNewQuery('');
      void fetchSavedSearches(user.uid).then(setSaved);
    }
  };

  return (
    <div className="container mx-auto px-4 py-10">
      <h1 className="section-title">Welcome back, {user.displayName?.split(' ')[0] ?? 'there'}</h1>
      <p className="section-lede mt-2">
        Your enquiries, visits, saved stays and searches — in one place.
        {!isFirebaseConfigured && ' Demo mode: lists are stored on this device.'}
      </p>

      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        {/* Enquiries */}
        <section>
          <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
            <MessageSquare className="h-5 w-5 text-primary" /> My enquiries
          </h2>
          <div className="mt-4 space-y-3">
            {enquiries.length === 0 && <p className="text-sm text-muted-foreground">No enquiries yet. Send one from any listing page.</p>}
            {enquiries.map(e => (
              <Link key={e.id} href="/chat" className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:border-primary">
                <span>
                  <span className="font-medium">{e.listingSnapshot.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatHubMoney(e.listingSnapshot.price)}/mo · {e.lastMessagePreview ?? 'No messages yet'}
                  </span>
                </span>
                <span className="chip">{e.status}</span>
              </Link>
            ))}
          </div>
        </section>

        {/* Visits */}
        <section>
          <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
            <CalendarClock className="h-5 w-5 text-primary" /> My visits
          </h2>
          <div className="mt-4 space-y-3">
            {myVisits.length === 0 && <p className="text-sm text-muted-foreground">No visits scheduled. Use “Schedule a visit” on a listing page.</p>}
            {myVisits.map(v => (
              <div key={v.id} className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3">
                <span>
                  <span className="font-medium">{v.listingTitle}</span>
                  <span className="block text-xs text-muted-foreground">{v.date} · {v.windowLabel}{v.hostNote ? ` · Host: ${v.hostNote}` : ''}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="chip">{v.status}</span>
                  {(v.status === 'requested' || v.status === 'rescheduled') && (
                    <Button size="sm" variant="ghost" onClick={() => void updateVisitStatus(v, 'cancelled')}>
                      <X className="h-4 w-4" /> Cancel
                    </Button>
                  )}
                  {v.status === 'rescheduled' && (
                    <Button size="sm" onClick={() => void updateVisitStatus(v, 'confirmed')}>Accept new time</Button>
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Favourites */}
      <section className="mt-12">
        <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
          <Heart className="h-5 w-5 text-primary" /> Saved stays
        </h2>
        <div className="mt-4">
          {favourites.length === 0
            ? <p className="text-sm text-muted-foreground">Nothing saved yet — tap the heart on any stay.</p>
            : <PropertyList properties={favourites.map(p => toCardData(p))} />}
        </div>
      </section>

      {/* Recently viewed */}
      {recent.length > 0 && (
        <section className="mt-12">
          <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
            <History className="h-5 w-5 text-primary" /> Recently viewed
          </h2>
          <div className="mt-4"><PropertyList properties={recent.map(p => toCardData(p))} /></div>
        </section>
      )}

      <div className="mt-12 grid gap-10 lg:grid-cols-2">
        {/* My reviews */}
        <section>
          <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
            <Star className="h-5 w-5 text-primary" /> My reviews
          </h2>
          <div className="mt-4 space-y-3">
            {reviews.length === 0 && <p className="text-sm text-muted-foreground">No reviews yet. Reviews appear here once you have written one on a listing page.</p>}
            {reviews.map(r => (
              <div key={r.listingId} className="rounded-lg border border-border bg-card px-4 py-3">
                <p className="font-medium">Your review · {r.rating}/5</p>
                <p className="mt-1 text-sm text-muted-foreground">{r.text}</p>
                <Link href={`/property/${r.listingId}`} className="mt-1 inline-block text-xs font-medium text-primary hover:underline">View listing</Link>
              </div>
            ))}
          </div>
          <Button asChild variant="outline" className="mt-5">
            <Link href="/roommates"><Users className="mr-2 h-4 w-4" /> My roommate profile</Link>
          </Button>
        </section>

        {/* Saved searches */}
        <section>
          <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
            <Search className="h-5 w-5 text-primary" /> Saved searches
          </h2>
          <div className="mt-4 flex gap-2">
            <Input value={newQuery} onChange={e => setNewQuery(e.target.value)}
              placeholder="e.g. girls pg with food under 9000" className="bg-background"
              onKeyDown={e => { if (e.key === 'Enter') void addSearch(); }} />
            <Button onClick={() => void addSearch()} disabled={!newQuery.trim()}>Save</Button>
          </div>
          <div className="mt-4 space-y-3">
            {saved.length === 0 && <p className="text-sm text-muted-foreground">Save a search and we will count what is new since you saved it.</p>}
            {saved.map(s => {
              const fresh = newSinceCount(s, properties);
              return (
                <div key={s.id} className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3">
                  <span>
                    <span className="font-medium">“{s.query}”</span>
                    <span className="block text-xs text-muted-foreground">
                      {s.hubId ? `${getHub(s.hubId).name} · ` : ''}{fresh > 0 ? `${fresh} new since you saved it` : 'Nothing new yet'}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {fresh > 0 && <span className="chip border-primary text-primary">{fresh} new</span>}
                    <Button size="sm" variant="ghost" aria-label="Delete saved search"
                      onClick={() => { void deleteSavedSearch(user.uid, s.id).then(() => setSaved(prev => prev.filter(x => x.id !== s.id))); }}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
