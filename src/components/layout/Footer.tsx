import Link from 'next/link';
import { Building2 } from 'lucide-react';
import { HUBS, getHub, DEFAULT_HUB_SLUG, hubRegionLabel } from '@/lib/hubs';

const columns = [
  {
    heading: 'Find a stay',
    links: [
      { href: '/', label: 'All listings' },
      { href: '/map', label: 'Map view' },
      { href: '/compare', label: 'Compare stays' },
      { href: '/favorites', label: 'Your favourites' },
    ],
  },
  {
    heading: 'Live together',
    links: [
      { href: '/roommates', label: 'Find a roommate' },
      { href: '/chat', label: 'Messages' },
      { href: '/profile', label: 'Your profile' },
    ],
  },
];

export default function Footer() {
  const homeHub = getHub(DEFAULT_HUB_SLUG);
  return (
    <footer className="mt-auto bg-primary text-primary-foreground">
      <div className="container mx-auto px-4 py-14">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-accent text-accent-foreground">
                <Building2 className="h-5 w-5" />
              </span>
              <span className="font-display text-2xl font-semibold tracking-tight">
                StudentStay<span className="text-accent">.</span>
              </span>
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-primary-foreground/85">
              PGs, hostels, rooms and flats around {homeHub.name},{' '}
              {homeHub.city} — every listing scored by a ranking engine whose
              workings are published, not hidden. New campus hubs open as
              hosts are verified.
            </p>
          </div>
          {columns.map(col => (
            <nav key={col.heading} aria-label={col.heading}>
              <h3 className="text-sm font-semibold">{col.heading}</h3>
              <ul className="mt-3.5 space-y-2.5 text-sm">
                {col.links.map(link => (
                  <li key={link.href + link.label}>
                    <Link href={link.href} className="text-primary-foreground/80 [text-wrap:pretty] transition-colors hover:text-primary-foreground">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
          <nav aria-label="Campus hubs">
            <h3 className="text-sm font-semibold">Campus hubs</h3>
            <ul className="mt-3.5 space-y-2.5 text-sm">
              {HUBS.map(hub => (
                <li key={hub.slug}>
                  <Link href={`/hubs/${hub.slug}`} className="text-primary-foreground/80 [text-wrap:pretty] transition-colors hover:text-primary-foreground">
                    {hub.name} · {hubRegionLabel(hub)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-dashed border-primary-foreground/25 pt-6 text-xs text-primary-foreground/80 sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {new Date().getFullYear()} StudentStay. Built as an MCA capstone project — method and evaluation published in the repository.</p>
          <p>Seed dataset for demonstration — listings are illustrative, not live offers.</p>
        </div>
      </div>
    </footer>
  );
}
