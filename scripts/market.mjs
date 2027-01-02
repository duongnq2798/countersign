// How many teams on X Layer hold money in a shared Safe, counted from X Layer itself. Needs no key, sends nothing.
//   npm run market                the numbers in the README, as they were on 1 January 2027 (about half a minute)
//   npm run market -- --now       the same list of Safes, today
//   npm run market -- --find      finds the Safes again first, from the factories (slow: X Layer's public nodes refuse who asks too fast)
// A factory's own transaction count goes up by one with every Safe it makes. Halving the range of blocks again and again finds each
// one, without reading every block. Counted are Safes that need two or more signatures. Active: its number went up in the last 30 days.
// Prices are those of 1 January 2027, from the chain's busiest pools, so "$1,000 or more" is a rough line.
import { readFileSync } from 'node:fs';
import { decodeFunctionResult, encodeFunctionData, parseAbi, toHex, zeroAddress } from 'viem';
const read = (f) => JSON.parse(readFileSync(new URL(`../deployments/${f}`, import.meta.url), 'utf8')), M = read('market-196.json'), OURS = new Set(Object.keys(read('ledger.json').safes).map((a) => a.toLowerCase()));
const NODES = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'], MULTI = '0xcA11bde05977b3631167028862bE2a173976CA11', MONTH = 30 * 86400; // X Layer makes one block a second
let turn = 0;
async function rpc(method, params) {
  let last;
  for (let i = 0; i < 12; i++) {
    try { const d = await fetch(NODES[turn++ % 2], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) }).then((r) => r.json()); if (d.result != null) return d.result; last = JSON.stringify(d.error); } catch (e) { last = e.message; }
    await new Promise((r) => setTimeout(r, 300 * (i + 1)));
  }
  throw new Error(`X Layer did not answer ${method}: ${last}`);
}
const abi = parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])', 'function getEthBalance(address) view returns (uint256)']), word = (a) => a.slice(2).toLowerCase().padStart(64, '0');
/** One number from each of many contracts at one block. null when a contract gave none. */
async function many(calls, block) {
  const parts = []; for (let i = 0; i < calls.length; i += 300) parts.push(calls.slice(i, i + 300));
  const out = []; let next = 0;
  await Promise.all([1, 2, 3].map(async () => { while (next < parts.length) { const k = next++, data = encodeFunctionData({ abi, functionName: 'aggregate3', args: [parts[k].map(([target, callData]) => ({ target, allowFailure: true, callData }))] });
    out[k] = decodeFunctionResult({ abi, functionName: 'aggregate3', data: await rpc('eth_call', [{ to: MULTI, data }, toHex(block)]) }).map((x) => (x.success && x.returnData.length === 66 ? BigInt(x.returnData) : null)); } }));
  return out.flat();
}
async function find(head) {
  const safes = new Set(), each = async (list, fn) => { const out = []; let i = 0; await Promise.all(Array.from({ length: 3 }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k]); } })); return out; };
  for (const f of M.factories) {
    const made = async (b) => Number(await rpc('eth_getTransactionCount', [f, toHex(b)])), leaves = []; let ranges = [[0, head, 0, await made(head)]];
    while (ranges.length) { const mid = ranges.map(([a, b]) => Math.floor((a + b) / 2)), n = await each(mid, made), next = []; ranges.forEach(([a, b, x, y], i) => { for (const r of [[a, mid[i], x, n[i]], [mid[i], b, n[i], y]]) if (r[3] > r[2]) (r[1] - r[0] <= 100 ? leaves : next).push(r); }); ranges = next; }
    for (const logs of await each(leaves, ([a, b]) => rpc('eth_getLogs', [{ address: f, fromBlock: toHex(a + 1), toBlock: toHex(b) }]))) for (const l of logs) safes.add(l.topics[1] ? `0x${l.topics[1].slice(26)}` : `0x${l.data.slice(26, 66)}`);
    console.log(`  ${f}: ${safes.size} Safes so far`);
  }
  return [...safes];
}
const fresh = process.argv.includes('--find'), now = fresh || process.argv.includes('--now'), head = now ? Number(await rpc('eth_blockNumber', [])) - 20 : M.counted;
if (fresh) console.log('Looking for every Safe the factories made');
const all = fresh ? await find(head) : M.safes, day = new Date(Number((await rpc('eth_getBlockByNumber', [toHex(head), false])).timestamp) * 1000).toISOString().slice(0, 10);
const [need, count, before] = await Promise.all([many(all.map((a) => [a, '0xe75235b8']), head), many(all.map((a) => [a, '0xaffed0e0']), head), many(all.map((a) => [a, '0xaffed0e0']), head - MONTH)]);
const shared = all.map((a, i) => ({ a, need: need[i], moved: (count[i] || 0n) > (before[i] || 0n), usd: 0 })).filter((s) => s.need >= 2n);
for (const t of M.tokens) (await many(shared.map(({ a }) => (t.address === zeroAddress ? [MULTI, encodeFunctionData({ abi, functionName: 'getEthBalance', args: [a] })] : [t.address, `0x70a08231${word(a)}`])), head)).forEach((n, i) => { shared[i].usd += Number(n || 0n) / 10 ** t.decimals * t.usd; });
const others = shared.filter((s) => !OURS.has(s.a.toLowerCase())), rich = others.filter((s) => s.usd >= 1000);
console.log(`\nX Layer on ${day}, block ${head}\n  ${need.filter((n) => n !== null).length} Safes from Safe's own factories${now && !fresh ? ', found on 1 January 2027' : ''}\n  ${shared.length} of them need two or more signatures, ${shared.length - others.length} of those are ours or the demo's\n  ${others.filter((s) => s.moved).length} of the others moved something in the 30 days before\n  ${rich.length} of the others hold $1,000 or more in ${M.tokens.length} tokens, ${rich.filter((s) => s.moved).length} of these moved something in that time`);
