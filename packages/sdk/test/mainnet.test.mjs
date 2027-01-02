// Against the live contract on X Layer mainnet. Reads only: it needs no key and sends nothing. The whole life of a new Safe is tried in
// one eth_call, with keys made here, so the deployed code and X Layer's own verifiers say what they think of this package's calls.
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { approvalKeyFromSeed, createCountersign, paperKeyFromSeed } from 'countersign-pq';
import { decisionDigest, encode, execCall, makePolicy, makeProof } from '../../../core/countersign.js';
import { plainTx, safeTxHash } from '../../../core/safe-tx.js';
import { account, code, seed } from './private.mjs';

const cs = createCountersign(), OURS = '0x0fd93e1e27B2599207726e59456E13b76645c4da', PAIR = '0xb558Cc96dE59A2EB965b36393A34CAAa6eAAEAab';

it('reads our own test Safes', async () => {
  const [a, b] = await Promise.all([cs.getSafe(OURS), cs.getSafe(PAIR)]);
  assert.equal(a.protected, true); assert.equal(a.version, '1.4.1'); assert.equal(a.approvalsNeeded, 1); assert.ok(a.nonce >= 8n);
  assert.equal(b.protected, true); assert.equal(b.level, 2); assert.equal(b.keySet.approvers.length, 2);
});
it('reads events that happened, and a budget', async () => {
  const e = await cs.getEvents(OURS, { fromBlock: 79948042, toBlock: 79949041 }), of = (n) => e.filter((x) => x.event === n);
  assert.ok(of('Protected').length >= 1, `${e.map((x) => x.event)}`); assert.ok(e.every((x) => x.safe === OURS));
  const [set] = of('PayeeSet'); { const b = await cs.getBudget(OURS, { token: set.token ?? 'OKB', to: set.to }); assert.equal(b.limit, set.limit); assert.equal(b.until, set.until); }
});
it('a payment nobody approved is missing signatures and an approval', async () => {
  const r = await cs.check(OURS, await cs.buildPayment(OURS, { to: account().address, amount: '0.000001', token: 'OKB' }));
  assert.equal(r.ready, false); assert.deepEqual(r.missing.filter((m) => m.kind !== 'funds').map((m) => m.kind), ['owner-signatures', 'approval']);
});
it('the live contract takes a new Safe, refuses the owners alone, and takes an approval', async () => {
  const [o1, o2] = [account(), account()], k1 = approvalKeyFromSeed(seed()), k2 = approvalKeyFromSeed(seed()), paper = paperKeyFromSeed(seed(48)), plan = cs.planSafe({ owners: [o1.address, o2.address], ownerThreshold: 2 });
  const set = cs.createKeySet({ safe: plan.address, approvers: [k1.publicKey, k2.publicKey], paperKey: paper.publicKey, approvalsNeeded: 2 }), setup = cs.buildNewSafeSetup(plan, set);
  const create = await cs.buildCreateSafe(plan, set, { memberships: [k1, k2, paper].map((k) => cs.signKeySet(set, k)), signature: await o1.signTypedData(cs.ownerTypedData(plan.address, setup)) });
  assert.deepEqual(await cs.simulate(create), { ok: true, reason: null, meaning: null });
  // The Safe is not on the chain, so what comes after it is put together from core/, which the package uses for the same bytes.
  const { countersign } = cs.contracts, policy = makePolicy(countersign, { safe: plan.address, threshold: 2, phones: [{ publicKey: k1.publicKey }, { publicKey: k2.publicKey }], paper: paper.publicKey }), until = Math.floor(Date.now() / 1000) + 3600;
  const tx = plainTx({ to: plan.address, nonce: 1n }), hash = safeTxHash(plan.address, tx), digest = decisionDigest(countersign, { safe: plan.address, policy: policy.address, action: 'transaction', subject: hash, validUntil: until });
  const owners = `0x${(await Promise.all([o1, o2].sort((a, b) => (BigInt(a.address) < BigInt(b.address) ? -1 : 1)).map((o) => o.signTypedData(cs.ownerTypedData(plan.address, tx))))).map((s) => s.slice(2)).join('')}`, run = execCall(tx, owners), by = (...keys) => makeProof(policy, until, 'phones', keys.map((k) => ({ publicKey: k.publicKey, signature: k.sign(digest) })));
  const call = (data, to = countersign) => ({ to, data, value: 0n }), execute = (proof) => call(encode('execute', [plan.address, hash, proof, run]));
  const r = await cs.simulate([create, call(run, plan.address), execute(by(k1)), execute(by(k1, k2)), execute(by(k1, k2))]);
  assert.deepEqual(r.map((x) => x.reason), [null, 'PostQuantumApprovalRequired', 'BadSignature', null, r[4].reason]); assert.equal(r[4].ok, false);
  assert.equal((await cs.simulate([create, execute(makeProof(policy, until, 'paper', paper.sign(digest)))]))[1].ok, true);
});
it('marks a token that is not on the list, with its full address', async () => {
  const OTHER = '0xE7E553Cd128F0011777323A0b44a7b96EA1CB540', tx = await cs.buildPayment(OURS, { to: account().address, amount: '1.5', token: OTHER }), e = await cs.explain(OURS, tx);
  assert.equal(e.understood, true); assert.equal(e.payments[0].token.unlisted, true); assert.ok(e.lines[0].includes(`(unlisted token ${OTHER})`)); assert.equal((await cs.getToken('USDT0')).unlisted, false);
  await assert.rejects(cs.getToken(OURS), code('bad-input'));
});
it('does not take an address that is no Safe for one', async () => { await assert.rejects(cs.getSafe('0x779Ded0c9e1022225f8E0630b35a9b54bE713736'), code('not-a-safe')); });
