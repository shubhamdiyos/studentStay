"use client";

import React, { useEffect, useState } from "react";
import Link from 'next/link';
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BadgeCheck, Building2, Heart, Loader2, Scale, UsersRound } from 'lucide-react';
import { useAuth } from "@/hooks/useAuth";
import { becomeHost, updateUserProfile } from "@/lib/firebase/auth";
import { COMPARE_KEY, FAVORITES_KEY, readIdList } from "@/lib/property-utils";
import { useToast } from "@/hooks/use-toast";

const ROLE_LABELS: Record<string, string> = { student: 'Student', host: 'Host', moderator: 'Moderator', admin: 'Admin' };

export default function ProfilePage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [phone, setPhone] = useState("");
  const [university, setUniversity] = useState("");
  const [programme, setProgramme] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [favouritesCount, setFavouritesCount] = useState(0);
  const [compareCount, setCompareCount] = useState(0);
  const [recentCount, setRecentCount] = useState(0);

  // Contact details read from the account document (users/{uid}).
  useEffect(() => {
    if (!user) return;
    setPhone(user.phone ?? "");
    if (user.university) setUniversity(user.university);
    setProgramme(user.programme ?? "");
  }, [user]);

  const handleSaveDetails = async () => {
    if (!user) {
      toast({ title: "Sign in first", description: "Sign in so your details can be saved to your account." });
      return;
    }
    setIsSaving(true);
    const { error } = await updateUserProfile(user, { phone, university, programme });
    setIsSaving(false);
    if (error) {
      toast({ title: "Could not save", description: error, variant: "destructive" });
    } else {
      toast({ title: "Details saved", description: "Your contact details are saved on your account." });
    }
  };

  const handleBecomeHost = async () => {
    if (!user) return;
    setIsUpgrading(true);
    const { error } = await becomeHost(user);
    setIsUpgrading(false);
    if (error) {
      toast({ title: "Upgrade failed", description: error, variant: "destructive" });
    } else {
      toast({
        title: "You are a host now",
        description: "Your role is now Host. The dashboard for listing your place arrives in the next phase.",
      });
    }
  };

  useEffect(() => {
    const sync = () => {
      setFavouritesCount(readIdList(FAVORITES_KEY).length);
      setCompareCount(readIdList(COMPARE_KEY).length);
      try {
        const raw = localStorage.getItem('recentlyViewed');
        setRecentCount(raw ? (JSON.parse(raw) as string[]).length : 0);
      } catch { setRecentCount(0); }
    };
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const initials = (user?.displayName ?? 'Student')
    .split(' ')
    .map(n => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const activity: Array<{ label: string; value: number; href: string }> = [
    { label: 'Favourite stays', value: favouritesCount, href: '/favorites' },
    { label: 'In compare tray', value: compareCount, href: '/compare' },
    { label: 'Recently viewed', value: recentCount, href: '/' },
  ];

  return (
    <div className="container mx-auto px-4 py-10 md:py-14">
      <h1 className="section-title">Your profile</h1>
      <p className="section-lede mt-2">
        Who you are on StudentStay, and what you have been looking at.
      </p>

      <div className="mt-9 grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          {/* Identity */}
          <Card>
            <CardContent className="p-6">
              <div className="flex flex-wrap items-center gap-5">
                <Avatar className="h-20 w-20 border border-border">
                  <AvatarImage src={user?.photoURL || undefined} alt="Your avatar" />
                  <AvatarFallback className="bg-secondary font-display text-xl font-semibold text-secondary-foreground">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <h2 className="font-display text-2xl font-semibold">
                    {user?.displayName || "Guest student"}
                  </h2>
                  <p className="text-muted-foreground">{university}</p>
                  <p className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-primary">
                    <BadgeCheck className="h-4 w-4" />
                    {user ? `Signed in · ${ROLE_LABELS[user.role] ?? 'Student'}` : 'Browsing as guest'}
                  </p>
                  {user?.isDemo && (
                    <p className="mt-2 inline-block rounded-md border border-dashed border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">
                      Demo mode — this account is stored only in this browser.
                    </p>
                  )}
                </div>
              </div>
              <dl className="mt-6 grid grid-cols-3 gap-3">
                {activity.map(item => (
                  <Link
                    key={item.label}
                    href={item.href}
                    className="rounded-lg border border-border bg-background px-4 py-3 transition-colors hover:border-primary"
                  >
                    <dd className="figure text-2xl font-semibold">{item.value}</dd>
                    <dt className="mt-0.5 text-xs text-muted-foreground">{item.label}</dt>
                  </Link>
                ))}
              </dl>
            </CardContent>
          </Card>

          {/* Contact details */}
          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl">Contact details</CardTitle>
              <CardDescription>Hosts see these when you send an enquiry.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" value={user?.email || ""} placeholder="Sign in to see your email" readOnly className="bg-background" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 …" className="bg-background" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="university">University</Label>
                <Input id="university" type="text" value={university} onChange={e => setUniversity(e.target.value)} placeholder="Your university" className="bg-background" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="programme">Programme</Label>
                <Input id="programme" type="text" value={programme} onChange={e => setProgramme(e.target.value)} placeholder="MCA, Computer Science" className="bg-background" />
              </div>
              <Button onClick={() => void handleSaveDetails()} disabled={isSaving}>
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Update details
              </Button>
            </CardContent>
          </Card>

          {/* Hosting */}
          {user && user.role === 'student' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 font-display text-xl">
                  <Building2 className="h-5 w-5 text-primary" /> List a place near campus?
                </CardTitle>
                <CardDescription>
                  Become a host to list rooms, PGs and flats. The upgrade is instant; every listing still passes
                  review before it goes public.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button onClick={() => void handleBecomeHost()} disabled={isUpgrading}>
                  {isUpgrading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Become a host
                </Button>
              </CardContent>
            </Card>
          )}
          {user && user.role !== 'student' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 font-display text-xl">
                  <Building2 className="h-5 w-5 text-primary" /> Hosting
                </CardTitle>
                <CardDescription>
                  This account can host listings. The host dashboard — creating and editing listings — arrives in
                  the next phase of the build.
                </CardDescription>
              </CardHeader>
            </Card>
          )}
        </div>

        {/* Roommate preferences pointer */}
        <div className="space-y-6">
          <Card className="bg-primary text-primary-foreground">
            <CardContent className="p-6">
              <UsersRound className="h-8 w-8" />
              <h2 className="mt-3 font-display text-2xl font-semibold">Roommate preferences</h2>
              <p className="mt-2 text-sm leading-relaxed text-primary-foreground/85">
                Your compatibility scores are calculated from six answers —
                budget, sleep, food, study habits, cleanliness and guests.
                Retake the quiz any time your plans change.
              </p>
              <Button asChild className="mt-5 bg-accent font-semibold text-accent-foreground hover:bg-accent/90">
                <Link href="/roommates">Take the roommate quiz</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-6">
              <Link href="/favorites" className="flex items-center gap-3 font-medium transition-colors hover:text-primary">
                <Heart className="h-5 w-5 text-primary" /> Your favourite stays
              </Link>
              <Link href="/compare" className="flex items-center gap-3 font-medium transition-colors hover:text-primary">
                <Scale className="h-5 w-5 text-primary" /> Compare tray
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
