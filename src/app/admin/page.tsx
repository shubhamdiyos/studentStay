"use client";

/**
 * Admin console — the moderation queue, published/suspended stock,
 * the reports queue, and the platform stats strip (ARCHITECTURE_V2
 * §3–§4). Every action writes an auditLog entry (see src/lib/admin.ts).
 * Admins deliberately cannot read enquiry threads; reports carry the
 * reported content with them.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import {
  fetchListingsByStatus,
  fetchModerationQueue,
  fetchOpenReports,
  fetchStats,
  handleReport,
  moderateListing,
  setUserStatusByUid,
  type PlatformStats,
  type Report,
} from '@/lib/admin';
import { canModerate } from '@/lib/firebase/auth';
import { decideVerification, fetchVerificationQueue, type VerificationRequest } from '@/lib/verification';
import type { HostListing } from '@/lib/host-listings';
import { formatINR } from '@/lib/property-utils';
import {
  BadgeCheck,
  Ban,
  Check,
  Flag,
  Loader2,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';

export default function AdminPage() {
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [queue, setQueue] = useState<HostListing[]>([]);
  const [published, setPublished] = useState<HostListing[]>([]);
  const [suspended, setSuspended] = useState<HostListing[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [fetching, setFetching] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [rejectOpen, setRejectOpen] = useState<string | null>(null);
  const [verifications, setVerifications] = useState<VerificationRequest[]>([]);
  const [verifyRejectReason, setVerifyRejectReason] = useState<Record<string, string>>({});
  const [uidAction, setUidAction] = useState('');

  const refresh = useCallback(async () => {
    if (!user || !canModerate(user.role) || !isFirebaseConfigured) return;
    setFetching(true);
    try {
      const [s, q, p, su, r, v] = await Promise.all([
        fetchStats(),
        fetchModerationQueue(),
        fetchListingsByStatus('published'),
        fetchListingsByStatus('suspended'),
        fetchOpenReports(),
        fetchVerificationQueue(),
      ]);
      setStats(s);
      setQueue(q);
      setPublished(p);
      setSuspended(su);
      setReports(r);
      setVerifications(v);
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
        <p className="font-display text-2xl italic text-muted-foreground">Loading the console…</p>
      </div>
    );
  }

  if (!user || !canModerate(user.role)) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-primary/50" />
        <h1 className="section-title mt-4">Staff only</h1>
        <p className="section-lede mt-3">
          The moderation console is restricted to StudentStay staff accounts (admins and
          moderators). There is no in-app path to staff — it is granted directly in the
          database, by design.
        </p>
        <Button asChild className="mt-6">
          <Link href="/">Back to the board</Link>
        </Button>
      </div>
    );
  }

  const actListing = async (
    listing: HostListing,
    action: 'publish' | 'reject' | 'suspend' | 'release' | 'verify' | 'unverify',
  ) => {
    const key = `${listing.id}:${action}`;
    setBusyKey(key);
    const { error } = await moderateListing(
      user,
      listing,
      action,
      action === 'reject' ? rejectReason[listing.id] : undefined,
    );
    setBusyKey(null);
    if (error) {
      toast({ title: 'Action refused', description: error, variant: 'destructive' });
    } else {
      toast({ title: 'Done', description: `"${listing.title}" — ${action}. The action is in the audit log.` });
      setRejectOpen(null);
      void refresh();
    }
  };

  const actReport = async (report: Report, outcome: 'actioned' | 'dismissed', suspend: boolean) => {
    const key = `${report.id}:${outcome}`;
    setBusyKey(key);
    const { error } = await handleReport(user, report, outcome, suspend);
    setBusyKey(null);
    if (error) {
      toast({ title: 'Action refused', description: error, variant: 'destructive' });
    } else {
      toast({ title: 'Report handled', description: `Marked ${outcome}${suspend ? ' and the listing is suspended' : ''}.` });
      void refresh();
    }
  };

  const actVerify = async (req: VerificationRequest, decision: 'approved' | 'rejected') => {
    const { error } = await decideVerification(user, req, decision, verifyRejectReason[req.uid]);
    if (error) {
      toast({ title: 'Decision refused', description: error, variant: 'destructive' });
    } else {
      toast({ title: decision === 'approved' ? 'Host verified' : 'Verification rejected', description: req.hostName });
      void refresh();
    }
  };

  const actSuspendUser = async (uid: string, report?: Report) => {
    const { error } = await setUserStatusByUid(user, uid, 'suspended');
    if (error) {
      toast({ title: 'Suspend refused', description: error, variant: 'destructive' });
      return;
    }
    toast({ title: 'User suspended', description: `UID ${uid} — recorded in the audit log.` });
    if (report) void actReport(report, 'actioned', false);
    void refresh();
  };

  const statItems: Array<{ label: string; value: number | undefined }> = [
    { label: 'Published', value: stats?.publishedCount },
    { label: 'Awaiting review', value: stats?.pendingCount },
    { label: 'Drafts', value: stats?.draftCount },
    { label: 'Rejected', value: stats?.rejectedCount },
    { label: 'Suspended', value: stats?.suspendedCount },
    { label: 'Open reports', value: stats?.openReports },
    { label: 'Users (counter)', value: stats?.usersCount },
  ];

  const listingRow = (listing: HostListing, actions: React.ReactNode) => (
    <li key={listing.id} className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-lg font-semibold">{listing.title}</h3>
            {listing.verified && (
              <Badge variant="secondary">
                <BadgeCheck className="mr-1 h-3.5 w-3.5" /> Verified
              </Badge>
            )}
          </div>
          <p className="figure mt-1 text-sm text-muted-foreground">
            {formatINR(listing.price)}/mo · {listing.area} · {listing.type} · {listing.gender} ·
            host {listing.hostDisplayName}
            {listing.reportCount ? ` · reported ${listing.reportCount}×` : ''}
          </p>
          <p className="mt-1.5 line-clamp-2 max-w-prose text-sm text-muted-foreground">
            {listing.description}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {listing.photos?.length ?? 0} photos
            {listing.updatedAt && ` · updated ${listing.updatedAt.toLocaleDateString('en-IN')}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
    </li>
  );

  return (
    <div className="container mx-auto px-4 py-10 md:py-14">
      <h1 className="section-title">Admin console</h1>
      <p className="section-lede mt-2">
        Nothing goes public without a person approving it. Every action here is written to
        the audit log under your name.
      </p>

      {!isFirebaseConfigured && (
        <div className="mt-6 rounded-lg border border-accent/50 bg-accent/10 p-4 text-sm">
          <span className="font-semibold">Demo mode.</span> The live backend is not connected
          in this build, so the queues are empty. They activate with Firebase.
        </div>
      )}

      {/* Stats strip (meta/stats) */}
      <section aria-label="Platform statistics" className="mt-8">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4 lg:grid-cols-7">
          {statItems.map(item => (
            <div key={item.label} className="bg-card px-4 py-3.5">
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{item.label}</dt>
              <dd className="figure mt-1 text-2xl font-semibold">{item.value ?? '—'}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">
          Listing and report counts are recomputed after every moderation action. The users
          counter is maintained by the seed import and sign-up actions — per-role user counts
          are not listed here because the rules deny listing the users collection (phone
          numbers live there), even to admins.
        </p>
      </section>

      {fetching && (
        <p className="mt-8 flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading queues…
        </p>
      )}

      {/* Moderation queue */}
      <section className="mt-10">
        <h2 className="font-display text-2xl font-semibold">
          Awaiting review <span className="figure text-muted-foreground">({queue.length})</span>
        </h2>
        {queue.length === 0 && !fetching && (
          <p className="mt-3 text-muted-foreground">The queue is clear — nothing is waiting for review.</p>
        )}
        <ul className="mt-4 space-y-4">
          {queue.map(listing => (
            <div key={listing.id}>
              {listingRow(listing, (
                <>
                  <Button size="sm" disabled={busyKey !== null}
                    onClick={() => void actListing(listing, 'publish')}>
                    <Check className="mr-1.5 h-4 w-4" /> Approve
                  </Button>
                  <Button size="sm" variant="outline" disabled={busyKey !== null}
                    onClick={() => setRejectOpen(rejectOpen === listing.id ? null : listing.id)}>
                    <X className="mr-1.5 h-4 w-4" /> Reject
                  </Button>
                  {!listing.verified ? (
                    <Button size="sm" variant="ghost" disabled={busyKey !== null}
                      onClick={() => void actListing(listing, 'verify')}
                      style={{ display: user.role === 'admin' ? undefined : 'none' }}>
                      <BadgeCheck className="mr-1.5 h-4 w-4" /> Mark verified
                    </Button>
                  ) : (
                    <Button size="sm" variant="ghost" disabled={busyKey !== null}
                      onClick={() => void actListing(listing, 'unverify')}
                      style={{ display: user.role === 'admin' ? undefined : 'none' }}>
                      Remove verified
                    </Button>
                  )}
                </>
              ))}
              {rejectOpen === listing.id && (
                <div className="mt-2 flex gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                  <Input
                    value={rejectReason[listing.id] ?? ''}
                    onChange={e => setRejectReason(prev => ({ ...prev, [listing.id]: e.target.value }))}
                    placeholder="Reason the host will see (required)"
                    className="bg-background"
                  />
                  <Button size="sm" variant="destructive" disabled={busyKey !== null || !(rejectReason[listing.id] ?? '').trim()}
                    onClick={() => void actListing(listing, 'reject')}>
                    Send rejection
                  </Button>
                </div>
              )}
            </div>
          ))}
        </ul>
      </section>

      {/* Published stock */}
      <section className="mt-10">
        <h2 className="font-display text-2xl font-semibold">
          Published <span className="figure text-muted-foreground">({published.length})</span>
        </h2>
        {published.length === 0 && !fetching && (
          <p className="mt-3 text-muted-foreground">No published listings.</p>
        )}
        <ul className="mt-4 space-y-4">
          {published.map(listing => listingRow(listing, (
            <>
              <Button size="sm" variant="outline" disabled={busyKey !== null}
                onClick={() => void actListing(listing, 'suspend')}>
                <Ban className="mr-1.5 h-4 w-4" /> Suspend
              </Button>
              {!listing.verified ? (
                <Button size="sm" variant="ghost" disabled={busyKey !== null}
                  onClick={() => void actListing(listing, 'verify')}
                  style={{ display: user.role === 'admin' ? undefined : 'none' }}>
                  <BadgeCheck className="mr-1.5 h-4 w-4" /> Mark verified
                </Button>
              ) : (
                <Button size="sm" variant="ghost" disabled={busyKey !== null}
                  onClick={() => void actListing(listing, 'unverify')}
                  style={{ display: user.role === 'admin' ? undefined : 'none' }}>
                  Remove verified
                </Button>
              )}
            </>
          )))}
        </ul>
      </section>

      {/* Suspended stock */}
      <section className="mt-10">
        <h2 className="font-display text-2xl font-semibold">
          Suspended <span className="figure text-muted-foreground">({suspended.length})</span>
        </h2>
        {suspended.length === 0 && !fetching && (
          <p className="mt-3 text-muted-foreground">Nothing is suspended.</p>
        )}
        <ul className="mt-4 space-y-4">
          {suspended.map(listing => listingRow(listing, (
            <Button size="sm" variant="outline" disabled={busyKey !== null}
              onClick={() => void actListing(listing, 'release')}>
              <RotateCcw className="mr-1.5 h-4 w-4" /> Release to draft
            </Button>
          )))}
        </ul>
      </section>

      {/* Reports queue */}
      <section className="mt-10">
        <h2 className="font-display text-2xl font-semibold">
          Open reports <span className="figure text-muted-foreground">({reports.length})</span>
        </h2>
        {reports.length === 0 && !fetching && (
          <p className="mt-3 text-muted-foreground">No open reports.</p>
        )}
        <ul className="mt-4 space-y-4">
          {reports.map(report => (
            <li key={report.id} className="rounded-lg border border-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-medium">
                    <Flag className="h-4 w-4 text-destructive" />
                    {report.reason}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Target: {report.targetType} <span className="figure">{report.targetId}</span>
                    {report.createdAt && ` · filed ${report.createdAt.toLocaleDateString('en-IN')}`}
                  </p>
                  {report.details && (
                    <p className="mt-1.5 max-w-prose text-sm">{report.details}</p>
                  )}
                  {report.snapshot && (
                    <p className="mt-1.5 max-w-prose text-xs text-muted-foreground">
                      Snapshot: {Object.entries(report.snapshot)
                        .map(([k, v]) => `${k}: ${String(v)}`)
                        .join(' · ')}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {report.targetType === 'listing' && (
                    <Button size="sm" variant="destructive" disabled={busyKey !== null}
                      onClick={() => void actReport(report, 'actioned', true)}>
                      <Ban className="mr-1.5 h-4 w-4" /> Suspend listing & close
                    </Button>
                  )}
                  {report.targetType === 'user' && user.role === 'admin' && (
                    <Button size="sm" variant="destructive" disabled={busyKey !== null}
                      onClick={() => void actSuspendUser(report.targetId, report)}>
                      <Ban className="mr-1.5 h-4 w-4" /> Suspend user & close
                    </Button>
                  )}
                  <Button size="sm" disabled={busyKey !== null}
                    onClick={() => void actReport(report, 'actioned', false)}>
                    <Check className="mr-1.5 h-4 w-4" /> Mark actioned
                  </Button>
                  <Button size="sm" variant="outline" disabled={busyKey !== null}
                    onClick={() => void actReport(report, 'dismissed', false)}>
                    Dismiss
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Host verification queue (Phase 4). Approving badges the host —
          admin-only; moderators may reject with a reason. The queue
          record carries the ID type only; the last-4 stays in the
          host's private subdoc, readable by admins from the database. */}
      <section className="mt-10">
        <h2 className="font-display text-2xl font-semibold">
          Host verification <span className="figure text-muted-foreground">({verifications.length})</span>
        </h2>
        {verifications.length === 0 && !fetching && (
          <p className="mt-3 text-muted-foreground">No verification requests waiting.</p>
        )}
        <ul className="mt-4 space-y-4">
          {verifications.map(req => (
            <li key={req.uid} className="rounded-lg border border-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{req.hostName}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    ID type: {req.idType} · UID <span className="figure">{req.uid}</span>
                    {req.createdAt && ` · filed ${req.createdAt.toLocaleDateString('en-IN')}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={verifyRejectReason[req.uid] ?? ''}
                    onChange={e => setVerifyRejectReason(prev => ({ ...prev, [req.uid]: e.target.value }))}
                    placeholder="Rejection reason (required to reject)"
                    className="w-64 bg-background"
                  />
                  <Button size="sm" variant="outline" disabled={busyKey !== null || !(verifyRejectReason[req.uid] ?? '').trim()}
                    onClick={() => void actVerify(req, 'rejected')}>
                    Reject
                  </Button>
                  {user.role === 'admin' && (
                    <Button size="sm" disabled={busyKey !== null} onClick={() => void actVerify(req, 'approved')}>
                      <BadgeCheck className="mr-1.5 h-4 w-4" /> Approve & badge host
                    </Button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* User actions by UID (admin only). There is no user list by
          design — the UID comes from a report or thread snapshot. */}
      {user.role === 'admin' && (
        <section className="mt-10">
          <h2 className="font-display text-2xl font-semibold">User actions by UID</h2>
          <p className="section-lede mt-2">
            Suspend or reactivate one account by its UID, taken from a report above. Users are
            never listed or browsed here — phone numbers live on those documents.
          </p>
          <div className="mt-4 flex max-w-xl flex-wrap gap-2">
            <Input value={uidAction} onChange={e => setUidAction(e.target.value)}
              placeholder="User UID" className="flex-1 bg-background" />
            <Button variant="destructive" disabled={!uidAction.trim()}
              onClick={() => void actSuspendUser(uidAction)}>
              Suspend
            </Button>
            <Button variant="outline" disabled={!uidAction.trim()}
              onClick={async () => {
                const { error } = await setUserStatusByUid(user, uidAction, 'active');
                toast(error
                  ? { title: 'Reactivate refused', description: error, variant: 'destructive' }
                  : { title: 'User reactivated', description: `UID ${uidAction}` });
              }}>
              Reactivate
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
