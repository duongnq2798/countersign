// The computer looks for the keys that a phone published: after a day away, past a server that refuses, and with two sets there.
import { registerHooks } from 'node:module';
// The app's build tool reads JSON without being told; Node wants to be.
registerHooks({ load: (url, ctx, next) => next(url, url.endsWith('.json') ? { ...ctx, importAttributes: { type: 'json' } } : ctx) });
globalThis.location ??= new URL('https://example.org/app'); globalThis.localStorage ??= { getItem: () => null, setItem: () => {} }; globalThis.document ??= { hidden: false };
const net = await import('../src/console/net.js');
let ok = 0, all = 0; const is = (n, v, x = '') => { all++; if (v) ok++; console.log(`${v ? 'pass' : 'FAIL'} ${n}`, v ? '' : x); };
const SAFE = '0x0fd93e1e27B2599207726e59456E13b76645c4da', A = '0x' + 'a1'.repeat(20), B = '0x' + 'b2'.repeat(20), START = 80_000_000, HEAD = START + 86_400;
let asked = 0, wide = 0, refuse = () => false; const at = (o) => Object.entries(o);
const pretend = (sets) => { asked = 0; globalThis.fetch = async (_, o) => { const one = (q) => { const r = (result) => ({ jsonrpc: '2.0', id: q.id, result });
  if (q.method === 'eth_blockNumber') return r('0x' + HEAD.toString(16));
  if (q.method !== 'eth_getLogs') return r('0x');
  const { fromBlock, toBlock, topics } = q.params[0], from = Number(fromBlock), to = Number(toBlock); asked++; if (to - from > 99) wide++;
  if (refuse()) return { jsonrpc: '2.0', id: q.id, error: { code: -32005, message: 'limit exceeded' } };
  return r(at(sets).filter(([b]) => b >= from && b <= to).map(([, policy]) => ({ topics: [...topics.slice(0, 2), `0x${policy.slice(2).padStart(64, '0')}`] }))); };
  const b = JSON.parse(o.body); return new Response(JSON.stringify(Array.isArray(b) ? b.map(one) : one(b))); }; };
const same = (x, y) => x.toLowerCase() === y.toLowerCase();
let from = START; const keep = (b) => { from = b; };
pretend({ [HEAD - 50]: A }); is('found after a day away', same(await net.keysPublished(SAFE, START, keep), A)); is('the next search does not start over', from > HEAD - 600 && from <= HEAD - 50, from); is('never more than 100 blocks at a time', !wide);
const before = asked; asked = 0; await net.keysPublished(SAFE, from, keep); is('and is short', asked <= 10 && before > 800, asked);
pretend({ [START + 300]: A, [START + 9000]: B }); is('of two sets, the newest', same(await net.keysPublished(SAFE, START), B));
pretend({}); from = START; is('nothing there', (await net.keysPublished(SAFE, START, keep)) === ''); is('the newest blocks are read again', from === HEAD - 20, from);
pretend({ [START + 70_000]: A }); from = START; let n = 0, found = ''; refuse = () => ++n % 400 > 380; // refused again and again, as by a busy server
for (let i = 0; i < 40 && !found; i++) found = await net.keysPublished(SAFE, from, keep).catch(() => '');
is('a server that refuses in between only slows it down', found && same(found, A), found);
console.log(`phone keys ${ok}/${all} passed`); process.exit(ok === all ? 0 : 1);
