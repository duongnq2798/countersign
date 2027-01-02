// The page of use cases: every transaction it shows is run once more on X Layer, and the budgets it lets a visitor try answer as the contract's calendar says.
import fs from 'node:fs';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { decodeFunctionData, decodeFunctionResult, getAddress, zeroAddress } from 'viem';
import * as C from '../core/countersign.js';
import { SHELF, readKept } from '../core/pair.js';
import { rpc } from '../src/chain.js';
import { afterEnd, nextPeriod, replay, tryToPay } from '../src/cases/replay.js';

const d = JSON.parse(fs.readFileSync(new URL('../deployments/cases-196.json', import.meta.url))), begun = Date.now(); let good = 0, all = 0;
const ok = (label, c, x = '') => { all++; if (c) good++; console.log(c ? 'pass' : 'FAIL', label, c ? '' : x); };
const list = Object.entries(d.cases).flatMap(([id, c]) => Object.entries(c.steps).map(([k, s]) => ({ id: `${id}/${k}`, safe: c.safe, s }))), queue = [...list];
let approvals = 0;
await Promise.all(Array.from({ length: 4 }, async () => { for (let x; (x = queue.shift());) { const r = await replay(x.safe, x.s); ok(`${x.id} ends the same way again`, r.same && (r.ours || x.id === 'pair/keep'), JSON.stringify(r)); if ('bare' in r) { approvals++; ok(`${x.id} is refused without its approval`, r.bare === 'PostQuantumApprovalRequired', r.bare); } } }));
ok('47 transactions, 12 of them refused, 10 with an approval', list.length === 47 && list.filter((x) => x.s.refused).length === 12 && approvals === 10, [list.length, approvals].join());

// The first of two approvals is kept by another contract, so its transaction does not name our Safe. It is a real signature of the first phone over the payment that ran next.
{
  const c = d.cases.pair, paid = decodeFunctionData({ abi: C.abi, data: (await rpc('eth_getTransactionByHash', [c.steps.both.tx])).input }).args, receipt = await rpc('eth_getTransactionReceipt', [c.steps.keep.tx]);
  const place = `0x${receipt.logs.find((l) => getAddress(l.address) === SHELF && l.topics.length === 2).topics[1].slice(26)}`, [code, state] = await Promise.all([rpc('eth_getCode', [place, 'latest']), rpc('eth_call', [{ to: d.countersign, data: C.encode('state', [c.safe]) }, 'latest'])]);
  const kept = readKept(code), policy = decodeFunctionResult({ abi: C.abi, functionName: 'state', data: state })[0], phones = C.readPolicy(d.countersign, policy, await rpc('eth_getCode', [policy, 'latest'])).phones, un = (h) => Buffer.from(h.slice(2), 'hex');
  const digest = C.decisionDigest(d.countersign, { safe: c.safe, policy, action: 'transaction', subject: paid[1], validUntil: kept.until }), by = phones.filter((p) => ml_dsa65.verify(un(kept.signature), un(digest), un(p.publicKey)));
  ok('pair/keep holds the genuine ML-DSA-65 signature of one of the two phones over the payment that ran next', by.length === 1, by.length);
  ok('and that payment carries exactly this signature', paid[2].includes(kept.signature.slice(2)), 'another one');
}
const now = Number((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp), { supplier: s, payroll: p, token: t } = d.cases, thief = d.thief, cap = BigInt(s.budget.cap), wages = (f = (x) => x) => p.pays.map(([to, n], i) => [zeroAddress, ...f([to, BigInt(n)], i)]);
const says = async (label, c, pays, time, want) => { const r = await tryToPay(rpc, c, pays, time); ok(label, r.paid === want && (want || r.reason === 'PostQuantumApprovalRequired'), JSON.stringify(r)); };
// A refusal says something about the changed name or address only if the right payment would have gone through at that very moment.
const then = (step) => (method, params) => rpc(method, params.map((x) => (x === 'latest' ? `0x${(step.block - 1).toString(16)}` : x))), fair = async (label, c, step, pays) => { const r = await tryToPay(then(step), c, pays); ok(label, r.paid, JSON.stringify(r)); };
await Promise.all([fair('payroll: with the approved names it would have been paid at that moment', p, p.steps.changed, wages()), fair('supplier: to the approved address it would have been paid at that moment', s, s.steps.bank, [[zeroAddress, s.budget.to, 12n * 10n ** 12n]])]);
const week = nextPeriod('week', now), month = nextPeriod('month', now), sEnd = afterEnd(s.budget.lastDay);
await Promise.all([
  says('supplier: the whole budget next week', s, [[zeroAddress, s.budget.to, cap]], week, week < sEnd), says('supplier: one unit too much', s, [[zeroAddress, s.budget.to, cap + 1n]], week, false), says('supplier: somebody else', s, [[zeroAddress, thief, 1n]], week, false),
  says('supplier: the last second of the budget', s, [[zeroAddress, s.budget.to, cap]], sEnd - 1, true), says('supplier: one second later', s, [[zeroAddress, s.budget.to, cap]], sEnd, false),
  says('payroll: next month', p, wages(), month, month < afterEnd(p.order.lastDay)), says('payroll: one name replaced', p, wages(([to, n], i) => [i ? to : thief, n]), month, false), says('payroll: one amount raised', p, wages(([to, n], i) => [to, i ? n : n + 1n]), month, false), says('payroll: after its last day', p, wages(), afterEnd(p.order.lastDay), false),
  says('token: next month', t, [[t.budget.token, t.budget.to, 6n * 10n ** 12n]], month, month < afterEnd(t.budget.lastDay)), says('token: somebody else', t, [[t.budget.token, thief, 1n]], month, false),
  (async () => { const r = await tryToPay(rpc, t, [[t.budget.token, t.budget.to, cap]], month); ok('token: inside the budget, but more than the Safe holds', !r.paid && r.reason === (month < afterEnd(t.budget.lastDay) ? 'payment' : 'PostQuantumApprovalRequired'), JSON.stringify(r)); })(),
  ...(now < Date.UTC(2027, 0, 4) / 1000 ? [says('supplier: this week is used up', s, [[zeroAddress, s.budget.to, 1n]], 0, false)] : []),
  ...(now < Date.UTC(2027, 1, 1) / 1000 ? [says('payroll: a second time this month', p, wages(), 0, false), says('token: what is left this month', t, [[t.budget.token, t.budget.to, 5n * 10n ** 12n]], 0, true), says('token: a little more than that', t, [[t.budget.token, t.budget.to, 5n * 10n ** 12n + 1n]], 0, false)] : []),
]);
console.log(`\nuse cases ${good}/${all} passed in ${Date.now() - begun} ms`); process.exit(good === all ? 0 : 1);
