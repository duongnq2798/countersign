// Checks this project's claims against X Layer mainnet, in under a minute. Reads only: no key, no wallet, nothing is sent.
//   npm run verify
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { decodeEventLog, encodeFunctionData, getAddress, toFunctionSelector, toHex, parseAbi, recoverAddress } from 'viem';
import * as C from '../core/countersign.js';
import { health } from '../core/pqc.js';
import { FACTORY } from '../core/create.js';
import { SHELF, readKept } from '../core/pair.js';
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

{
  const seen = async (tx) => Promise.all([rpc('eth_getTransactionByHash', [tx]), rpc('eth_getTransactionReceipt', [tx])]), says = (r, safe) => r.logs.filter((l) => getAddress(l.address) === CORE).map((l) => { try { return decodeEventLog({ abi: C.abi, data: l.data, topics: l.topics }); } catch { return null; } }).filter((e) => e?.args.safe === getAddress(safe));
  const byPhone = (r, safe) => r.status === '0x1' && says(r, safe).some((e) => e.eventName === 'Countersigned' && e.args.signers > 0n && !(e.args.signers >> 255n)), { payer } = JSON.parse(fs.readFileSync(new URL('../src/console/addresses.json', import.meta.url))), ours = new Set([payer, live.deployer, ...owners].filter(Boolean).map((a) => getAddress(a)));
  const people = [['0xae86507F54d817DDf59B610cd2A71FC6D1CD458E', 1000000n, '0x309800b8a35bb3e73fe7be6558323f857ecc3c68eee96838b4a2e604c668f520', '0xe7ccd8f2ffe2b04cbe22ab64efea8fd4fb8c5c07f7ca3422c9e7cd8caa129344', '0x3c9c52a7ec9a210622dcb233f322e56e7f273d35f40c60215ef9f36803a73306'],
    ['0x59f55d8e657D7139255c09578753EaA03988E2D8', 500000n, '0xa55224fd736b8d66bf2c79f57494a472a4d43a91b9acf7d0495c64b962415454', '0x11920b046e0e0f48d0d0dd43b20343c1f748081e6c7d3ba63f44dedfafddd9d9', '0x4843d3d35863a540522656c869cf1a20e7ae032744d9b8f3e9952e927ac25242']]; // the Safe, what was put in (in gwei), and the three transactions
  for (const [i, [safe, gwei, open, put, paid]] of people.entries()) {
    console.log(`\n5.${i + 1} A Safe of somebody else: ${safe} (a person we invited)`);
    const [[to, ro], [tp, rp], [ta, ra]] = [await seen(open), await seen(put), await seen(paid)];
    is('one transaction created it and turned Countersign on, sent by none of our accounts', ro.status === '0x1' && says(ro, safe).some((e) => e.eventName === 'Protected') && !ours.has(getAddress(to.from)), open);
    is(`${Number(gwei) / 1e9} OKB was put in, sent by none of our accounts`, rp.status === '0x1' && getAddress(tp.to) === getAddress(safe) && !ours.has(getAddress(tp.from)) && BigInt(tp.value) === gwei * 10n ** 9n, put);
    is('a payment approved with ML-DSA-65 ran, its fee paid by none of our accounts', byPhone(ra, safe) && !ours.has(getAddress(ta.from)), paid);
  }

  const two = '0xb558Cc96dE59A2EB965b36393A34CAAa6eAAEAab', keptTx = '0x9100feb7c99344a0c5bd46e4cc1105d11456692d4bfb0e5f0de37b43b1e8c90c', bothTx = '0x646e569ab1189a61c96fd7b5fa204e13f8c1ae5198cf2f789c17b4cf0b69378d';
  console.log(`\n5.3 A payment that two approvers signed: ${two} (our own test Safe)`);
  const [[tk, rk], [tb, rb]] = [await seen(keptTx), await seen(bothTx)], place = '0x' + rk.logs.find((l) => getAddress(l.address) === SHELF && l.topics.length === 2).topics[1].slice(26), kept = readKept(await rpc('eth_getCode', [place, 'latest']));
  is('the first approver’s ML-DSA-65 signature is kept on X Layer', rk.status === '0x1' && getAddress(tk.to) === SHELF && !!kept, keptTx);
  is('the payment carries that signature and a second one, and ran', rb.status === '0x1' && !!kept && tb.input.includes(kept.signature.slice(2)) && says(rb, two).some((e) => e.eventName === 'Countersigned' && e.args.signers === 3n), bothTx);

  const demo = '0x6F883bbB9c5AaC23d3770fF47DFda95D7f604a0d', theft = '0x2a9e16d4c6ca80caa13494d16362670039fedcfb23920cfa18d054d3d6c6701a', good = '0x2bfdc30a0431ce00b42df3e0564a27c64d216ff345fbb929e90dbb588899c883';
  console.log(`\n6. The public demo with an iPhone as the lock: ${demo} (our own run; that it was an iPhone is our word)`);
  const [[tt, rt], [, rg]] = [await seen(theft), await seen(good)]; is('the theft with the owners’ keys was refused', getAddress(tt.to) === getAddress(demo) && rt.status === '0x0', theft); is('then a payment approved with ML-DSA-65 ran', byPhone(rg, demo), good);
}

script('7. A Safe whose owner took OKX’s post-quantum upgrade keeps working (simulated on live contracts, nothing sent)', 'test/upgraded-owner.mjs');
script('8. The eight use cases on mainnet: every transaction is played through once more, and three budgets are tried (our own test Safes, nothing sent)', 'test/cases.mjs');
console.log(`\n${n - bad}/${n} checks passed in ${Math.round((Date.now() - began) / 1000)} s`);
process.exit(bad ? 1 : 0);
