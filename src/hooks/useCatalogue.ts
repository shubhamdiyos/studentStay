"use client";

import { useEffect, useState } from 'react';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { getCatalogue } from '@/lib/listings';
import { mockProperties } from '@/lib/mock-data';
import type { Property } from '@/lib/types';

/**
 * The catalogue for client components.
 *
 * Demo mode: the seed dataset is returned synchronously with
 * `loading: false`, so pages render exactly as they did before the
 * backend existed. Live mode: the catalogue starts empty with
 * `loading: true` and swaps in when `/api/catalogue` resolves (the
 * service falls back to the seed dataset on any failure, so `loading`
 * always settles).
 */
export function useCatalogue(): { properties: Property[]; loading: boolean } {
  const [state, setState] = useState<{ properties: Property[]; loading: boolean }>(() =>
    isFirebaseConfigured
      ? { properties: [], loading: true }
      : { properties: mockProperties, loading: false },
  );

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    let live = true;
    void getCatalogue().then(properties => {
      if (live) setState({ properties, loading: false });
    });
    return () => {
      live = false;
    };
  }, []);

  return state;
}
