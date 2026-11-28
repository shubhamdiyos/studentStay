"use client";

import type { User } from '@/lib/firebase/auth';
import { createContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthChanged } from '@/lib/firebase/auth';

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
      setUser(currentUser);
      setLoading(false);
      setIsInitialized(true);
    });

    return () => unsubscribe();
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, isInitialized }}>
      {children}
    </AuthContext.Provider>
  );
};
