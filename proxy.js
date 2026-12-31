// Runs before every page and gives it a fresh nonce. See src/csp.mjs.
import { NextResponse } from 'next/server';
import { csp } from './src/csp.mjs';

export function proxy(request) {
  const policy = csp(btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))), headers = new Headers(request.headers);
  headers.set('content-security-policy', policy); // Next.js reads the nonce from here
  const answer = NextResponse.next({ request: { headers } });
  answer.headers.set('content-security-policy', policy);
  return answer;
}

// Pages only. Files (anything with a dot), /_next/static and /api get their policy from next.config.mjs.
export const config = { matcher: '/((?!_next/|api/|.*\\.).*)' };
