// Starts the repository's private copy of X Layer: it reads the live chain, and what is "sent" stays on this computer.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createPublicClient, http } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { createCountersign } from 'countersign-pq';

export async function privateChain(port, env = {}) {
  const url = `http://127.0.0.1:${port}`, root = fileURLToPath(new URL('../../../', import.meta.url));
  if (await fetch(url, { method: 'OPTIONS' }).then(() => true, () => false)) throw new Error(`port ${port} is in use`);
  const child = spawn(process.execPath, ['scripts/devchain.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  await new Promise((ok, no) => { child.stdout.on('data', (d) => { said += d; if (said.includes('private X Layer copy')) ok(); }); child.stderr.on('data', (d) => { said += d; }); child.on('exit', () => no(new Error(`the private chain stopped: ${said}`))); });
  const rpc = async (method, params = []) => { const d = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }).then((r) => r.json()); if (d.error) throw Object.assign(new Error(d.error.message), { data: d.error.data }); return d.result; };
  const info = await rpc('dev_info'), asked = new Set(), client = createPublicClient({ transport: http(url, { timeout: 60_000, retryCount: 1 }) });
  const reader = { request: (x) => { asked.add(x.method); return client.request(x); } };
  const cs = createCountersign({ client: reader, contracts: { countersign: info.core, handler: info.handler } });
  return {
    cs, rpc, url, info, asked, safe: info.safe, owners: info.owners.map((o) => privateKeyToAccount(o.key)), stop: () => { child.removeAllListeners('exit'); child.kill(); },
    /** Sends a call the way any wallet would. True when it went through. */
    send: async (call) => (await rpc('eth_getTransactionReceipt', [await rpc('eth_sendTransaction', [{ from: '0x2222222222222222222222222222222222222222', to: call.to, data: call.data }])])).status === '0x1',
    sign: (safe, tx, who) => Promise.all(who.map((o) => o.signTypedData(cs.ownerTypedData(safe, tx)))),
  };
}
export const seed = (n = 32) => crypto.getRandomValues(new Uint8Array(n));
export const code = (want) => (e) => { if (e?.code !== want) throw new Error(`expected ${want}, got ${e?.code}: ${e?.message}`); return true; };
export const account = () => privateKeyToAccount(generatePrivateKey());
/** A day from now, as YYYY-MM-DD. */
export const later = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
