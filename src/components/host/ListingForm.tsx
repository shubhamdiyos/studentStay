"use client";

/**
 * The host listing form — one component for create and edit.
 *
 * Photos are URL-based by default. When Firebase is configured AND the
 * listing already exists (edit mode), file upload is offered too:
 * Storage rules key writes to the listing document's host, so a brand
 * new draft must be saved before uploads unlock — the form says so
 * rather than failing mysteriously. Uploads land under
 * `listings/{listingId}/…` per storage.rules (images only, ≤ 5 MB).
 */

import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { ImagePlus, Loader2, Trash2, Upload } from 'lucide-react';
import { app, isFirebaseConfigured } from '@/lib/firebase/config';
import {
  validateListingValues,
  type HostListing,
  type ListingFormValues,
  type PrivateDetailsValues,
} from '@/lib/host-listings';
import { ALL_AMENITIES } from '@/lib/mock-data';
import { haversineKm } from '@/lib/property-utils';
import { HUBS, getHub, hubRegionLabel } from '@/lib/hubs';

interface ListingFormProps {
  listing?: HostListing | null;
  initialValues: ListingFormValues;
  initialDetails: PrivateDetailsValues;
  submitLabel: string;
  onSubmit: (
    values: ListingFormValues,
    details: PrivateDetailsValues,
  ) => Promise<{ error: string | null; wentBackToReview?: boolean }>;
}

const EMPTY_DETAILS: PrivateDetailsValues = { addressLine: '', hostPhone: '', landmarkNotes: '' };

export default function ListingForm({
  listing,
  initialValues,
  initialDetails,
  submitLabel,
  onSubmit,
}: ListingFormProps) {
  const { toast } = useToast();
  const [values, setValues] = useState<ListingFormValues>(initialValues);
  const [details, setDetails] = useState<PrivateDetailsValues>(initialDetails ?? EMPTY_DETAILS);
  const [errors, setErrors] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [photoUrl, setPhotoUrl] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hub = getHub(values.hubId);
  const distanceKm = useMemo(
    () => (Number.isFinite(values.lat) && Number.isFinite(values.lng)
      ? haversineKm(hub.centre, { lat: values.lat, lng: values.lng })
      : null),
    [values.lat, values.lng, hub],
  );

  const set = <K extends keyof ListingFormValues>(key: K, value: ListingFormValues[K]) =>
    setValues(prev => ({ ...prev, [key]: value }));

  const numberOrNull = (raw: string): number | null => {
    if (raw.trim() === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };

  const addPhotoUrl = () => {
    const url = photoUrl.trim();
    if (!url) return;
    if (values.photos.length >= 10) {
      toast({ title: 'Photo limit reached', description: 'At most 10 photos per listing.', variant: 'destructive' });
      return;
    }
    set('photos', [...values.photos, url]);
    setPhotoUrl('');
  };

  const handleUpload = async (file: File) => {
    if (!listing || !app) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast({ title: 'That file is not a photo', description: 'Uploads must be JPEG, PNG or WebP images.', variant: 'destructive' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: 'Photo too large', description: 'Each photo must be 5 MB or smaller.', variant: 'destructive' });
      return;
    }
    if (values.photos.length >= 10) {
      toast({ title: 'Photo limit reached', description: 'At most 10 photos per listing.', variant: 'destructive' });
      return;
    }
    setIsUploading(true);
    try {
      const { getStorage, ref, uploadBytes, getDownloadURL } = await import('firebase/storage');
      const storage = getStorage(app);
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `listings/${listing.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const storageRef = ref(storage, path);
      await uploadBytes(storageRef, file, { contentType: file.type });
      const url = await getDownloadURL(storageRef);
      set('photos', [...values.photos, url]);
    } catch {
      toast({
        title: 'Upload failed',
        description: 'Storage refused the upload. You can still paste a photo URL instead.',
        variant: 'destructive',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateListingValues(values, false);
    setErrors(validation);
    if (validation.length) return;
    setIsSaving(true);
    const result = await onSubmit(values, details);
    setIsSaving(false);
    if (result.error) {
      toast({ title: 'Could not save', description: result.error, variant: 'destructive' });
    }
  };

  const sectionClass = 'rounded-lg border border-border bg-card p-5 md:p-6';
  const headingClass = 'font-display text-xl font-semibold';

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {errors.length > 0 && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm">
          <p className="font-semibold text-destructive">A few things to fix:</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-foreground">
            {errors.map(err => <li key={err}>{err}</li>)}
          </ul>
        </div>
      )}

      <section className={sectionClass}>
        <h2 className={headingClass}>The stay</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="lf-title">Title</Label>
            <Input id="lf-title" value={values.title} maxLength={90}
              onChange={e => set('title', e.target.value)}
              placeholder="Sunrise PG for Girls — Alpha I" className="mt-1.5 bg-background" />
          </div>
          <div>
            <Label>Type</Label>
            <Select value={values.type} onValueChange={v => set('type', v as ListingFormValues['type'])}>
              <SelectTrigger className="mt-1.5 bg-background"><SelectValue /></SelectTrigger>
              <SelectContent>
                {['PG', 'Apartment', 'Room', 'House', 'Hostel'].map(t => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>For</Label>
            <Select value={values.gender} onValueChange={v => set('gender', v as ListingFormValues['gender'])}>
              <SelectTrigger className="mt-1.5 bg-background"><SelectValue /></SelectTrigger>
              <SelectContent>
                {['Boys', 'Girls', 'Co-ed'].map(g => (
                  <SelectItem key={g} value={g}>{g}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Furnishing</Label>
            <Select value={values.furnishing} onValueChange={v => set('furnishing', v as ListingFormValues['furnishing'])}>
              <SelectTrigger className="mt-1.5 bg-background"><SelectValue /></SelectTrigger>
              <SelectContent>
                {['Fully Furnished', 'Semi Furnished', 'Unfurnished'].map(f => (
                  <SelectItem key={f} value={f}>{f}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="lf-occupancy">Occupancy (students sharing)</Label>
            <Input id="lf-occupancy" type="number" min={1} max={20} className="mt-1.5 bg-background"
              value={values.occupancy}
              onChange={e => set('occupancy', Number(e.target.value))} />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="lf-description">Description</Label>
            <Textarea id="lf-description" rows={5} maxLength={4000} className="mt-1.5 bg-background"
              value={values.description}
              onChange={e => set('description', e.target.value)}
              placeholder="What is it like to live here? Food, rules, quiet hours, what is nearby…" />
            <p className="mt-1 text-xs text-muted-foreground">
              {values.description.trim().length} characters — at least 50 are needed before the listing can go to review.
            </p>
          </div>
        </div>
      </section>

      <section className={sectionClass}>
        <h2 className={headingClass}>Rent & availability</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="lf-price">Rent (per month, {hub.currency})</Label>
            <Input id="lf-price" type="number" min={0} className="mt-1.5 bg-background"
              value={values.price || ''}
              onChange={e => set('price', Number(e.target.value))} />
          </div>
          <div>
            <Label htmlFor="lf-deposit">Security deposit (optional, {hub.currency})</Label>
            <Input id="lf-deposit" type="number" min={0} className="mt-1.5 bg-background"
              value={values.deposit ?? ''}
              onChange={e => set('deposit', numberOrNull(e.target.value))} />
          </div>
          <div>
            <Label htmlFor="lf-beds">Beds available now (optional)</Label>
            <Input id="lf-beds" type="number" min={0} className="mt-1.5 bg-background"
              value={values.bedsAvailable ?? ''}
              onChange={e => set('bedsAvailable', numberOrNull(e.target.value))} />
          </div>
          <div>
            <Label htmlFor="lf-movein">Move-in from (optional)</Label>
            <Input id="lf-movein" className="mt-1.5 bg-background"
              value={values.moveInFrom}
              onChange={e => set('moveInFrom', e.target.value)}
              placeholder="Immediate, or 2026-12-15" />
          </div>
          <div className="flex items-center gap-3 pt-6">
            <Switch id="lf-bills" checked={values.billsIncluded}
              onCheckedChange={checked => set('billsIncluded', checked)} />
            <Label htmlFor="lf-bills">Electricity & water bills included in rent</Label>
          </div>
        </div>
      </section>

      <section className={sectionClass}>
        <h2 className={headingClass}>Location</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label>Hub (campus / cluster)</Label>
            <Select value={values.hubId} onValueChange={v => set('hubId', v)}>
              <SelectTrigger className="mt-1.5 bg-background"><SelectValue /></SelectTrigger>
              <SelectContent>
                {HUBS.map(h => (
                  <SelectItem key={h.slug} value={h.slug}>{h.name} — {hubRegionLabel(h)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">
              Prices are shown in {hub.currency} for this hub. Areas near this hub: {hub.nearbyAreas.slice(0, 6).join(', ')}…
            </p>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="lf-area">Area / locality (public)</Label>
            <Input id="lf-area" value={values.area} maxLength={80} className="mt-1.5 bg-background"
              onChange={e => set('area', e.target.value)}
              placeholder="Alpha I" />
            <p className="mt-1 text-xs text-muted-foreground">
              Only the area is public. The exact address below is shared only with students whose enquiry you have.
            </p>
          </div>
          <div>
            <Label htmlFor="lf-lat">Latitude</Label>
            <Input id="lf-lat" type="number" step="0.0001" className="mt-1.5 bg-background"
              value={values.lat}
              onChange={e => set('lat', Number(e.target.value))} />
          </div>
          <div>
            <Label htmlFor="lf-lng">Longitude</Label>
            <Input id="lf-lng" type="number" step="0.0001" className="mt-1.5 bg-background"
              value={values.lng}
              onChange={e => set('lng', Number(e.target.value))} />
          </div>
          {distanceKm !== null && (
            <p className="text-sm text-muted-foreground sm:col-span-2">
              Distance from {hub.name}: <span className="figure font-semibold text-foreground">{distanceKm.toFixed(2)} km</span> (computed automatically).
            </p>
          )}
          <div className="sm:col-span-2">
            <Label htmlFor="lf-address">Exact address (private)</Label>
            <Input id="lf-address" value={details.addressLine} maxLength={300} className="mt-1.5 bg-background"
              onChange={e => setDetails(prev => ({ ...prev, addressLine: e.target.value }))}
              placeholder="House 12, Street 4, Alpha I, Greater Noida" />
          </div>
          <div>
            <Label htmlFor="lf-landmark">Landmark notes (private)</Label>
            <Input id="lf-landmark" value={details.landmarkNotes} maxLength={500} className="mt-1.5 bg-background"
              onChange={e => setDetails(prev => ({ ...prev, landmarkNotes: e.target.value }))}
              placeholder="Opposite the water tank" />
          </div>
          <div>
            <Label htmlFor="lf-phone">Your phone (private)</Label>
            <Input id="lf-phone" value={details.hostPhone} maxLength={20} className="mt-1.5 bg-background"
              onChange={e => setDetails(prev => ({ ...prev, hostPhone: e.target.value }))}
              placeholder="+91 98XXX XXXXX" />
            <p className="mt-1 text-xs text-muted-foreground">
              Never shown publicly. In chat, your number moves only when you tap “share my number”.
            </p>
          </div>
        </div>
      </section>

      <section className={sectionClass}>
        <h2 className={headingClass}>Amenities</h2>
        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
          {ALL_AMENITIES.map(amenity => (
            <label key={amenity} className="flex items-center gap-2.5 text-sm capitalize">
              <Checkbox
                checked={values.amenities.includes(amenity)}
                onCheckedChange={checked =>
                  set('amenities', checked
                    ? [...values.amenities, amenity]
                    : values.amenities.filter(a => a !== amenity))}
              />
              {amenity}
            </label>
          ))}
        </div>
      </section>

      <section className={sectionClass}>
        <h2 className={headingClass}>Photos</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {values.photos.length} of 10 added — at least 3 are needed before the listing can go to review.
        </p>
        {values.photos.length > 0 && (
          <ul className="mt-4 space-y-2">
            {values.photos.map((photo, i) => (
              <li key={photo + i} className="flex items-center gap-3 rounded-md border border-border bg-background px-3 py-2">
                <span className="figure text-xs text-muted-foreground">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{photo}</span>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive"
                  onClick={() => set('photos', values.photos.filter((_, j) => j !== i))}
                  aria-label={`Remove photo ${i + 1}`}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex gap-2">
          <Input value={photoUrl} onChange={e => setPhotoUrl(e.target.value)}
            placeholder="Paste a photo URL (https://…)" className="bg-background"
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addPhotoUrl(); } }} />
          <Button type="button" variant="outline" onClick={addPhotoUrl}>
            <ImagePlus className="mr-2 h-4 w-4" /> Add
          </Button>
        </div>
        {isFirebaseConfigured && listing ? (
          <div className="mt-3">
            <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) void handleUpload(file);
                e.target.value = '';
              }} />
            <Button type="button" variant="outline" disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}>
              {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              Upload a photo
            </Button>
            <span className="ml-3 text-xs text-muted-foreground">JPEG, PNG or WebP, up to 5 MB.</span>
          </div>
        ) : isFirebaseConfigured ? (
          <p className="mt-3 text-xs text-muted-foreground">
            File uploads unlock once this draft is first saved — until then, paste photo URLs.
          </p>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">
            Demo mode: photos are URLs only. Uploads arrive with the live backend.
          </p>
        )}
      </section>

      {listing?.status === 'published' && (
        <div className="rounded-lg border border-accent/50 bg-accent/10 p-4 text-sm">
          This listing is live. Changing the rent, photos, location, type or occupancy sends it
          back to review before the change shows publicly; other edits (like beds available)
          apply straight away.
        </div>
      )}

      <div className="flex justify-end gap-3">
        <Button type="submit" size="lg" disabled={isSaving}>
          {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
