import { NextResponse, type NextRequest } from 'next/server';

/**
 * UX gate only — NOT a security boundary (docs/ARCHITECTURE_V2.md §6.1).
 *
 * Middleware on the edge runtime cannot verify a Firebase ID token
 * against Google's keys cheaply, so this checks only for the presence
 * of the lightweight `ss-session` cookie the client sets while a user
 * is signed in (src/contexts/AuthContext.tsx). Its whole job is to send
 * a signed-out visitor to /login instead of a page that immediately
 * empties itself.
 *
 * Every data operation is authorised independently of this file:
 * Firestore security rules for client-SDK traffic, and server-side
 * ID-token verification inside server actions. A forged `ss-session`
 * cookie gains an attacker nothing but a rendered page shell — the
 * data behind it still refuses them. Do not add authority here.
 */
const PROTECTED_PREFIXES = ['/host', '/admin', '/profile', '/chat', '/dashboard'];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some(
    prefix => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  if (!isProtected) return NextResponse.next();
  if (request.cookies.has('ss-session')) return NextResponse.next();

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = '/login';
  loginUrl.search = '';
  loginUrl.searchParams.set('next', pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ['/host/:path*', '/admin/:path*', '/profile/:path*', '/chat/:path*', '/dashboard/:path*'],
};
