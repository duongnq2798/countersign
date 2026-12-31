import { csp } from './src/csp.mjs';

const policy = [{ key: 'Content-Security-Policy', value: csp() }], anyone = [{ key: 'Access-Control-Allow-Origin', value: '*' }];

/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,
  devIndicators: false,
  turbopack: { root: import.meta.dirname },
  outputFileTracingRoot: import.meta.dirname,
  headers: async () => [
    { source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
    ] },
    { source: '/_next/:path*', headers: policy },
    { source: '/api/:path*', headers: policy },
    { source: '/:file(.*\\..*)', headers: policy },
    // Safe{Wallet} reads this file from its own site before it adds an app.
    { source: '/manifest.json', headers: anyone },
    { source: '/app/manifest.json', headers: anyone },
  ],
  // Links shared before 1 January 2027. A browser keeps the part after #, so old payment links still open.
  redirects: async () => [['index', '/'], ['app', '/app'], ['live', '/live']].map(([old, destination]) => ({ source: `/${old}.html`, destination, permanent: true })),
  rewrites: async () => [{ source: '/app/manifest.json', destination: '/manifest.json' }],
};
