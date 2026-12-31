import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { Readable } from 'node:stream';

// The page may load only its own code and talk only to X Layer and Safe's service. vercel.json sends the same policy as a
// header; this copy keeps it in the page wherever it is hosted. Inline styles are allowed because the animation library writes them.
const policy = "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; manifest-src 'self'; connect-src 'self' https://rpc.xlayer.tech https://xlayerrpc.okx.com https://api.safe.global; base-uri 'none'; form-action 'none'";
const csp = { name: 'csp', apply: 'build', transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }] };

// While developing, /api/live runs here against the private chain copy, with a wallet made at start. Never against mainnet.
const relay = { name: 'relay', apply: 'serve', configureServer(server) {
  const made = new Map();
  server.middlewares.use('/api/live', async (req, res) => {
    const dev = new URL(req.url, 'http://x').searchParams.get('dev');
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(dev || '')) { res.setHeader('content-type', 'application/json'); return res.end('{"ready":false,"why":"off"}'); }
    if (!made.has(dev)) made.set(dev, (async () => {
      const { makeLive, chainRpc } = await import('./relay/live.js'), { generatePrivateKey, privateKeyToAccount } = await import('viem/accounts'), rpc = chainRpc(dev), key = generatePrivateKey(), { core, handler } = await rpc('dev_info');
      await rpc('dev_fund', [privateKeyToAccount(key).address, '0x' + (10n ** 16n).toString(16)]);
      return makeLive({ key, rpc, core, handler });
    })());
    try {
    const answer = await (await made.get(dev))(new Request(`http://x${req.url}`, { method: req.method, headers: req.headers, ...(req.method === 'POST' && { body: Readable.toWeb(req), duplex: 'half' }) }));
    res.statusCode = answer.status; res.setHeader('content-type', 'application/json'); res.end(await answer.text());
    } catch { made.delete(dev); res.statusCode = 503; res.setHeader('content-type', 'application/json'); res.end('{"error":"net"}'); }
  });
} };

export default defineConfig({
  root: 'web', base: './', plugins: [react(), csp, relay], worker: { format: 'es' },
  // Only these folders may be read by the dev server; key files live in the project root.
  server: { port: 5173, strictPort: true, fs: { allow: ['.', '../core', '../vendor', '../node_modules'] } },
  build: { rollupOptions: { input: { index: 'web/index.html', app: 'web/app.html', live: 'web/live.html' } }, outDir: '../dist', emptyOutDir: true, target: 'es2022' },
});
