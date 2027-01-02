// Budgets, payrolls, objections and new keys, on a private copy of X Layer. Nothing leaves this computer.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { encodeFunctionData, hashTypedData, parseAbi } from 'viem';
import { approvalKeyFromSeed, paperKeyFromSeed } from 'countersign-pq';
import { encode, escapeTypedData } from '../../../core/countersign.js';
import { packSignatures, ownerSignatures } from '../../../core/safe-tx.js';
import { account, code, later, privateChain, seed } from './private.mjs';

const DAY = 86400;
const A = account().address, B = account().address, USDT0 = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736';

describe('rules and keys of a Safe 1.4.1', { concurrency: false }, () => {
  let x, cs, safe, o1, o2, o3, one, two, paper, keySet;
  const both = async (tx) => { const first = await cs.signApproval(safe, tx, one); return [first, await cs.signApproval(safe, tx, two, { joins: JSON.parse(JSON.stringify(first)) })]; };
  const approveAndRun = async (tx) => { const call = await cs.buildExecute(safe, tx, { approvals: await both(tx), signatures: await x.sign(safe, tx, [o2, o1]) }); assert.deepEqual(await cs.simulate(call), { ok: true, reason: null, meaning: null }); assert.ok(await x.send(call)); };
  const usdt = async (who) => BigInt(await x.rpc('eth_call', [{ to: USDT0, data: encodeFunctionData({ abi: parseAbi(['function balanceOf(address)']), args: [who] }) }, 'latest']));
  before(async () => { x = await privateChain(9072); ({ cs, safe } = x); [o1, o2, o3] = x.owners; one = approvalKeyFromSeed(seed()); two = approvalKeyFromSeed(seed()); paper = paperKeyFromSeed(seed(48)); });
  after(() => { assert.deepEqual([...x.asked].filter((m) => !['eth_chainId', 'eth_call', 'eth_getCode', 'eth_blockNumber', 'eth_getLogs'].includes(m)), [], 'the package only ever reads'); x.stop(); });

  it('is protected', async () => {
    keySet = cs.createKeySet({ safe, approvers: [one.publicKey, two.publicKey], paperKey: paper.publicKey, approvalsNeeded: 2 });
    assert.ok(await x.send(await cs.buildEnroll(keySet, [one, two, paper].map((k) => cs.signKeySet(keySet, k)))));
    const tx = await cs.buildProtect(safe, keySet); assert.ok(await x.send(await cs.buildRun(safe, tx, await x.sign(safe, tx, [o1, o2])))); assert.equal((await cs.getSafe(safe)).protected, true);
  });
  it('keeps to a budget', async () => {
    const set = await cs.buildBudget(safe, { token: 'USDT0', to: B, limit: '100', period: 'month', until: later(60) }), e = await cs.explain(safe, set);
    assert.match(e.lines[0], new RegExp(`^Let the owners alone pay ${B} up to 100 USDT0 each month, until ${later(60)}$`));
    assert.equal(await cs.getBudget(safe, { token: 'USDT0', to: B }), null); await approveAndRun(set);
    const pay = await cs.buildPayment(safe, { to: B, amount: '60', token: 'USDT0' }), signatures = await x.sign(safe, pay, [o1, o2]), r = await cs.check(safe, pay, { signatures });
    assert.equal(r.allowedBy, 'budget'); assert.equal(r.ready, true); assert.ok(await x.send(await cs.buildRun(safe, pay, signatures)));
    const b = await cs.getBudget(safe, { token: 'USDT0', to: B });
    assert.deepEqual([b.limit, b.used, b.left, b.period, b.until, b.active], [100_000000n, 60_000000n, 40_000000n, 'month', later(60), true]);
    const more = await cs.buildPayment(safe, { to: B, amount: '60', token: 'USDT0' }), s2 = await x.sign(safe, more, [o1, o2]);
    assert.deepEqual((await cs.check(safe, more, { signatures: s2 })).missing.map((m) => m.kind), ['approval']); assert.equal(await x.send(await cs.buildRun(safe, more, s2)), false);
    await approveAndRun(await cs.buildEndBudget(safe, { token: 'USDT0', to: B })); assert.equal(await cs.getBudget(safe, { token: 'USDT0', to: B }), null);
    await assert.rejects(cs.buildEndBudget(safe, { token: 'USDT0', to: B }), code('no-rule'));
  });
  it('runs a payroll as often as allowed, and ends it', async () => {
    const payments = [{ to: A, amount: '20', token: 'USDT0' }, { to: B, amount: '30', token: 'USDT0' }], set = await cs.buildPayroll(safe, { payments, period: 'month', until: later(90) }), e = await cs.explain(safe, set);
    assert.equal(e.understood, true); assert.equal(e.changes[0].kind, 'payroll'); assert.equal(e.changes[0].payments.length, 2); assert.equal(e.payments.length, 0);
    await approveAndRun(set); assert.equal((await cs.getPayroll(safe, payments)).left, 1);
    const run = await cs.buildPayment(safe, payments), signatures = await x.sign(safe, run, [o1, o3]), was = await usdt(B);
    assert.equal((await cs.check(safe, run, { signatures })).allowedBy, 'payroll'); assert.ok(await x.send(await cs.buildRun(safe, run, signatures))); assert.equal(await usdt(B) - was, 30_000000n);
    const p = await cs.getPayroll(safe, payments); assert.deepEqual([p.runs, p.used, p.left], [1, 1, 0]);
    const again = await cs.buildPayment(safe, payments), s2 = await x.sign(safe, again, [o1, o3]); assert.equal((await cs.check(safe, again, { signatures: s2 })).allowedBy, 'new-approval'); assert.equal(await x.send(await cs.buildRun(safe, again, s2)), false);
    assert.equal(await cs.getPayroll(safe, [...payments].reverse()), null, 'another order is another list');
    await approveAndRun(await cs.buildEndPayroll(safe, { payments })); assert.equal(await cs.getPayroll(safe, payments), null);
  });
  it('stops an announced exit, once for each signature', async () => {
    await x.rpc('dev_advance', [5]); // the contract takes no announcement in the very second of an approval
    const s0 = await cs.getSafe(safe), deadline = s0.time + 6 * DAY, typed = escapeTypedData(x.info.core, { safe, newPolicy: '0x0000000000000000000000000000000000000000', since: BigInt(Math.max(s0.state.lastJoint, s0.state.vetoedAt)), deadline });
    const signed = await Promise.all([o1, o2].map(async (o) => ({ signature: await o.signTypedData(typed) })));
    const announce = { to: x.info.core, value: 0n, data: encode('queueEscape', [safe, typed.message.newPolicy, deadline, packSignatures(await ownerSignatures(hashTypedData(typed), signed, s0.owners), 2)]) };
    assert.deepEqual(await cs.simulate(announce), { ok: true, reason: null, meaning: null }, `read at ${s0.time}, last approved at ${s0.state.lastJoint}`); assert.ok(await x.send(announce));
    const s1 = await cs.getSafe(safe); assert.equal(s1.exit.removesProtection, true); assert.equal(s1.exit.usableNow, false); assert.equal(s1.rulesFrozen, false);
    const no = await cs.signObjection(safe, one); assert.ok(await x.send(await cs.buildVeto(safe, no)));
    const s2 = await cs.getSafe(safe); assert.equal(s2.exit, null); assert.equal(s2.rulesFrozen, true); assert.ok(s2.objectionsUntil > s2.time + 29 * DAY);
    await assert.rejects(cs.buildVeto(safe, no), code('bad-approval'));
  });
  it('changes the keys, which ends every earlier approval, and turns protection off', async () => {
    const { nonce } = await cs.getSafe(safe), next = await cs.buildPayment(safe, { to: A, amount: '1', token: 'USDT0' }, { nonce: nonce + 1n }), old = await cs.signApproval(safe, next, paper), only = cs.createKeySet({ safe, approvers: [two.publicKey], paperKey: paper.publicKey, approvalsNeeded: 1 });
    assert.ok(await x.send(await cs.buildEnroll(only, [two, paper].map((k) => cs.signKeySet(only, k)))));
    const change = await cs.buildChangeKeys(safe, only); assert.match((await cs.explain(safe, change)).lines[0], new RegExp(only.address)); await approveAndRun(change);
    const s = await cs.getSafe(safe); assert.equal(s.generation, 1); assert.equal(s.approvalsNeeded, 1); assert.equal(s.rulesFrozen, false);
    await assert.rejects(cs.buildExecute(safe, next, { approvals: old, signatures: await x.sign(safe, next, [o1, o2]) }), code('bad-approval'));
    await assert.rejects(cs.signApproval(safe, next, one), code('wrong-key'));
    const off = await cs.buildUnprotect(safe), yes = await cs.signApproval(safe, off, two);
    assert.ok(await x.send(await cs.buildExecute(safe, off, { approvals: yes, signatures: await x.sign(safe, off, [o1, o2]) })));
    const end = await cs.getSafe(safe); assert.equal(end.protected, false); assert.equal(end.guard, null); assert.equal(end.keySet, null);
  });
});
