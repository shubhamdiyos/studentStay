"use client";

/**
 * Host visit inbox (Phase 4): requests on my listings, with
 * confirm / decline / reschedule. Confirming also drops a plain
 * message into the enquiry thread (the rules reserve client-written
 * system messages for phone shares, so the thread note is a normal
 * host message — same visibility, honest mechanics).
 */

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { db } from '@/lib/firebase/config';
import { doc, getDoc } from 'firebase/firestore';
import { sendMessage, type Enquiry } from '@/lib/enquiries';
import { subscribeMyVisits, updateVisitStatus, type Visit } from '@/lib/visits';
import { CalendarClock } from 'lucide-react';

export default function HostVisits() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [visits, setVisits] = useState<Visit[]>([]);
  const [reschedule, setReschedule] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!user) return;
    return subscribeMyVisits(user.uid, all => setVisits(all.filter(v => v.hostId === user.uid)));
  }, [user]);

  if (!user || visits.length === 0) return null;

  const act = async (visit: Visit, status: 'confirmed' | 'declined' | 'rescheduled') => {
    const extra = status === 'rescheduled' ? { windowLabel: reschedule[visit.id] || visit.windowLabel } : undefined;
    const { error } = await updateVisitStatus(visit, status, extra);
    if (error) {
      toast({ title: 'Change refused', description: error, variant: 'destructive' });
      return;
    }
    toast({ title: `Visit ${status}`, description: `${visit.listingTitle} · ${visit.date}` });
    if (status === 'confirmed' && visit.enquiryId && db) {
      try {
        const snap = await getDoc(doc(db, 'enquiries', visit.enquiryId));
        if (snap.exists()) {
          const d = snap.data();
          const enquiry = {
            id: visit.enquiryId,
            listingId: visit.listingId,
            studentId: visit.studentId,
            hostId: visit.hostId,
            status: d.status,
            listingSnapshot: d.listingSnapshot,
            studentUnread: d.studentUnread ?? 0,
            hostUnread: d.hostUnread ?? 0,
          } as unknown as Enquiry;
          await sendMessage(user, enquiry, `Visit confirmed for ${visit.date} (${visit.windowLabel}). See you then!`);
        }
      } catch { /* the visit itself is confirmed; the note is best-effort */ }
    }
  };

  return (
    <section className="mt-12">
      <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
        <CalendarClock className="h-5 w-5 text-primary" /> Visit requests
      </h2>
      <div className="mt-4 space-y-3">
        {visits.map(v => (
          <div key={v.id} className="rounded-lg border border-border bg-card px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                <span className="font-medium">{v.listingTitle}</span>
                <span className="block text-xs text-muted-foreground">
                  {v.studentName ?? 'Student'} · {v.date} · {v.windowLabel}{v.note ? ` · “${v.note}”` : ''}
                </span>
              </span>
              <span className="chip">{v.status}</span>
            </div>
            {(v.status === 'requested' || v.status === 'rescheduled') && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={() => void act(v, 'confirmed')}>Confirm</Button>
                <Button size="sm" variant="outline" onClick={() => void act(v, 'declined')}>Decline</Button>
                <Input
                  value={reschedule[v.id] ?? ''}
                  onChange={e => setReschedule(prev => ({ ...prev, [v.id]: e.target.value }))}
                  placeholder="New window, e.g. Sun 10am–12pm"
                  className="w-56 bg-background"
                />
                <Button size="sm" variant="ghost" disabled={!(reschedule[v.id] ?? '').trim()}
                  onClick={() => void act(v, 'rescheduled')}>Reschedule</Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
