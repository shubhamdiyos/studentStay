"use client";

/**
 * Chat — Firestore threads in live mode, the labelled local demo
 * otherwise. Threads are enquiry threads (one per student + listing);
 * both sides see the same component, with the counterparty resolved
 * from the viewer's role in the thread.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import {
  fetchListingAddress,
  markEnquiryRead,
  sendMessage,
  setEnquiryStatus,
  sharePhoneInThread,
  subscribeMessages,
  subscribeMyEnquiries,
  type ChatMessage,
  type Enquiry,
} from '@/lib/enquiries';
import { formatINR } from '@/lib/property-utils';
import { isBlockedByMe, setBlock, whatsAppLink } from '@/lib/blocks';
import { submitReport } from '@/lib/reports';
import { cn } from '@/lib/utils';
import {
  Ban,
  Flag,
  Lock,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  Send,
  ShieldAlert,
} from 'lucide-react';
import DemoChatInterface from './DemoChatInterface';

export default function ChatInterface() {
  return isFirebaseConfigured ? <LiveChatInterface /> : <DemoChatInterface />;
}

function LiveChatInterface() {
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [address, setAddress] = useState<{ addressLine: string; landmarkNotes?: string } | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  const active = useMemo(
    () => enquiries.find(e => e.id === activeId) ?? enquiries[0] ?? null,
    [enquiries, activeId],
  );

  useEffect(() => {
    if (!user) return;
    return subscribeMyEnquiries(user, setEnquiries);
  }, [user]);

  useEffect(() => {
    if (!active) {
      setMessages([]);
      return;
    }
    return subscribeMessages(active.id, setMessages);
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear my unread flag when I open a thread.
  useEffect(() => {
    if (user && active) void markEnquiryRead(user, active);
  }, [user, active?.id, active?.studentUnread, active?.hostUnread]); // eslint-disable-line react-hooks/exhaustive-deps

  // The precise address unlocks for a participant once the enquiry is
  // open/responded (the rules gate the read itself).
  useEffect(() => {
    let live = true;
    setAddress(null);
    if (active && user && user.uid === active.studentId && active.status !== 'closed' && active.status !== 'spam') {
      void fetchListingAddress(active.listingId).then(result => {
        if (live) setAddress(result);
      });
    }
    return () => {
      live = false;
    };
  }, [active?.id, active?.status, user]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (scrollAreaRef.current) {
      const viewport = scrollAreaRef.current.querySelector(
        'div[data-radix-scroll-area-viewport]',
      ) as HTMLDivElement | null;
      if (viewport) viewport.scrollTop = viewport.scrollHeight;
    }
  }, [messages, active?.id]);

  if (loading) {
    return (
      <p className="py-10 text-center font-display text-xl italic text-muted-foreground">
        Loading your messages…
      </p>
    );
  }

  if (!user) {
    return (
      <div className="rounded-lg border border-border bg-card px-6 py-14 text-center">
        <MessageSquare className="mx-auto h-10 w-10 text-primary/40" />
        <p className="mt-4 font-display text-2xl font-semibold">Sign in to see your messages</p>
        <p className="mx-auto mt-2 max-w-md text-muted-foreground">
          Enquiries you send from a listing, and replies from hosts, live here — tied to your
          account, not to this browser.
        </p>
        <Button asChild className="mt-6">
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    );
  }

  const isStudentSide = active ? user.uid === active.studentId : true;
  const counterpartyName = active
    ? isStudentSide
      ? active.hostName ?? 'Host'
      : active.studentName ?? 'Student'
    : '';
  const myUnread = (e: Enquiry) => (user.uid === e.studentId ? e.studentUnread : e.hostUnread);

  const myShare = messages.find(m => m.kind === 'system' && m.systemKind === 'phone_share' && m.senderId === user.uid);
  const theirShare = messages.find(m => m.kind === 'system' && m.systemKind === 'phone_share' && m.senderId !== user.uid);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !draft.trim() || sending) return;
    setSending(true);
    const { error } = await sendMessage(user, active, draft);
    setSending(false);
    if (error) {
      toast({ title: 'Message not sent', description: error, variant: 'destructive' });
    } else {
      setDraft('');
    }
  };

  const handleSharePhone = async () => {
    if (!active) return;
    const { error } = await sharePhoneInThread(user, active);
    if (error) {
      toast({ title: 'Could not share', description: error, variant: 'destructive' });
    } else {
      toast({ title: 'Number shared', description: 'Your number is now visible inside this thread only.' });
    }
  };

  const counterpartyUid = active ? (isStudentSide ? active.hostId : active.studentId) : '';
  const [iBlockedThem, setIBlockedThem] = useState(false);
  useEffect(() => {
    if (!counterpartyUid) { setIBlockedThem(false); return; }
    void isBlockedByMe(user.uid, counterpartyUid).then(setIBlockedThem);
  }, [user.uid, counterpartyUid]);

  const handleBlockToggle = async () => {
    if (!active) return;
    const { error } = await setBlock(user.uid, counterpartyUid, !iBlockedThem);
    if (error) {
      toast({ title: 'Block not updated', description: error, variant: 'destructive' });
    } else {
      setIBlockedThem(!iBlockedThem);
      toast({
        title: iBlockedThem ? 'Unblocked' : 'Blocked',
        description: iBlockedThem
          ? 'They can message in this thread again.'
          : 'Their messages in this thread are now refused by the platform rules.',
      });
    }
  };

  const handleReportUser = async () => {
    if (!active) return;
    const { error } = await submitReport(user, {
      targetType: 'user',
      targetId: counterpartyUid,
      reason: 'Other',
      details: 'Reported from the chat thread by the other participant.',
      snapshot: {
        title: `${counterpartyName} (${isStudentSide ? 'host' : 'student'})`,
        listingTitle: active.listingSnapshot.title,
        threadId: active.id,
      },
    });
    toast(error
      ? { title: 'Report not sent', description: error, variant: 'destructive' }
      : { title: 'Report sent', description: 'Our team will review this user. Blocking also stops their messages immediately.' });
  };

  const handleStatus = async (status: 'closed' | 'open' | 'spam') => {
    if (!active) return;
    const { error } = await setEnquiryStatus(active, status);
    if (error) {
      toast({ title: 'Change refused', description: error, variant: 'destructive' });
    }
  };

  return (
    <div className="flex h-[calc(100vh-12rem)] min-h-[500px] overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-sm">
      {/* Thread list */}
      <div className="flex w-1/3 flex-col border-r border-border bg-background">
        <ScrollArea className="flex-1">
          {enquiries.length === 0 && (
            <div className="p-5 text-center text-sm text-muted-foreground">
              No threads yet. Send an enquiry from any listing and it will appear here — hosts
              see enquiries on their own listings in this same list.
            </div>
          )}
          {enquiries.map(enquiry => {
            const unread = myUnread(enquiry);
            const mine = user.uid === enquiry.studentId;
            return (
              <button
                key={enquiry.id}
                className={cn(
                  'flex w-full items-center border-b border-border/40 p-4 text-left transition-colors hover:bg-muted/50',
                  active?.id === enquiry.id ? 'bg-primary/10' : '',
                )}
                onClick={() => setActiveId(enquiry.id)}
              >
                <Avatar className="mr-3 h-10 w-10 flex-shrink-0 border-2 border-border">
                  <AvatarFallback className="bg-muted text-muted-foreground">
                    {(mine ? enquiry.hostName : enquiry.studentName)?.substring(0, 1).toUpperCase() ?? 'S'}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-medium">{enquiry.listingSnapshot.title}</h3>
                  <p className="truncate text-xs text-muted-foreground">
                    {mine ? enquiry.hostName ?? 'Host' : enquiry.studentName ?? 'Student'} ·{' '}
                    {enquiry.lastMessagePreview ?? 'Enquiry started'}
                  </p>
                </div>
                {enquiry.status === 'spam' && (
                  <Badge variant="destructive" className="ml-2 flex-shrink-0">Spam</Badge>
                )}
                {enquiry.status === 'closed' && (
                  <Badge variant="secondary" className="ml-2 flex-shrink-0">Closed</Badge>
                )}
                {unread > 0 && (
                  <Badge className="ml-2 flex h-5 w-5 flex-shrink-0 items-center justify-center p-0 text-xs">
                    {unread}
                  </Badge>
                )}
              </button>
            );
          })}
        </ScrollArea>
      </div>

      {/* Thread view */}
      <div className="flex flex-1 flex-col bg-background">
        {active ? (
          <>
            <div className="border-b border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-semibold">
                    <Link href={`/property/${active.listingId}`} className="hover:text-primary hover:underline">
                      {active.listingSnapshot.title}
                    </Link>
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {formatINR(active.listingSnapshot.price)}/mo as listed when you enquired ·
                    with {counterpartyName} ({isStudentSide ? 'host' : 'student'})
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!myShare && (
                    <Button size="sm" variant="outline" onClick={() => void handleSharePhone()}>
                      <Phone className="mr-1.5 h-4 w-4" /> Share my number
                    </Button>
                  )}
                  {theirShare?.phone && (
                    <Button size="sm" variant="outline" asChild>
                      <a href={whatsAppLink(theirShare.phone, active.listingSnapshot.title)} target="_blank" rel="noopener noreferrer">
                        <MessageCircle className="mr-1.5 h-4 w-4" /> Continue on WhatsApp
                      </a>
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive"
                    onClick={() => void handleBlockToggle()}>
                    <Ban className="mr-1.5 h-4 w-4" /> {iBlockedThem ? 'Unblock' : 'Block'}
                  </Button>
                  <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive"
                    onClick={() => void handleReportUser()}>
                    <Flag className="mr-1.5 h-4 w-4" /> Report user
                  </Button>
                  {active.status !== 'spam' && active.status !== 'closed' && (
                    <Button size="sm" variant="ghost" onClick={() => void handleStatus('closed')}>
                      Close thread
                    </Button>
                  )}
                  {active.status === 'closed' && (
                    <Button size="sm" variant="ghost" onClick={() => void handleStatus('open')}>
                      Reopen
                    </Button>
                  )}
                  {!isStudentSide && active.status !== 'spam' && (
                    <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive"
                      onClick={() => void handleStatus('spam')}>
                      <Flag className="mr-1.5 h-4 w-4" /> Mark as spam
                    </Button>
                  )}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" />
                  {theirShare
                    ? <span className="figure font-semibold text-foreground">{theirShare.phone}</span>
                    : 'Their number stays hidden until they share it in this thread.'}
                </span>
                {myShare && (
                  <span className="flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5" /> You shared your number in this thread.
                  </span>
                )}
                {address && (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" />
                    {address.addressLine}
                    {address.landmarkNotes && ` — ${address.landmarkNotes}`}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-start gap-2.5 border-b border-border bg-accent/10 px-4 py-2.5 text-xs text-foreground">
              <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0 text-accent-foreground" />
              <p>
                StudentStay never takes money. Never pay a token, advance or “booking amount”
                to anyone from a chat — a real host will never ask for one here. Report anyone
                who does, from the listing page.
              </p>
            </div>

            <ScrollArea className="flex-1 space-y-4 bg-background p-4" ref={scrollAreaRef}>
              {messages.length === 0 && (
                <div className="p-4 text-center text-sm text-muted-foreground">No messages yet.</div>
              )}
              {messages.map(msg => {
                if (msg.kind === 'system') {
                  return (
                    <div key={msg.id} className="py-1 text-center">
                      <span className="inline-block rounded-full bg-muted px-3.5 py-1.5 text-xs italic text-muted-foreground">
                        {msg.systemKind === 'phone_share' && msg.phone
                          ? `${msg.text} ${msg.phone}`
                          : msg.text}
                      </span>
                    </div>
                  );
                }
                const isOwn = msg.senderId === user.uid;
                return (
                  <div key={msg.id} className={cn('flex', isOwn ? 'justify-end' : 'justify-start')}>
                    <div
                      className={cn(
                        'max-w-xs break-words rounded-xl p-3 text-sm shadow-sm lg:max-w-md',
                        isOwn
                          ? 'bg-primary text-primary-foreground'
                          : 'border border-border bg-card text-foreground',
                      )}
                    >
                      <p>{msg.text}</p>
                      {msg.createdAt && (
                        <p className={cn('mt-1.5 text-xs opacity-70', isOwn ? 'text-right' : 'text-left')}>
                          {msg.createdAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </ScrollArea>

            {active.status === 'spam' ? (
              <p className="border-t border-border bg-card p-4 text-center text-sm text-muted-foreground">
                This thread is marked as spam and is closed to new messages.
              </p>
            ) : (
              <form onSubmit={handleSend} className="border-t border-border bg-card p-4">
                {active.status === 'closed' && (
                  <p className="pb-2 text-xs text-muted-foreground">
                    This thread is closed — sending a message reopens it.
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <Input
                    value={draft}
                    onChange={e => setDraft(e.target.value)}
                    placeholder="Type your message…"
                    className="flex-1 bg-background"
                    aria-label="Chat message input"
                    maxLength={2000}
                  />
                  <Button type="submit" size="icon" aria-label="Send message" disabled={sending || !draft.trim()}
                    className="bg-accent text-accent-foreground hover:bg-accent/90">
                    <Send className="h-5 w-5" />
                  </Button>
                </div>
              </form>
            )}
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-4 text-center text-muted-foreground">
            <MessageSquare className="mb-4 h-16 w-16 text-primary/30" />
            <p className="text-lg font-semibold text-foreground">Select a thread</p>
            <p className="text-sm">Choose a conversation, or start an enquiry from a listing.</p>
          </div>
        )}
      </div>
    </div>
  );
}
