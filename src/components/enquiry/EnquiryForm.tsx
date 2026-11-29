"use client";

/**
 * The enquiry form.
 *
 * Live mode: creates (or continues) the Firestore enquiry thread for
 * this listing — deterministic id, listing snapshot, first message —
 * and hands over to /chat. The phone number, if the student adds or
 * changes it here, is saved to their profile document: `users/{uid}`
 * is the only place a number is stored, and it is NOT shared with the
 * host by this form — sharing happens explicitly inside the thread.
 *
 * Demo mode (no Firebase configured): the original localStorage flow,
 * labelled as a demo — the enquiry lands in the demo chat on this
 * device only.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { isFirebaseConfigured } from "@/lib/firebase/config";
import { updateUserProfile } from '@/lib/firebase/auth';
import { createEnquiry } from '@/lib/enquiries';
import { Loader2 } from 'lucide-react';

const enquiryFormSchema = z.object({
  name: z.string().min(2, { message: "Name must be at least 2 characters." }),
  email: z.string().email({ message: "Please enter a valid email address." }).optional().or(z.literal('')),
  phone: z.string().regex(/^\d{10}$/, { message: "Please enter a valid 10-digit phone number." }),
  message: z.string().min(10, { message: "Message must be at least 10 characters." }).max(500, { message: "Message cannot exceed 500 characters." }),
});

type EnquiryFormValues = z.infer<typeof enquiryFormSchema>;

interface EnquiryFormProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  propertyId: string;
  propertyTitle: string;
  propertyPrice?: number;
  propertyPhoto?: string;
  onSuccess: () => void;
}

export default function EnquiryForm({
  isOpen,
  onOpenChange,
  propertyId,
  propertyTitle,
  propertyPrice,
  propertyPhoto,
  onSuccess,
}: EnquiryFormProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const live = isFirebaseConfigured;

  const form = useForm<EnquiryFormValues>({
    resolver: zodResolver(enquiryFormSchema),
    defaultValues: { name: "", email: "", phone: "", message: "" },
    mode: "onChange",
  });

  // Prefill from the account whenever the dialog opens.
  useEffect(() => {
    if (isOpen && user) {
      form.setValue('name', user.displayName ?? '');
      form.setValue('email', user.email ?? '');
      form.setValue('phone', (user.phone ?? '').replace(/\D/g, '').slice(-10));
    }
  }, [isOpen, user, form]);

  async function onSubmit(data: EnquiryFormValues) {
    setIsSubmitting(true);
    try {
      if (!live) {
        // Demo mode — the legacy localStorage hand-off to the demo chat.
        const enquiryDetails = {
          propertyId,
          propertyTitle,
          timestamp: Date.now(),
          senderName: data.name,
          initialMessage: data.message,
        };
        localStorage.setItem(
          `pendingEnquiry_${propertyId}_${enquiryDetails.timestamp}`,
          JSON.stringify(enquiryDetails),
        );
        toast({
          title: "Enquiry sent (demo)",
          description: `Your enquiry about "${propertyTitle}" is in the demo chat on this device.`,
          duration: 5000,
        });
        form.reset();
        onOpenChange(false);
        onSuccess();
        return;
      }

      if (!user) return; // the dialog renders a sign-in prompt instead

      // Keep the profile's phone current — it is the number a later
      // in-thread share will use. A +91 prefix is stored so the rules'
      // length checks and the chat display both read naturally.
      const phone = `+91 ${data.phone}`;
      if (phone !== user.phone || data.name !== user.displayName) {
        const { error } = await updateUserProfile(user, {
          phone,
          displayName: data.name,
        });
        if (error) {
          toast({ title: "Could not save your details", description: error, variant: "destructive" });
          return;
        }
      }

      const { error } = await createEnquiry(
        user,
        { id: propertyId, title: propertyTitle, price: propertyPrice ?? 0, photo: propertyPhoto },
        data.message,
      );
      if (error) {
        toast({ title: "Enquiry not sent", description: error, variant: "destructive" });
        return;
      }
      toast({
        title: "Enquiry sent",
        description: `The host of "${propertyTitle}" can now reply in your messages. Your number stays hidden until you share it in the thread.`,
        duration: 5000,
      });
      form.reset();
      onOpenChange(false);
      onSuccess();
    } catch {
      toast({
        title: "Error",
        description: "Failed to process your enquiry. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px] bg-card border border-border text-card-foreground">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-semibold">
            Enquire about {propertyTitle}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {live
              ? 'Your message opens a private thread with the host. StudentStay never takes money — never pay a token or advance from a chat.'
              : 'Demo mode: this enquiry is stored only in this browser and opens the demo chat.'}
          </DialogDescription>
        </DialogHeader>

        {live && !user ? (
          <div className="py-4 text-center">
            <p className="text-sm text-muted-foreground">
              Enquiries need an account, so hosts can reply to you and your number stays
              under your control.
            </p>
            <Button asChild className="mt-4">
              <Link href="/login">Sign in to enquire</Link>
            </Button>
          </div>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 py-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-foreground">Full Name</FormLabel>
                    <FormControl>
                      <Input placeholder="Enter your name" {...field} className="bg-background" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {!live && (
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-foreground">Email Address</FormLabel>
                      <FormControl>
                        <Input type="email" placeholder="you@example.com" {...field} className="bg-background" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
              {live && user?.email && (
                <p className="text-sm text-muted-foreground">
                  Signed in as <span className="font-medium text-foreground">{user.email}</span>
                  {!user.emailVerified && (
                    <span className="text-destructive"> — verify your email before the host can be reached.</span>
                  )}
                </p>
              )}
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-foreground">Phone Number</FormLabel>
                    <FormControl>
                      <Input type="tel" placeholder="9876543210" {...field} className="bg-background" />
                    </FormControl>
                    <FormMessage />
                    <p className="text-xs text-muted-foreground">
                      Saved to your profile only. The host sees it only if you tap “share my
                      number” inside the chat.
                    </p>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="message"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-foreground">Your Message</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Ask your questions here..."
                        className="resize-none bg-background"
                        rows={4}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter className="gap-2 sm:gap-0">
                <DialogClose asChild>
                  <Button type="button" variant="outline" disabled={isSubmitting} className="border-muted-foreground/50 text-muted-foreground hover:bg-muted/50 hover:text-foreground">
                    Cancel
                  </Button>
                </DialogClose>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {isSubmitting ? 'Submitting...' : 'Submit Enquiry'}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
