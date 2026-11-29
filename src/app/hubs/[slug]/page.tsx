import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { HUBS, hubBySlug, hubRegionLabel } from '@/lib/hubs';
import HubClient from './HubClient';

export function generateStaticParams() {
  return HUBS.map(h => ({ slug: h.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const hub = hubBySlug(slug);
  if (!hub) return {};
  return {
    title: `Student stays near ${hub.name} — ${hubRegionLabel(hub)} | StudentStay`,
    description: `PGs, hostels, rooms and flats near ${hub.name}, ${hubRegionLabel(hub)} — ranked by a transparent scoring engine, with verified listings and transit distances.`,
  };
}

export default async function HubPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!hubBySlug(slug)) notFound();
  return <HubClient slug={slug} />;
}
