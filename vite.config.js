import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The page may load only its own code and talk only to X Layer and Safe's service. vercel.json sends the same policy as a
// header; this copy keeps it in the page wherever it is hosted. Inline styles are allowed because the animation library writes them.
const policy = "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; manifest-src 'self'; connect-src https://rpc.xlayer.tech https://api.safe.global; base-uri 'none'; form-action 'none'";
const csp = { name: 'csp', apply: 'build', transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }] };

export default defineConfig({
  root: 'web', base: './', plugins: [react(), csp], worker: { format: 'es' },
  // Only these folders may be read by the dev server; key files live in the project root.
  server: { port: 5173, strictPort: true, fs: { allow: ['.', '../core', '../vendor', '../node_modules'] } },
  build: { rollupOptions: { input: { index: 'web/index.html', app: 'web/app.html' } }, outDir: '../dist', emptyOutDir: true, target: 'es2022' },
});
