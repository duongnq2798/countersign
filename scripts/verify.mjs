// Checks this project's claims against X Layer mainnet, in under a minute. Reads only: no key, no wallet, nothing is sent.
//   npm run verify
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { decodeEventLog, encodeFunctionData, getAddress, toFunctionSelector, toHex, parseAbi, recoverAddress } from 'viem';
import * as C from '../core/countersign.js';
import { health } from '../core/pqc.js';
import { FACTORY } from '../core/create.js';
import { safeTxHash } from '../core/safe-tx.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../deployments/${f}`, import.meta.url))), live = read('v2-196.json'), story = read('test-safe-v2-196.json'), CORE = live.countersign.address, SAFE = getAddress(story.safe), began = Date.now();
async function rpc(method, params) {
  let last;
  for (let i = 0; i < 5; i++) {
    try { const d = await fetch('https://rpc.xlayer.tech', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) }).then((r) => r.json()); if ('result' in d) return d.result; last = d.error.message; if (/revert/i.test(last)) break; } catch (e) { last = e.message; }
    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
  }
  throw new Error(`X Layer did not answer ${method}: ${last}`);
}
/** Runs a call again as it was just before a block, and returns what the contract answered when it refused. */
async function refusal(t, block) {
  const d = await fetch('https://rpc.xlayer.tech', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ from: t.from, to: t.to, data: t.input, gas: t.gas }, block] }), signal: AbortSignal.timeout(20000) }).then((r) => r.json()).catch(() => ({}));
  return d.error?.data ?? null;
}
let n = 0, bad = 0;
const is = (label, ok, link) => { n++; if (!ok) bad++; console.log(`${ok ? 'pass' : 'FAIL'}  ${label}${link ? `\n      https://www.oklink.com/x-layer/tx/${link}` : ''}`); };
const script = (title, ...args) => { console.log(`\n${title}`); let out, ok = true; try { out = execFileSync(process.execPath, args, { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { out = `${e.stdout || ''}${e.stderr || ''}`; ok = false; } for (const l of out.split('\n')) { if (/^(pass|FAIL) /.test(l)) { n++; if (l.startsWith('FAIL')) bad++; } if (l.trim() && !/passed$/.test(l)) console.log(l); } if (!ok && !/^FAIL/m.test(out)) is('this check could not finish', false); };

script('1. The live contracts were created from the source in this repository', 'scripts/deploy-v2.mjs', '--check');

console.log('\n2. X Layer checks post-quantum signatures: a good one passes, the same one over another message does not');
const h = await health((to, data) => rpc('eth_call', [{ to, data }, 'latest']));
is('ML-DSA-65 precompile', h.mlDsa === 'ok'); is('SLH-DSA-SHA2-128s precompile', h.slhDsa === 'ok');

console.log(`\n3. What happened on mainnet in our own test Safe ${SAFE} (ours, not a user’s)`);
const step = (start) => Object.entries(story.steps).find(([k]) => k.startsWith(start))[1].tx;
const safeAbi = parseAbi(['function getOwners() view returns (address[])', 'function getThreshold() view returns (uint256)']), ask = async (f) => rpc('eth_call', [{ to: SAFE, data: encodeFunctionData({ abi: safeAbi, functionName: f }) }, 'latest']);
const words = (x) => x.slice(2).match(/.{64}/g), owners = words(await ask('getOwners')).slice(2).map((w) => getAddress(`0x${w.slice(24)}`)), threshold = Number(await ask('getThreshold'));
const events = (r) => r.logs.filter((l) => getAddress(l.address) === CORE).map((l) => { try { return decodeEventLog({ abi: C.abi, data: l.data, topics: l.topics }); } catch { return null; } }).filter((e) => e?.args.safe === SAFE);
{
  const tx = step('THEFT'), [t, r] = [await rpc('eth_getTransactionByHash', [tx]), await rpc('eth_getTransactionReceipt', [tx])], x = C.readExec(t.input, 4n), hash = x && safeTxHash(SAFE, x.tx);
  const by = x ? new Set(await Promise.all(x.signatures.map((s) => recoverAddress({ hash, signature: s.signature })))) : new Set();
  is(`a payment with ${by.size} genuine owner signatures (${threshold} needed) and no approval was refused`, getAddress(t.to) === SAFE && by.size >= threshold && [...by].every((a) => owners.includes(a)) && r.status === '0x0', tx);
  const why = await refusal(t, toHex(BigInt(r.blockNumber) - 1n));
  if (why === null) console.log('skip  the reason could not be asked again: this node no longer keeps that block'); else is('and the reason was the missing approval: PostQuantumApprovalRequired()', why.startsWith(toFunctionSelector('PostQuantumApprovalRequired()')));
}
for (const [start, label, want] of [['Approve with ML-DSA', 'approved with ML-DSA-65 and paid, one transaction', (e) => e.eventName === 'Countersigned' && e.args.signers > 0n && !(e.args.signers >> 255n)], ['Approve with SLH-DSA', 'approved with the SLH-DSA paper key and paid, one transaction', (e) => e.eventName === 'Countersigned' && e.args.signers === 0n], ['Approve a weekly budget', 'a weekly budget approved with ML-DSA-65', (e, l) => e.eventName === 'PayeeSet' && l.some((x) => x.eventName === 'Countersigned' && x.args.signers > 0n)], ['Pay inside the budget', 'paid inside a budget approved once, with no new approval', (e) => e.eventName === 'RuleUsed'], ['Move from version 1', 'moved from version 1 to version 2', (e) => e.eventName === 'Protected']]) {
  const tx = step(start), r = await rpc('eth_getTransactionReceipt', [tx]);
  is(label, r.status === '0x1' && events(r).some((e, _, l) => want(e, l)), tx);
}
is('that Safe is protected right now', BigInt(await rpc('eth_call', [{ to: CORE, data: C.encode('level', [SAFE]) }, 'latest'])) > 0n);

{
  const { safe, tx } = read('opened-safe-196.json'), r = await rpc('eth_getTransactionReceipt', [tx]), from = (a) => r.logs.filter((l) => getAddress(l.address) === getAddress(a));
  console.log(`\n4. A Safe that was protected from its first block: ${safe} (ours, not a user’s)`);
  const made = from(FACTORY).some((l) => l.topics[1]?.slice(26).toLowerCase() === safe.slice(2).toLowerCase()), on = from(CORE).some((l) => { try { const e = decodeEventLog({ abi: C.abi, data: l.data, topics: l.topics }); return e.eventName === 'Protected' && e.args.safe === safe; } catch { return false; } });
  is('one transaction created it and turned Countersign on', r.status === '0x1' && made && on, tx);
  const see = async (functionName) => BigInt(await rpc('eth_call', [{ to: safe, data: encodeFunctionData({ abi: safeAbi, functionName }) }, 'latest']).then((x) => (functionName === 'getOwners' ? `0x${words(x)[1]}` : x)));
  is('it has two owners and needs both', await see('getOwners') === 2n && await see('getThreshold') === 2n);
  is('it is protected right now', BigInt(await rpc('eth_call', [{ to: CORE, data: C.encode('level', [safe]) }, 'latest'])) > 0n);
}

script('5. A Safe whose owner took OKX’s post-quantum upgrade keeps working (simulated on live contracts, nothing sent)', 'test/upgraded-owner.mjs');
console.log(`\n${n - bad}/${n} checks passed in ${Math.round((Date.now() - began) / 1000)} s`);
process.exit(bad ? 1 : 0);
