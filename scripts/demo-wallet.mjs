// The wallet that pays for the mainnet demo.
//   node scripts/demo-wallet.mjs            makes it once and prints its address. The key stays in .env.demo (git-ignored).
//   node scripts/demo-wallet.mjs --upload   puts the key into this project's Vercel settings, as a secret. Never prints it.
// It must be a wallet of its own: whoever runs the server can spend what is in it, so keep only a few cents' worth there.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const file = new URL('../.env.demo', import.meta.url);
if (!fs.existsSync(file) && process.argv.includes('--upload')) { console.error('No .env.demo here. Run this without --upload first. A new key would replace the one that holds the money.'); process.exit(1); }
if (!fs.existsSync(file)) fs.writeFileSync(file, `DEMO_KEY=${generatePrivateKey()}\n`, { flag: 'wx', mode: 0o600 });
const key = fs.readFileSync(file, 'utf8').match(/^DEMO_KEY=(0x[0-9a-f]{64})\s*$/m)?.[1];
if (!key) { console.error('.env.demo does not hold a key.'); process.exit(1); }
console.log(`Demo wallet: ${privateKeyToAccount(key).address}`);
if (process.argv.includes('--upload')) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'countersign-')), run = (args, input) => spawnSync('npx', ['--yes', 'vercel@latest', ...args], { cwd: dir, input, shell: process.platform === 'win32', encoding: 'utf8', env: { ...process.env, VERCEL_TELEMETRY_DISABLED: '1' } });
  try {
    const r = run(['env', 'add', 'DEMO_KEY', 'production', '--project', 'countersign-pq', '--sensitive', '--force'], key); // the key goes through a pipe, not the command line
    if (r.status) throw new Error(`Vercel did not take it. It said:\n${`${r.stderr || ''}${r.stdout || ''}`.replaceAll(key, '…').trim()}\nIf it asks you to sign in, run "npx vercel login" first.`);
    console.log('Stored in Vercel as the secret DEMO_KEY. It takes effect with the next deployment.');
  } catch (e) { console.error(e.message); process.exitCode = 1; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
