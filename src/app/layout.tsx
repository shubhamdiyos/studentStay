import type { Metadata } from 'next';
import { Newsreader, Public_Sans, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/providers/ThemeProvider';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { Toaster } from '@/components/ui/toaster';
import { AuthProvider } from '@/contexts/AuthContext';

// Display voice: Newsreader — an editorial serif with the warmth of print.
const fontDisplay = Newsreader({
  variable: '--font-display',
  subsets: ['latin'],
  style: ['normal', 'italic'],
});

// UI and body voice: Public Sans — a clear, civic grotesque.
const fontSans = Public_Sans({
  variable: '--font-sans',
  subsets: ['latin'],
});

// Figures (prices, distances, scores): IBM Plex Mono, tabular by nature.
const fontMono = IBM_Plex_Mono({
  variable: '--font-mono',
  subsets: ['latin'],
  weight: ['400', '500', '600'],
});

export const metadata: Metadata = {
  title: 'StudentStay — Student housing, honestly ranked',
  description:
    'Find PGs, hostels, rooms and flats near your campus — ranked by a transparent scoring engine whose weights are published, with roommate compatibility matching.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${fontDisplay.variable} ${fontSans.variable} ${fontMono.variable} antialiased flex flex-col min-h-screen bg-background`}
      >
        <AuthProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="light"
            enableSystem
            disableTransitionOnChange
          >
            <Navbar />
            <main className="flex-grow">{children}</main>
            <Footer />
            <Toaster />
          </ThemeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
