"use client";

import type { User } from '@/lib/firebase/auth';
import { createContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthChanged } from '@/lib/firebase/auth';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { syncFavouritesOnSignIn } from '@/lib/favourites';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  isInitialized: boolean; // true once the initial auth check has completed
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider = ({ children }: AuthProviderProps) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    // The listener yields the merged profile (auth user + Firestore role
    // document) in live mode, or the local demo session in demo mode.
    const unsubscribe = onAuthChanged((currentUser: User | null) => {
      // Phase 4: favourites live on the account in live mode — merge
      // the device list up on sign-in (localStorage stays the cache).
      if (currentUser && isFirebaseConfigured && !currentUser.isDemo) {
        void syncFavouritesOnSignIn(currentUser.uid);
      }
      setUser(currentUser);
      setLoading(false);
      setIsInitialized(true);
      // Maintain the `ss-session` presence cookie that middleware uses
      // as a UX gate for /host, /admin, /profile and /chat
      // (src/middleware.ts). The cookie carries NO authority — it only
      // tells the edge "someone is signed in here"; Firestore rules
      // authorise every actual read and write.
      try {
        document.cookie = currentUser
          ? 'ss-session=1; path=/; max-age=86400; samesite=lax'
          : 'ss-session=; path=/; max-age=0; samesite=lax';
      } catch {
        /* non-browser context — the gate simply stays closed */
      }
    });

    return () => unsubscribe();
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, isInitialized }}>
      {children}
    </AuthContext.Provider>
  );
};
