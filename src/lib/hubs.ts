/**
 * Hub registry — the geography model (Phase 4, global by design).
 *
 * Hierarchy: country → city → hub (a campus or a residential cluster
 * students actually search by). A hub is DATA, not code: adding a hub
 * in another country is a new entry here (or, later, a Firestore
 * document read into the same shape) — no component changes. Every
 * region label, currency and locale the UI shows comes from this
 * record; components must not hardcode country/city names.
 *
 * India is the launch market: the first hubs are Delhi NCR campuses
 * and clusters, all country IN / INR / en-IN / Asia/Kolkata.
 */

export interface Hub {
  slug: string;
  name: string;
  city: string;
  country: string;
  countryCode: string; // ISO 3166-1 alpha-2
  currency: string; // ISO 4217
  locale: string; // BCP 47, for Intl.NumberFormat / dates
  centre: { lat: number; lng: number };
  timezone: string; // IANA
  /** Neighbourhood / area names that belong to this hub — used for
   *  area suggestions and for mapping seed listings onto the hub. */
  nearbyAreas: string[];
  /** The everyday word for rapid transit here ('metro' in India).
   *  UI copy prefers this when present, else says 'transit'. */
  transitLabel?: string;
}

export const HUBS: Hub[] = [
  {
    slug: 'sharda-greater-noida',
    name: 'Sharda University',
    city: 'Greater Noida',
    country: 'India',
    countryCode: 'IN',
    currency: 'INR',
    locale: 'en-IN',
    centre: { lat: 28.4733, lng: 77.4822 },
    timezone: 'Asia/Kolkata',
    nearbyAreas: [
      'Knowledge Park I', 'Knowledge Park II', 'Knowledge Park III',
      'Alpha I', 'Alpha II', 'Beta I', 'Beta II', 'Gamma I', 'Gamma II',
      'Delta I', 'Delta II', 'Omega I', 'Omega II', 'Pari Chowk',
      'Jagat Farm', 'Kasna', 'Swarn Nagri', 'Chi IV', 'Sector 150',
    ],
    transitLabel: 'metro',
  },
  {
    slug: 'amity-noida',
    name: 'Amity University Noida',
    city: 'Noida',
    country: 'India',
    countryCode: 'IN',
    currency: 'INR',
    locale: 'en-IN',
    centre: { lat: 28.5449, lng: 77.332 },
    timezone: 'Asia/Kolkata',
    nearbyAreas: ['Sector 125', 'Sector 126', 'Sector 62', 'Sector 18', 'Sector 44', 'Sector 128'],
    transitLabel: 'metro',
  },
  {
    slug: 'du-north-campus',
    name: 'Delhi University North Campus',
    city: 'Delhi',
    country: 'India',
    countryCode: 'IN',
    currency: 'INR',
    locale: 'en-IN',
    centre: { lat: 28.689, lng: 77.21 },
    timezone: 'Asia/Kolkata',
    nearbyAreas: ['Kamla Nagar', 'Vijay Nagar', 'Hudson Lane', 'GTB Nagar', 'Model Town', 'Civil Lines'],
    transitLabel: 'metro',
  },
  {
    slug: 'galgotias-greater-noida',
    name: 'Galgotias University',
    city: 'Greater Noida',
    country: 'India',
    countryCode: 'IN',
    currency: 'INR',
    locale: 'en-IN',
    centre: { lat: 28.367, lng: 77.541 },
    timezone: 'Asia/Kolkata',
    nearbyAreas: ['Sector 17A', 'Dankaur', 'Pari Chowk', 'Knowledge Park II'],
    transitLabel: 'metro',
  },
  {
    slug: 'bennett-greater-noida',
    name: 'Bennett University',
    city: 'Greater Noida',
    country: 'India',
    countryCode: 'IN',
    currency: 'INR',
    locale: 'en-IN',
    centre: { lat: 28.4495, lng: 77.585 },
    timezone: 'Asia/Kolkata',
    nearbyAreas: ['TechZone II', 'Ecotech', 'Pari Chowk', 'Knowledge Park I'],
    transitLabel: 'metro',
  },
  {
    slug: 'jnu-south-delhi',
    name: 'JNU / South Delhi',
    city: 'Delhi',
    country: 'India',
    countryCode: 'IN',
    currency: 'INR',
    locale: 'en-IN',
    centre: { lat: 28.5402, lng: 77.1673 },
    timezone: 'Asia/Kolkata',
    nearbyAreas: ['Munirka', 'Ber Sarai', 'RK Puram', 'Hauz Khas', 'IIT Delhi', 'Vasant Kunj'],
    transitLabel: 'metro',
  },
  {
    slug: 'gurugram-sectors',
    name: 'Gurugram Sectors',
    city: 'Gurugram',
    country: 'India',
    countryCode: 'IN',
    currency: 'INR',
    locale: 'en-IN',
    centre: { lat: 28.4595, lng: 77.0726 },
    timezone: 'Asia/Kolkata',
    nearbyAreas: ['Sector 29', 'Sector 44', 'Sector 54', 'MG Road', 'DLF Phase 3', 'Sikanderpur'],
    transitLabel: 'metro',
  },
];

export const DEFAULT_HUB_SLUG = 'sharda-greater-noida';

export function getHub(slug: string | undefined | null): Hub {
  return HUBS.find(h => h.slug === slug) ?? HUBS[0];
}

export function hubBySlug(slug: string): Hub | undefined {
  return HUBS.find(h => h.slug === slug);
}

/** Which hub an area name belongs to (first match wins; the Sharda
 *  hub's areas are the seed dataset's neighbourhoods). */
export function hubForArea(area: string | undefined | null): Hub {
  if (area) {
    const a = area.trim().toLowerCase();
    const match = HUBS.find(h => h.nearbyAreas.some(n => n.toLowerCase() === a));
    if (match) return match;
  }
  return HUBS[0];
}

/** Region label for UI chrome — always from data, e.g. "Greater Noida, India". */
export function hubRegionLabel(hub: Hub): string {
  return `${hub.city},\u00A0${hub.country}`;
}
