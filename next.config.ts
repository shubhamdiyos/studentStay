import type {NextConfig} from 'next';

/**
 * Security headers — docs/ARCHITECTURE_V2.md §10.
 *
 * The CSP is tuned to what the app actually loads, and was validated
 * against a locally served production build (home + property pages,
 * console captured — no blocked resources):
 *  - scripts: Next's inline bootstrap ('unsafe-inline' — nonce-based
 *    CSP is the recorded post-launch hardening step, §10), reCAPTCHA
 *    (google.com / gstatic), Google sign-in (apis.google.com) and the
 *    Maps JS API when keyed.
 *  - connect: Firebase/Google APIs (Auth, Firestore, Storage, App
 *    Check token exchange) + reCAPTCHA.
 *  - images: listing photos (Unsplash seeds, Firebase Storage for host
 *    uploads), Google avatars, Maps tiles.
 *  - frames: reCAPTCHA challenge + the Firebase Auth handler.
 * HSTS is ignored by browsers over plain HTTP (RFC 6797), so emitting
 * it unconditionally is safe for local development and correct behind
 * Netlify's HTTPS edge.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.google.com https://www.gstatic.com https://apis.google.com https://maps.googleapis.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://firebasestorage.googleapis.com https://images.unsplash.com https://picsum.photos https://*.googleusercontent.com https://maps.googleapis.com https://maps.gstatic.com",
  "connect-src 'self' https://*.googleapis.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebasestorage.googleapis.com https://www.google.com",
  "font-src 'self' data:",
  'frame-src https://www.google.com https://*.firebaseapp.com',
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  {key: 'Content-Security-Policy', value: contentSecurityPolicy},
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  {key: 'X-Content-Type-Options', value: 'nosniff'},
  {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
  {key: 'X-Frame-Options', value: 'DENY'},
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(self)',
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
