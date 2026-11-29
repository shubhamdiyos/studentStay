"use client";

/**
 * Request-a-visit control for the property page (Phase 4). Signed-in
 * students pick a date + window; the host confirms from /host. In
 * demo mode the request is stored on this device and labelled.
 */

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { enquiryIdFor, getListingHost } from '@/lib/enquiries';
import { requestVisit } from '@/lib/visits';
import { CalendarClock, Loader2 } from 'lucide-react';

export default function VisitRequest({ propertyId, propertyTitle }: { propertyId: string; propertyTitle: string }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [windowLabel, setWindowLabel] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (!user) {
    return (
      <p className="text-center text-xs text-muted-foreground">
        <Link href="/login" className="font-medium text-primary hover:underline">Sign in</Link>{' '}
        to schedule a visit to this stay.
      </p>
    );
  }

  if (done) {
    return (
      <p className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-center text-sm font-medium text-primary">
        Visit requested — the host confirms from their dashboard. Track it on your dashboard.
      </p>
    );
  }

  if (!open) {
    return (
      <Button variant="outline" className="w-full" onClick={() => setOpen(true)}>
        <CalendarClock className="mr-2 h-4 w-4" /> Schedule a visit
      </Button>
    );
  }

  const submit = async () => {
    setBusy(true);
    let hostId = 'seed-host';
    let enquiryId: string | undefined;
    if (isFirebaseConfigured) {
      const host = await getListingHost(propertyId);
      if (!host) {
        setBusy(false);
        toast({ title: 'Listing unavailable', description: 'This listing could not be found.', variant: 'destructive' });
        return;
      }
      hostId = host.hostId;
      enquiryId = enquiryIdFor(propertyId, user.uid);
    }
    const { error } = await requestVisit(user, {
      listingId: propertyId,
      listingTitle: propertyTitle,
      hostId,
      enquiryId,
      date,
      windowLabel,
      note,
    });
    setBusy(false);
    if (error) {
      toast({ title: 'Visit not requested', description: error, variant: 'destructive' });
    } else {
      setDone(true);
      toast({ title: 'Visit requested', description: isFirebaseConfigured ? 'The host will confirm, decline or propose a new time.' : 'Saved on this device (demo mode).' });
    }
  };

  return (
    <div className="space-y-3 rounded-md border border-border bg-background p-3">
      <div>
        <Label htmlFor="visit-date">Visit date</Label>
        <Input id="visit-date" type="date" value={date} onChange={e => setDate(e.target.value)} className="mt-1.5 bg-background" />
      </div>
      <div>
        <Label htmlFor="visit-window">Time window</Label>
        <Input id="visit-window" value={windowLabel} onChange={e => setWindowLabel(e.target.value)}
          placeholder="e.g. Sat 11am–1pm" maxLength={80} className="mt-1.5 bg-background" />
      </div>
      <div>
        <Label htmlFor="visit-note">Note (optional)</Label>
        <Textarea id="visit-note" value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={500} className="mt-1.5 bg-background" />
      </div>
      <div className="flex gap-2">
        <Button className="flex-1" disabled={busy || !date || !windowLabel.trim()} onClick={() => void submit()}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Request visit
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </div>
  );
}
