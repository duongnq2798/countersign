// Who uses Countersign, counted from X Layer itself. Reads every event of the live contract, needs no key, sends nothing.
//   npm run ledger              continues from deployments/ledger.json
//   npm run ledger -- --all     forgets that file and reads everything again
// A Safe is put in one of three groups by the account that sent the transaction which switched its protection on. The file keeps
// that account, and the group is worked out anew at each run:
//   demo     the public demo at /live, where our server pays      ours     our own accounts, listed below      others   everybody else
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeEventLog, decodeFunctionResult, encodeFunctionData, getAddress, parseAbi } from 'viem';
import * as C from '../core/countersign.js';
const FILE = new URL('../deployments/ledger.json', import.meta.url), { core, payer } = JSON.parse(readFileSync(new URL('../src/console/addresses.json', import.meta.url)));
const NODES = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'], v2 = JSON.parse(readFileSync(new URL('../deployments/v2-196.json', import.meta.url)));
// Our test Safes, and the accounts we send from: the one that deployed the contracts, and the test Safe's owners (added below, from X Layer).
// Any other Safe or account we use for a test on the live contract must be added here before it is used.
const OURS = ['0x0fd93e1e27B2599207726e59456E13b76645c4da', '0xc6231f23ED545e226f15BBA502fbC3f89720a19f', '0x22DA104f43aa760cE3287DB9074Ece44343A0cF2', '0xd87644902E8551078fEA0882c25EfeDA111B1F28', '0xca7425F218566A7823a7967Ee23eE6E0F7C14f2D'].map((a) => getAddress(a)), STEP = 100, AT_ONCE = 8;
async function rpc(method, params) {
  let last;
  for (let i = 0; i < 7; i++) {
    try { const r = await fetch(NODES[i % 2], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(15000) }).then((x) => x.json()); if ('result' in r && r.result !== null) return r.result; last = r.error?.message || 'empty'; } catch (e) { last = e.message; }
    await new Promise((r) => setTimeout(r, 400 * (i + 1)));
  }
  throw new Error(`${method}: ${last}`);
}
const hex = (n) => `0x${n.toString(16)}`, head = Number(await rpc('eth_blockNumber', [])) - 20;
const old = process.argv.includes('--all') ? null : (() => { try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return null; } })();
const state = old?.core === core ? old : { core, read: v2.countersign.block - 1, safes: {} };
const ranges = []; for (let b = state.read + 1; b <= head; b += STEP) ranges.push([b, Math.min(b + STEP - 1, head)]);
console.log(`Reading blocks ${state.read + 1} to ${head} (${ranges.length} questions)`);
const logs = []; let next = 0;
await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (next < ranges.length) { const [a, b] = ranges[next++]; logs.push(...await rpc('eth_getLogs', [{ address: core, fromBlock: hex(a), toBlock: hex(b) }])); } }));
logs.sort((a, b) => Number(a.blockNumber) - Number(b.blockNumber) || Number(a.logIndex) - Number(b.logIndex));
const days = new Map(), dayOf = async (block) => { if (!days.has(block)) days.set(block, new Date(Number((await rpc('eth_getBlockByNumber', [block, false])).timestamp) * 1000).toISOString().slice(0, 10)); return days.get(block); };
for (const l of logs) {
  let e; try { e = decodeEventLog({ abi: C.abi, topics: l.topics, data: l.data }); } catch { continue; }
  const s = (state.safes[e.args.safe] ??= { from: '', protected: '', approvals: {}, regular: 0, exits: 0, left: '' }), day = await dayOf(l.blockNumber);
  if (e.eventName === 'Protected') { s.left = ''; if (!s.protected) { Object.assign(s, { protected: day, tx: l.transactionHash }); } }
  if (e.eventName === 'Countersigned') { s.approvals[day] = (s.approvals[day] || 0) + 1; s.last = { day, tx: l.transactionHash, signers: String(e.args.signers) }; }
  if (e.eventName === 'RuleUsed') s.regular++;
  if (e.eventName === 'EscapeQueued') s.exits++;
  if (e.eventName === 'Left') s.left = day;
}
const owners = parseAbi(['function getOwners() view returns (address[])']);
// The owners of our Safes are ours too, so a Safe that one of them makes later is never counted as somebody else's.
for (const safe of OURS.slice(0, 4)) OURS.push(...decodeFunctionResult({ abi: owners, functionName: 'getOwners', data: await rpc('eth_call', [{ to: safe, data: encodeFunctionData({ abi: owners, functionName: 'getOwners' }) }, 'latest']) }));
for (const s of Object.values(state.safes)) { delete s.group; if (s.protected && !s.from) s.from = getAddress((await rpc('eth_getTransactionByHash', [s.tx])).from); }
const groupOf = (safe, s) => (OURS.includes(getAddress(safe)) ? 'ours' : s.from === getAddress(payer) ? 'demo' : OURS.includes(s.from) ? 'ours' : 'others');
// The website shows these, newest last.
state.outside = Object.entries(state.safes).filter(([a, s]) => s.protected && !s.left && groupOf(a, s) === 'others').map(([a]) => a);
state.read = head; state.at = new Date().toISOString().slice(0, 16) + 'Z'; writeFileSync(FILE, `${JSON.stringify(state, null, 1)}\n`);
const all = Object.entries(state.safes).filter(([, s]) => s.protected);
for (const [g, name] of [['others', 'Protected by accounts that are not ours'], ['demo', 'Made by the public demo'], ['ours', 'Our own test Safes']]) {
  const list = all.filter(([a, s]) => groupOf(a, s) === g), sum = (f) => list.reduce((n, [, s]) => n + f(s), 0), n = (s) => Object.values(s.approvals).reduce((a, b) => a + b, 0);
  console.log(`\n${name}: ${list.length} Safes, ${list.filter(([, s]) => !s.left).length} still protected, ${sum(n)} post-quantum approvals, ${sum((s) => s.regular)} regular payments, ${list.filter(([, s]) => Object.keys(s.approvals).length > 1).length} active on more than one day`);
  if (g === 'others') for (const [a, s] of list) console.log(`  ${a}  protected ${s.protected}${s.left ? `, left ${s.left}` : ''}  approvals ${n(s)} on ${Object.keys(s.approvals).length} days`);
}
console.log(`\nCounted up to block ${head}, ${state.at}. The first group means that the account which switched protection on is none of the ones we list as ours. X Layer cannot say who a person is.`);
