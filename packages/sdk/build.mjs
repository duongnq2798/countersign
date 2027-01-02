// Builds dist/: one readable file with the repository's own core/ and X Layer's signing SDK inside, and the types next to it.
import { execFileSync } from 'node:child_process';
import { copyFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url)), at = (...p) => path.join(here, ...p);
rmSync(at('dist'), { recursive: true, force: true });
await build({
  entryPoints: [at('src/index.ts')], outfile: at('dist/index.js'), bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', charset: 'utf8', legalComments: 'inline', logLevel: 'warning',
  external: ['viem', 'viem/*', '@noble/*', '@scure/*'],
  banner: { js: '// countersign-pq. Built from https://github.com/duongnq2798/countersign (packages/sdk). MIT. Not audited.' },
});
const tsc = path.join(path.dirname(createRequire(import.meta.url).resolve('typescript/package.json')), 'bin/tsc');
execFileSync(process.execPath, [tsc, '-p', at('tsconfig.json')], { stdio: 'inherit' });
copyFileSync(at('src/core.d.ts'), at('dist/core.d.ts'));
