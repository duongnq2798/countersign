import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ root: 'web', plugins: [react()], // Only these folders may be read by the dev server; key files live in the project root.
  server: { port: 5173, strictPort: true, fs: { allow: ['.', '../core', '../vendor', '../node_modules'] } }, worker: { format: 'es' }, build: { rollupOptions: { input: { index: 'web/index.html', app: 'web/app.html' } }, outDir: '../dist', emptyOutDir: true, target: 'es2022' } });
