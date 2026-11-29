/**
 * Transit stations, per hub (Phase 4).
 *
 * "Metro" is one mode of transit, not the model: each station carries
 * its mode (metro / rail / brt) and line, and belongs to a hub by slug.
 * UI copy says "Nearest transit" generically, or the hub's everyday
 * word (hub.transitLabel, e.g. 'metro') when speaking about a hub.
 *
 * Coordinates are the well-known station locations for the Delhi Metro
 * / Rapid Metro / Noida Metro networks serving the launch hubs.
 * Distances are computed with the existing haversine at read time —
 * nothing here is stored on the listing.
 */

import { haversineKm } from './property-utils';

export type TransitMode = 'metro' | 'rail' | 'brt';

export interface TransitStation {
  name: string;
  mode: TransitMode;
  line: string;
  hubSlug: string;
  lat: number;
  lng: number;
}

export interface NearestTransit {
  station: TransitStation;
  distanceKm: number;
}

export const TRANSIT_STATIONS: TransitStation[] = [
  /* Sharda / Greater Noida — Noida Metro Aqua line */
  { name: 'Knowledge Park II', mode: 'metro', line: 'Aqua', hubSlug: 'sharda-greater-noida', lat: 28.4572, lng: 77.5063 },
  { name: 'Pari Chowk', mode: 'metro', line: 'Aqua', hubSlug: 'sharda-greater-noida', lat: 28.4619, lng: 77.5027 },
  { name: 'Alpha I', mode: 'metro', line: 'Aqua', hubSlug: 'sharda-greater-noida', lat: 28.4726, lng: 77.5108 },
  { name: 'Delta I', mode: 'metro', line: 'Aqua', hubSlug: 'sharda-greater-noida', lat: 28.4807, lng: 77.5114 },
  { name: 'Knowledge Park I', mode: 'metro', line: 'Aqua (proposed link)', hubSlug: 'sharda-greater-noida', lat: 28.4768, lng: 77.4835 },
  /* Galgotias / Bennett share the Aqua line's Greater Noida stations */
  { name: 'Pari Chowk', mode: 'metro', line: 'Aqua', hubSlug: 'galgotias-greater-noida', lat: 28.4619, lng: 77.5027 },
  { name: 'Knowledge Park II', mode: 'metro', line: 'Aqua', hubSlug: 'galgotias-greater-noida', lat: 28.4572, lng: 77.5063 },
  { name: 'Pari Chowk', mode: 'metro', line: 'Aqua', hubSlug: 'bennett-greater-noida', lat: 28.4619, lng: 77.5027 },
  /* Amity Noida — Magenta + Blue */
  { name: 'Okhla Bird Sanctuary', mode: 'metro', line: 'Magenta', hubSlug: 'amity-noida', lat: 28.5523, lng: 77.3212 },
  { name: 'Botanical Garden', mode: 'metro', line: 'Blue / Magenta', hubSlug: 'amity-noida', lat: 28.5642, lng: 77.3343 },
  { name: 'Noida Sector 62', mode: 'metro', line: 'Blue', hubSlug: 'amity-noida', lat: 28.6291, lng: 77.3653 },
  { name: 'Noida Sector 18', mode: 'metro', line: 'Blue', hubSlug: 'amity-noida', lat: 28.5708, lng: 77.326 },
  /* DU North Campus — Yellow + interchange */
  { name: 'Vishwavidyalaya', mode: 'metro', line: 'Yellow', hubSlug: 'du-north-campus', lat: 28.6945, lng: 77.2144 },
  { name: 'GTB Nagar', mode: 'metro', line: 'Yellow', hubSlug: 'du-north-campus', lat: 28.6981, lng: 77.2082 },
  { name: 'Civil Lines', mode: 'metro', line: 'Yellow', hubSlug: 'du-north-campus', lat: 28.6769, lng: 77.2249 },
  { name: 'Kashmere Gate', mode: 'metro', line: 'Red / Yellow / Violet', hubSlug: 'du-north-campus', lat: 28.6675, lng: 77.2283 },
  /* JNU / South Delhi — Magenta */
  { name: 'Munirka', mode: 'metro', line: 'Magenta', hubSlug: 'jnu-south-delhi', lat: 28.5576, lng: 77.173 },
  { name: 'RK Puram', mode: 'metro', line: 'Magenta', hubSlug: 'jnu-south-delhi', lat: 28.5657, lng: 77.1751 },
  { name: 'IIT Delhi', mode: 'metro', line: 'Magenta', hubSlug: 'jnu-south-delhi', lat: 28.5473, lng: 77.1922 },
  { name: 'Hauz Khas', mode: 'metro', line: 'Yellow / Magenta', hubSlug: 'jnu-south-delhi', lat: 28.5434, lng: 77.2066 },
  /* Gurugram — Yellow + Rapid Metro */
  { name: 'Millennium City Centre', mode: 'metro', line: 'Yellow', hubSlug: 'gurugram-sectors', lat: 28.4593, lng: 77.0726 },
  { name: 'MG Road', mode: 'metro', line: 'Yellow', hubSlug: 'gurugram-sectors', lat: 28.4795, lng: 77.0803 },
  { name: 'Sikanderpur', mode: 'metro', line: 'Yellow / Rapid', hubSlug: 'gurugram-sectors', lat: 28.482, lng: 77.0932 },
  { name: 'Sector 54 Chowk', mode: 'metro', line: 'Rapid', hubSlug: 'gurugram-sectors', lat: 28.4511, lng: 77.1021 },
  { name: 'Rajiv Chowk', mode: 'metro', line: 'Yellow / Blue', hubSlug: 'gurugram-sectors', lat: 28.6327, lng: 77.2183 },
];

export function stationsForHub(hubSlug: string): TransitStation[] {
  return TRANSIT_STATIONS.filter(s => s.hubSlug === hubSlug);
}

/** Nearest station to a point, searched within the listing's hub
 *  first, then across all stations (a listing near a hub boundary
 *  should still name its true nearest station). */
export function nearestTransit(
  point: { lat: number; lng: number },
  hubSlug?: string,
): NearestTransit | null {
  const pool = hubSlug ? stationsForHub(hubSlug) : [];
  const candidates = pool.length > 0 ? [...pool, ...TRANSIT_STATIONS] : TRANSIT_STATIONS;
  let best: NearestTransit | null = null;
  const seen = new Set<string>();
  for (const station of candidates) {
    const key = `${station.name}|${station.lat}|${station.lng}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const distanceKm = haversineKm(point, station);
    if (!best || distanceKm < best.distanceKm) best = { station, distanceKm };
  }
  return best;
}
