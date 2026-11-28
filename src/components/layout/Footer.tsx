import Link from 'next/link';
import { Building2 } from 'lucide-react';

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
  return (
    <footer className="border-t border-border bg-card mt-auto">
      <div className="container mx-auto px-4 py-12">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <Building2 className="h-5 w-5" />
              </span>
              <span className="font-display text-2xl font-semibold tracking-tight text-foreground">
                StudentStay<span className="text-accent">.</span>
              </span>
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
              PGs, hostels, rooms and flats around Sharda University, Greater
              Noida — every listing scored by a ranking engine whose workings
              are published, not hidden.
            </p>
          </div>
          {columns.map(col => (
            <nav key={col.heading} aria-label={col.heading}>
              <h3 className="text-sm font-semibold text-foreground">{col.heading}</h3>
              <ul className="mt-3.5 space-y-2.5 text-sm">
                {col.links.map(link => (
                  <li key={link.href + link.label}>
                    <Link href={link.href} className="text-muted-foreground transition-colors hover:text-primary">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-10 flex flex-col gap-2 border-t border-dashed border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {new Date().getFullYear()} StudentStay. An MCA capstone project, Sharda University.</p>
          <p>Seed dataset for demonstration — listings are illustrative, not live offers.</p>
        </div>
      </div>
    </footer>
  );
}
