
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form"; // Import Form components
import { Mail, Lock, Building2, Loader2 } from 'lucide-react';
import Link from "next/link";
import { resetPassword, signInWithEmail, signInWithGoogle } from "@/lib/firebase/auth";
import { isFirebaseConfigured } from "@/lib/firebase/config";
import { useToast } from "@/hooks/use-toast";

// Placeholder icons for Google
const GoogleIcon = () => (
   <svg className="mr-2 h-5 w-5" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M21.35 11.1H12.18V13.83H18.69C18.36 17.64 15.19 19.27 12.19 19.27C8.36 19.27 5.03 16.42 5.03 12.5C5.03 8.58 8.36 5.73 12.19 5.73C14.02 5.73 15.64 6.34 16.9 7.38L19.37 5.05C17.33 3.07 14.86 2 12.19 2C6.42 2 2.03 6.8 2.03 12.5C2.03 18.2 6.42 23 12.19 23C17.6 23 21.5 18.88 21.5 12.91C21.5 12.19 21.45 11.63 21.35 11.1Z"/></svg>
);


const loginFormSchema = z.object({
  email: z.string().email({ message: "Please enter a valid email." }),
  password: z.string().min(6, { message: "Password must be at least 6 characters." }),
});

type LoginFormValues = z.infer<typeof loginFormSchema>;

export default function LoginForm() {
  const router = useRouter();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [isSocialLoading, setIsSocialLoading] = useState<null | 'google'>(null);


  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const handleForgotPassword = async () => {
    const email = form.getValues("email").trim();
    const { error } = await resetPassword(email);
    if (error) {
      toast({ title: "Password reset", description: error, variant: "destructive" });
    } else {
      toast({
        title: "Check your inbox",
        description: "If an account exists for that email, a password reset link is on its way.",
      });
    }
  };

  const onSubmit = async (data: LoginFormValues) => {
    setIsLoading(true);
    const { user, error } = await signInWithEmail(data.email, data.password);
    setIsLoading(false);

    if (error) {
      // Display the error message directly from the mock function result
      toast({
        title: "Login Failed",
        description: error, // Use the error message from the mock auth function
        variant: "destructive",
      });
    } else if (user) {
      toast({
        title: "Login Successful",
        description: `Welcome back, ${user.displayName || user.email}!`,
      });
      router.push("/"); // Redirect to homepage or dashboard
      router.refresh(); // Force refresh to update potentially cached Navbar state
    }
  };

  const handleSocialLogin = async (provider: 'google') => {
    setIsSocialLoading(provider);
    let result;
    if (provider === 'google') {
      result = await signInWithGoogle();
    }
    setIsSocialLoading(null);

    if (result?.error) {
        toast({
            title: `${provider.charAt(0).toUpperCase() + provider.slice(1)} Login Failed`,
            description: result.error,
            variant: "destructive",
        });
    } else if (result?.user) {
       toast({
        title: "Login Successful",
        description: `Welcome, ${result.user.displayName || result.user.email}!`,
      });
      router.push("/");
      router.refresh(); // Force refresh to update potentially cached Navbar state
    }
  };


  return (
    <Card className="w-full bg-card border border-border shadow-[0_1px_2px_hsl(var(--foreground)/0.06),0_16px_36px_-16px_hsl(var(--foreground)/0.28)]">
      <CardHeader className="text-center pt-8 pb-4">
        <div className="inline-flex mx-auto mb-4 p-3 bg-primary rounded-lg">
            <Building2 className="h-8 w-8 text-primary-foreground" />
        </div>
        <CardTitle className="font-display text-3xl font-semibold text-foreground">
           Welcome back
         </CardTitle>
        <CardDescription className="text-muted-foreground text-sm">Sign in to access your StudentStay account.</CardDescription>
        {!isFirebaseConfigured && (
          <p className="mx-auto mt-3 max-w-xs rounded-md border border-dashed border-border bg-background px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">Demo mode.</span>{" "}
            No Firebase project is configured, so accounts are stored only in this browser.
          </p>
        )}
      </CardHeader>
      <CardContent className="px-6 pb-6">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <Label htmlFor="email-login" className="text-foreground">Email Address</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                    <Input id="email-login" type="email" placeholder="you@example.com" {...field} className="pl-10 bg-background" />
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <Label htmlFor="password-login">Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                    <Input id="password-login" type="password" placeholder="••••••••" {...field} className="pl-10 bg-background" />
                  </div>
                  <FormMessage />
                   <div className="text-right">
                    <button type="button" onClick={() => void handleForgotPassword()} className="text-sm text-primary hover:text-primary/80 transition-colors">Forgot password?</button>
                  </div>
                </FormItem>
              )}
            />
            <Button type="submit" className="w-full text-base py-3" disabled={isLoading}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Sign In
            </Button>
          </form>
        </Form>
        <div className="relative my-6">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border/50" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-card px-2 text-muted-foreground">
              Or sign in with
            </span>
          </div>
        </div>
        <div className="space-y-3">
          <Button variant="outline" className="w-full text-base py-3 border-border/70 text-foreground hover:bg-muted/50 hover:border-border" onClick={() => handleSocialLogin('google')} disabled={isSocialLoading === 'google' || isLoading}>
            {isSocialLoading === 'google' ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <GoogleIcon />}
            Sign in with Google
          </Button>
        </div>
      </CardContent>
      <CardFooter className="justify-center pb-8 pt-4">
        <p className="text-sm text-muted-foreground">
           Don&apos;t have an account? <Link href="/signup" className="font-semibold text-primary hover:text-primary/80 transition-colors">Sign up</Link>
        </p>
      </CardFooter>
    </Card>
  );
}
