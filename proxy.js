// Runs before every page and gives it a fresh nonce. See src/csp.mjs.
import { NextResponse } from 'next/server';
import { csp } from './src/csp.mjs';

const readable = (url) => { const { pathname } = new URL(url); try { return !pathname.startsWith('/safe/') || !!decodeURIComponent(pathname); } catch { return false; } };
export function proxy(request) {
  // What cannot be decoded gets a bare error from Next.js. Below /safe/ it is just one more wrong address, so it gets the page that helps.
  if (!readable(request.url)) return NextResponse.redirect(new URL('/safe/unreadable', request.url));
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))), policy = csp(nonce), headers = new Headers(request.headers);
  headers.set('content-security-policy', policy); // Next.js reads the nonce from here
  headers.set('x-nonce', nonce); // and app/layout.jsx from here
  const answer = NextResponse.next({ request: { headers } });
  answer.headers.set('content-security-policy', policy);
  return answer;
}

// Pages only. Files (anything with a dot), /_next/static and /api get their policy from next.config.mjs. Below /safe/ there are no files:
// whatever somebody typed there is a page, also with a dot in it.
export const config = { matcher: ['/((?!_next/|api/|.*\\.).*)', '/safe/:path*'] };
