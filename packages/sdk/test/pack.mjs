// Packs the package, installs it in an empty folder outside the repository, and runs the README's quick start and the examples there.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('../', import.meta.url)), dir = mkdtempSync(path.join(tmpdir(), 'countersign-pq-')), sh = (cmd, cwd = dir) => execSync(cmd, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const viem = process.argv[2] ?? 'latest';
try {
  const [{ filename, files, size }] = Object.values(JSON.parse(sh(`npm pack --json --pack-destination "${dir}"`, here))), names = files.map((f) => f.path).sort();
  console.log(`${filename}, ${size} bytes:\n  ${names.join('\n  ')}`);
  assert.ok(names.every((n) => /^(dist\/[a-z]+\.(js|d\.ts)|examples\/[a-z-]+\.mjs|package\.json|README\.md|LICENSE|THIRD_PARTY\.md)$/.test(n)), 'something is in the package that should not be');
  for (const n of names) assert.doesNotMatch(readFileSync(path.join(here, n), 'utf8'), /[A-Z]:\\|\/Users\/|PRIVATE_KEY/, n);
  writeFileSync(path.join(dir, 'package.json'), '{ "name": "empty", "private": true, "type": "module" }');
  sh(`npm install --no-audit --no-fund "./${filename}" viem@${viem} typescript@7.1.2`);
  console.log(`installed with viem ${JSON.parse(readFileSync(path.join(dir, 'node_modules/viem/package.json'))).version}`);
  const inside = path.join(dir, 'node_modules/countersign-pq');
  writeFileSync(path.join(dir, 'quick.mjs'), readFileSync(path.join(inside, 'README.md'), 'utf8').match(/## Quick start[\s\S]*?```js\n([\s\S]*?)```/)[1]);
  copyFileSync(path.join(here, 'test/types.ts'), path.join(dir, 'types.ts'));
  for (const f of readdirSync(path.join(inside, 'examples'))) copyFileSync(path.join(inside, 'examples', f), path.join(dir, f));
  for (const cmd of ['node quick.mjs', 'node read-safe.mjs', 'node new-safe.mjs', 'node watch-safe.mjs 0x0fd93e1e27B2599207726e59456E13b76645c4da 79948042 6', 'npx tsc --noEmit --strict --module nodenext --target es2022 --lib es2022,dom --types "" types.ts']) console.log(`\n> ${cmd}\n${sh(cmd)}`);
} catch (e) { console.error(e.stdout || '', e.stderr || '', e.message); process.exitCode = 1; } finally { rmSync(dir, { recursive: true, force: true }); }
