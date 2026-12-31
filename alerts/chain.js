// Many reads in one request through Multicall3. Encoded by hand because a free Worker has only 10 ms of CPU.
import { toFunctionSelector } from 'viem';

export const MULTICALL = '0xcA11bde05977b3631167028862bE2a173976CA11', RECOVER = `0x${'1'.padStart(40, '0')}`;
export const word = (x) => (typeof x === 'string' ? x.replace(/^0x/, '').toLowerCase() : x.toString(16)).padStart(64, '0');
const selectors = Object.fromEntries(['state(address)', 'vetoedAt(address)', 'escapes(address)', 'decision(address,bytes32)', 'remaining(bytes32)', 'nonce()', 'getOwners()', 'getBlockNumber()'].map((s) => [s.split('(')[0], toFunctionSelector(s)]));
export const call = (to, name, ...args) => [to, selectors[name] + args.map(word).join('')];

/** One outside request. Every run has a fixed number of them, so no input can push it past the platform's limit. */
export function ask(run, url, init, ms = 6000) {
  if (run.left <= 0) return Promise.reject(new Error('no requests left in this run'));
  run.left--;
  return fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(ms) });
}
export const post = (run, url, body) => ask(run, url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function rpc(env, run, method, params) {
  for (let i = 0; ; i++) {
    const r = await post(run, env.RPC, { jsonrpc: '2.0', id: 1, method, params }).then((x) => x.json()).catch((e) => ({ error: { message: e.message } }));
    if (r && 'result' in r) return r.result;
    if (i === 2 || run.left <= 0) throw new Error(`chain: ${r?.error?.message || 'no answer'}`);
    await new Promise((x) => setTimeout(x, 300 * (i + 1)));
  }
}
/** @param calls [[address, data]]  @returns for each its answer as an array of 32-byte words, or null when it failed */
export async function many(env, run, calls) {
  const parts = [], offsets = [];
  let at = calls.length * 32;
  for (const [to, data] of calls) {
    const d = data.slice(2), pad = Math.ceil(d.length / 64) * 64;
    offsets.push(word(at)); parts.push(word(to), word(1), word(96), word(d.length / 2), d.padEnd(pad, '0')); at += 128 + pad / 2;
  }
  const out = (await rpc(env, run, 'eth_call', [{ to: MULTICALL, data: `0x82ad56cb${word(32)}${word(calls.length)}${offsets.join('')}${parts.join('')}` }, 'latest'])).slice(2), num = (p) => parseInt(out.slice(p * 2, p * 2 + 64), 16);
  if (num(32) !== calls.length) throw new Error('chain: unreadable answer');
  return calls.map((_, i) => {
    const p = 64 + num(64 + i * 32), n = num(p + 64);
    if (!num(p) || !n || n % 32) return null;
    return Array.from({ length: n / 32 }, (_x, k) => out.slice((p + 96 + k * 32) * 2, (p + 128 + k * 32) * 2));
  });
}
