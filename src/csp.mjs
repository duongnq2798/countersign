// What a page of this site may load and whom it may talk to: its own code, X Layer, and Safe's service. Nothing else.
// proxy.js sends this with the pages, with a nonce made for that one answer: only Next.js's own inline scripts and the short one in app/layout.jsx carry it.
// next.config.mjs sends it, without a nonce, with every other file. That includes the workers, which follow the policy of
// their own file and hold the keys.
// Inline styles are allowed because the animation library writes them.
const dev = process.env.NODE_ENV === 'development';
export const csp = (nonce) => [
  "default-src 'none'",
  `script-src 'self'${nonce ? ` 'nonce-${nonce}'` : ''}${dev ? " 'unsafe-eval'" : ''}`,
  "worker-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "img-src 'self' data:", "manifest-src 'self'",
  `connect-src 'self' https://rpc.xlayer.tech https://xlayerrpc.okx.com https://api.safe.global${dev ? ' http://127.0.0.1:* ws://localhost:*' : ''}`,
  "base-uri 'none'", "form-action 'none'", "frame-ancestors 'self' https://app.safe.global https://safe.global",
].join('; ');
