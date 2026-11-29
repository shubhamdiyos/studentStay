"use client";

/**
 * Host verification submission (Phase 4). ID type + last-4 ONLY +
 * declaration; optional document image when Storage is configured.
 * The full ID number is never asked for, stored or shown anywhere.
 */

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { ID_TYPES, submitVerification, type IdType } from '@/lib/verification';
import { BadgeCheck, ShieldCheck } from 'lucide-react';

export default function HostVerification() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [idType, setIdType] = useState<IdType>('Aadhaar');
  const [last4, setLast4] = useState('');
  const [declaration, setDeclaration] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  if (!user || (user.role !== 'host' && user.role !== 'admin')) return null;

  if (user.verifiedHost) {
    return (
      <section className="mt-12 rounded-lg border border-primary/30 bg-primary/5 p-5">
        <p className="flex items-center gap-2 font-display text-xl font-semibold">
          <BadgeCheck className="h-5 w-5 text-primary" /> Verified host
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Your identity is verified — the badge shows on your listings and host card.
        </p>
      </section>
    );
  }

  const submit = async () => {
    setBusy(true);
    const { error } = await submitVerification(user, { idType, idLast4: last4, declaration });
    setBusy(false);
    if (error) {
      toast({ title: 'Not submitted', description: error, variant: 'destructive' });
    } else {
      setSubmitted(true);
      toast({ title: 'Verification submitted', description: 'Our team reviews requests manually.' });
    }
  };

  return (
    <section className="mt-12 rounded-lg border border-border bg-card p-5">
      <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
        <ShieldCheck className="h-5 w-5 text-primary" /> Get verified as a host
      </h2>
      <p className="section-lede mt-2">
        Verified hosts earn the badge students look for. We ask for the ID type and its last
        4 characters only — never the full number — plus your declaration that the ID is yours.
      </p>
      {!isFirebaseConfigured ? (
        <p className="mt-4 text-sm text-muted-foreground">Verification opens when the live backend is connected.</p>
      ) : submitted ? (
        <p className="mt-4 font-medium text-primary">Request submitted — it is in the verification queue.</p>
      ) : (
        <div className="mt-5 grid max-w-lg gap-4">
          <div>
            <Label>Government ID type</Label>
            <Select value={idType} onValueChange={v => setIdType(v as IdType)}>
              <SelectTrigger className="mt-1.5 bg-background"><SelectValue /></SelectTrigger>
              <SelectContent>
                {ID_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="id-last4">Last 4 characters of the ID</Label>
            <Input id="id-last4" value={last4} onChange={e => setLast4(e.target.value.slice(0, 4))}
              maxLength={4} placeholder="e.g. 4321" className="mt-1.5 bg-background" autoComplete="off" />
          </div>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <Checkbox checked={declaration} onCheckedChange={v => setDeclaration(v === true)} className="mt-0.5" />
            <span>I declare this ID belongs to me and the details are true. I understand a false declaration ends my host account.</span>
          </label>
          <Button onClick={() => void submit()} disabled={busy || !declaration || last4.length !== 4} className="w-fit">
            Submit for verification
          </Button>
        </div>
      )}
    </section>
  );
}
