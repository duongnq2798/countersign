// Protecting a Safe 1.5.0, and making a new one, on a private copy of X Layer. Nothing leaves this computer.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { hashTypedData } from 'viem';
import { approvalKeyFromSeed, paperKeyFromSeed } from 'countersign-pq';
import { encode, escapeTypedData } from '../../../core/countersign.js';
import { createCall } from '../../../core/create.js';
import { ownerSignatures, packSignatures } from '../../../core/safe-tx.js';
import { account, code, privateChain, seed } from './private.mjs';

const A = account().address, B = account().address, USDT0 = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736';

describe('Safe 1.5.0, an existing one and a new one', { concurrency: false }, () => {
  let x; before(async () => { x = await privateChain(9073, { SAFE: '1.5.0' }); }); after(() => x.stop());
  it('is protected with its modules, and pays with an approval', async () => {
    const { cs, safe, owners: [o1, o2] } = x, key = approvalKeyFromSeed(seed()), leaf = paperKeyFromSeed(seed(48)), set = cs.createKeySet({ safe, approvers: [key.publicKey], paperKey: leaf.publicKey, approvalsNeeded: 1 });
    assert.ok(await x.send(await cs.buildEnroll(set, [key, leaf].map((k) => cs.signKeySet(set, k)))));
    const on = await cs.buildProtect(safe, set); assert.deepEqual((await cs.explain(safe, on)).changes.map((c) => c.kind), ['install', 'install', 'install', 'keys']);
    assert.ok(await x.send(await cs.buildRun(safe, on, await x.sign(safe, on, [o1, o2])))); assert.equal((await cs.getSafe(safe)).level, 2);
    const tx = await cs.buildPayment(safe, { to: A, amount: '7', token: 'OKB' }); assert.ok((await cs.check(safe, tx)).missing.some((m) => m.kind === 'funds'));
    const ok = await cs.buildPayment(safe, { to: A, amount: '0.25', token: 'OKB' }); assert.ok(await x.send(await cs.buildExecute(safe, ok, { approvals: await cs.signApproval(safe, ok, key), signatures: await x.sign(safe, ok, [o2, o1]) })));
    assert.equal(BigInt(await x.rpc('eth_getBalance', [A])), 25n * 10n ** 16n);
  });
  it('makes a new Safe that is protected from its first moment', async () => {
    const { cs } = x, [p, q] = [account(), account()], plan = cs.planSafe({ owners: [p.address, q.address], ownerThreshold: 2 }), key = approvalKeyFromSeed(seed()), leaf = paperKeyFromSeed(seed(48)), set = cs.createKeySet({ safe: plan.address, approvers: [key.publicKey], paperKey: leaf.publicKey, approvalsNeeded: 1 });
    const setup = cs.buildNewSafeSetup(plan, set), memberships = [key, leaf].map((k) => cs.signKeySet(set, k));
    await assert.rejects(cs.buildCreateSafe(plan, set, { memberships, signature: (await x.sign(plan.address, setup, [q]))[0] }), code('not-enough-owners'));
    assert.throws(() => cs.buildNewSafeSetup({ ...plan, salt: `0x${'11'.repeat(32)}` }, set), code('bad-input'));
    const [signature] = await x.sign(plan.address, setup, [p]), call = await cs.buildCreateSafe(plan, set, { memberships, signature });
    assert.ok(await x.send(call));
    const s = await cs.getSafe(plan.address); assert.equal(s.protected, true); assert.equal(s.level, 2); assert.equal(s.version, '1.5.0'); assert.deepEqual([...s.owners].sort(), [p.address, q.address].sort()); assert.equal(s.ownerThreshold, 2);
    await assert.rejects(cs.buildCreateSafe(plan, set, { memberships, signature }), code('exists'));
  });
  it('goes on when a stranger already made the empty Safe at that address', async () => {
    const { cs } = x, p = account(), plan = cs.planSafe({ owners: [p.address], ownerThreshold: 1 }), key = approvalKeyFromSeed(seed()), leaf = paperKeyFromSeed(seed(48)), set = cs.createKeySet({ safe: plan.address, approvers: [key.publicKey], paperKey: leaf.publicKey, approvalsNeeded: 1 });
    assert.ok(await x.send(createCall(p.address, plan.salt))); assert.equal((await cs.getSafe(plan.address)).protected, false);
    const [signature] = await x.sign(plan.address, cs.buildNewSafeSetup(plan, set), [p]);
    assert.ok(await x.send(await cs.buildCreateSafe(plan, set, { memberships: [key, leaf].map((k) => cs.signKeySet(set, k)), signature }))); assert.equal((await cs.getSafe(plan.address)).level, 2);
  });
  it('knows when an announced exit can be used', async () => {
    const { cs, safe, owners: [o1, o2] } = x, NONE = '0x0000000000000000000000000000000000000000'; await x.rpc('dev_advance', [5]);
    const s = await cs.getSafe(safe), deadline = s.time + 86400, typed = escapeTypedData(x.info.core, { safe, newPolicy: NONE, since: BigInt(s.state.lastJoint), deadline }), signed = await Promise.all([o1, o2].map(async (o) => ({ signature: await o.signTypedData(typed) })));
    assert.ok(await x.send({ to: x.info.core, data: encode('queueEscape', [safe, NONE, deadline, packSignatures(await ownerSignatures(hashTypedData(typed), signed, s.owners), 2)]) }));
    const leave = { ...(await cs.buildCancel(safe)), data: `0xe19a9dd9${'0'.repeat(64)}` }, signatures = await x.sign(safe, leave, [o1, o2]), early = await cs.check(safe, leave, { signatures });
    assert.equal(early.allowedBy, 'new-approval'); assert.equal(early.ready, false); assert.equal(early.explanation.changes[0].kind, 'removeGuard');
    await x.rpc('dev_advance', [31 * 86400]);
    const r = await cs.check(safe, leave, { signatures }); assert.equal(r.allowedBy, 'exit'); assert.equal(r.ready, true); assert.ok(await x.send(await cs.buildRun(safe, leave, signatures))); assert.equal((await cs.getSafe(safe)).protected, false);
  });
});
