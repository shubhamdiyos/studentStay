"use client";

/**
 * Report-a-listing control (THREAT_MODEL: detection is report-driven).
 * Signed-in only; the report carries a snapshot of the listing as
 * reported, and admins act on it from the reports queue — they never
 * need access to anyone's private threads.
 */

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { REPORT_REASONS, submitReport } from '@/lib/reports';
import { Flag, Loader2 } from 'lucide-react';

interface ReportListingButtonProps {
  propertyId: string;
  propertyTitle: string;
  propertyPrice: number;
}

export default function ReportListingButton({
  propertyId,
  propertyTitle,
  propertyPrice,
}: ReportListingButtonProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async () => {
    if (!user) return;
    setBusy(true);
    const { error } = await submitReport(user, {
      targetType: 'listing',
      targetId: propertyId,
      reason,
      details: details.trim() || undefined,
      snapshot: { title: propertyTitle, price: propertyPrice },
    });
    setBusy(false);
    if (error) {
      toast({ title: 'Report not filed', description: error, variant: 'destructive' });
      return;
    }
    toast({
      title: 'Report filed',
      description: isFirebaseConfigured
        ? 'Thanks — the moderation team will take a look. Listings with repeated reports get suspended.'
        : 'Demo mode: your report was recorded on this device only.',
    });
    setOpen(false);
    setDetails('');
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive">
          <Flag className="mr-1.5 h-4 w-4" /> Report this listing
        </Button>
      </DialogTrigger>
      <DialogContent className="bg-card border border-border text-card-foreground sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-semibold">Report this listing</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Reports go to the moderation team with a snapshot of the listing as you saw it.
            The host is not told who reported.
          </DialogDescription>
        </DialogHeader>
        {!user ? (
          <div className="py-2 text-center">
            <p className="text-sm text-muted-foreground">
              Reports need an account, so the team can follow up and so the button cannot be
              spammed anonymously.
            </p>
            <Button asChild className="mt-4">
              <Link href="/login">Sign in to report</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            <div>
              <Label>What is wrong?</Label>
              <Select value={reason} onValueChange={setReason}>
                <SelectTrigger className="mt-1.5 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REPORT_REASONS.map(r => (
                    <SelectItem key={r} value={r}>{r}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="report-details">Anything else the team should know? (optional)</Label>
              <Textarea
                id="report-details"
                rows={3}
                maxLength={1000}
                className="mt-1.5 bg-background"
                value={details}
                onChange={e => setDetails(e.target.value)}
                placeholder="What happened, when, what they said…"
              />
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <DialogClose asChild>
                <Button type="button" variant="outline" disabled={busy}>
                  Cancel
                </Button>
              </DialogClose>
              <Button onClick={() => void handleSubmit()} disabled={busy}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                File report
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
