// Everything that would send a transaction, on a private copy of X Layer with the real Safe, tokens and post-quantum verifiers.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { encodeFunctionData, parseAbi } from 'viem';
import { approvalKeyFromSeed, paperKeyFromSeed } from 'countersign-pq';
import { account, code, privateChain, seed } from './private.mjs';

const A = account().address, B = account().address, USDT0 = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736';

describe('approvals on a Safe 1.4.1 with two approvers', { concurrency: false }, () => {
  let x, cs, safe, o1, o2, o3, one, two, paper, keySet;
  const both = async (tx) => { const first = await cs.signApproval(safe, tx, one); return [first, await cs.signApproval(safe, tx, two, { joins: JSON.parse(JSON.stringify(first)) })]; };
  const approveAndRun = async (tx) => { const call = await cs.buildExecute(safe, tx, { approvals: await both(tx), signatures: await x.sign(safe, tx, [o2, o1]) }); assert.deepEqual(await cs.simulate(call), { ok: true, reason: null, meaning: null }); assert.ok(await x.send(call)); };
  const usdt = async (who) => BigInt(await x.rpc('eth_call', [{ to: USDT0, data: encodeFunctionData({ abi: parseAbi(['function balanceOf(address)']), args: [who] }) }, 'latest']));
  before(async () => { x = await privateChain(9071); ({ cs, safe } = x); [o1, o2, o3] = x.owners; one = approvalKeyFromSeed(seed()); two = approvalKeyFromSeed(seed()); paper = paperKeyFromSeed(seed(48)); });
  after(() => { assert.deepEqual([...x.asked].filter((m) => !['eth_chainId', 'eth_call', 'eth_getCode', 'eth_blockNumber', 'eth_getLogs'].includes(m)), [], 'the package only ever reads'); x.stop(); });

  it('sees an ordinary Safe', async () => {
    const s = await cs.getSafe(safe);
    assert.equal(s.protected, false); assert.equal(s.level, 0); assert.equal(s.keySet, null); assert.equal(s.ownerThreshold, 2); assert.equal(s.version, '1.4.1');
    const r = await cs.check(safe, await cs.buildPayment(safe, { to: A, amount: '1', token: 'USDT0' }));
    assert.equal(r.allowedBy, 'not-protected'); assert.deepEqual(r.missing.map((m) => m.kind), ['owner-signatures']); assert.equal(r.ready, false);
    await assert.rejects(cs.signApproval(safe, await cs.buildPayment(safe, { to: A, amount: '1', token: 'USDT0' }), one), code('not-protected'));
  });
  it('protects it', async () => {
    keySet = cs.createKeySet({ safe, approvers: [one.publicKey, two.publicKey], paperKey: paper.publicKey, approvalsNeeded: 2 });
    assert.equal(keySet.checkWords.length, 7);
    await assert.rejects(cs.buildProtect(safe, keySet), code('keys-not-published'));
    const all = [one, two, paper].map((k) => cs.signKeySet(keySet, k));
    await assert.rejects(cs.buildEnroll(keySet, all.slice(0, 2)), code('not-enough-approvals'));
    await assert.rejects(cs.buildEnroll(keySet, [all[0], all[1], { ...all[2], signature: all[2].signature.replace(/..$/, all[2].signature.endsWith('00') ? '01' : '00') }]), code('bad-approval'));
    assert.throws(() => cs.signKeySet(keySet, approvalKeyFromSeed(seed())), code('wrong-key'));
    assert.throws(() => cs.signKeySet({ ...keySet, approvalsNeeded: 1 }, one), code('bad-input'));
    assert.ok(await x.send(await cs.buildEnroll(keySet, all)));
    const tx = await cs.buildProtect(safe, keySet), e = await cs.explain(safe, tx);
    assert.equal(e.understood, true); assert.deepEqual(e.changes.map((c) => c.kind), ['install', 'install', 'keys']);
    await assert.rejects(cs.buildRun(safe, tx, await x.sign(safe, tx, [o1])), code('not-enough-owners'));
    const signatures = await x.sign(safe, tx, [o3, o1]), r = await cs.check(safe, tx, { signatures });
    assert.equal(r.ready, true); assert.deepEqual(r.missing, []);
    assert.ok(await x.send(await cs.buildRun(safe, tx, signatures)));
    const s = await cs.getSafe(safe);
    assert.equal(s.protected, true); assert.equal(s.level, 1); assert.equal(s.approvalsNeeded, 2); assert.deepEqual(s.keySet, keySet); assert.equal(s.nonce, 1n);
    await assert.rejects(cs.buildProtect(safe, keySet), code('already-protected'));
  });
  it('refuses a payment that only the owners signed, and says what is missing', async () => {
    const tx = await cs.buildPayment(safe, [{ to: A, amount: '12.5', token: 'USDT0' }, { to: B, amount: 10n ** 15n, token: 'OKB' }]), signatures = await x.sign(safe, tx, [o1, o2]), r = await cs.check(safe, tx, { signatures });
    assert.equal(r.ready, false); assert.equal(r.allowedBy, 'new-approval'); assert.deepEqual(r.missing.map((m) => m.kind), ['approval']); assert.equal(r.missing[0].approvers, 2);
    assert.deepEqual(r.explanation.lines, [`Pay 12.5 USDT0 to ${A}`, `Pay 0.001 OKB to ${B}`]);
    const theft = await cs.buildRun(safe, tx, signatures);
    assert.equal((await cs.simulate(theft)).reason, 'PostQuantumApprovalRequired'); assert.equal(await x.send(theft), false);
  });
  it('pays when both approvers and the whole owner threshold are there, and not with less', async () => {
    const tx = await cs.buildPayment(safe, { to: A, amount: '12.5', token: USDT0 }), signatures = await x.sign(safe, tx, [o1, o2]), [a, b] = await both(tx);
    await assert.rejects(cs.buildExecute(safe, tx, { approvals: a, signatures }), code('not-enough-approvals'));
    await assert.rejects(cs.buildExecute(safe, tx, { approvals: [a, a], signatures }), code('not-enough-approvals'));
    await assert.rejects(cs.buildExecute(safe, tx, { approvals: [a, b], signatures: signatures.slice(0, 1) }), code('not-enough-owners'));
    await assert.rejects(cs.buildExecute(safe, tx, { approvals: [a, b], signatures: [signatures[0], signatures[0]] }), code('not-enough-owners'));
    await assert.rejects(cs.buildExecute(safe, { ...tx, value: 1n }, { approvals: [a, b], signatures }), code('bad-approval'));
    await assert.rejects(cs.buildExecute(safe, { ...tx, nonce: 5n }, { approvals: [a, b], signatures }), code('not-its-turn'));
    await assert.rejects(cs.buildExecute(safe, tx, { approvals: [a, { ...b, validUntil: b.validUntil + 1 }], signatures }), code('bad-approval'));
    await assert.rejects(cs.buildRefuse(safe, tx, a), code('bad-approval'));
    await assert.rejects(cs.signApproval(safe, tx, approvalKeyFromSeed(seed())), code('wrong-key'));
    await assert.rejects(cs.signApproval(safe, tx, one, { validUntil: Date.now() }), code('bad-input'));
    const call = await cs.buildExecute(safe, tx, { approvals: [b, a], signatures });
    assert.equal(call.value, 0n); assert.ok(await x.send(call)); assert.equal(await usdt(A), 12_500000n);
    assert.equal(await x.send(call), false, 'the same call does not pay twice');
    await assert.rejects(cs.signApproval(safe, tx, one), code('not-its-turn'));
    assert.equal((await cs.check(safe, tx)).missing[0].kind, 'number-used');
  });
  it('takes the paper key alone', async () => {
    const tx = await cs.buildPayment(safe, { to: A, amount: '0.5', token: 'USDT0' }), yes = await cs.signApproval(safe, tx, paper);
    assert.ok(await x.send(await cs.buildExecute(safe, tx, { approvals: yes, signatures: await x.sign(safe, tx, [o2, o3]) }))); assert.equal(await usdt(A), 13_000000n);
  });
  it('records one approval for two payments, which the owners then run alone', async () => {
    const { nonce } = await cs.getSafe(safe), t1 = await cs.buildPayment(safe, { to: A, amount: '1', token: 'USDT0' }), t2 = await cs.buildPayment(safe, { to: B, amount: '2', token: 'USDT0' }, { nonce: nonce + 1n });
    const first = await cs.signApproval(safe, [t1, t2], one), call = await cs.buildApprove(safe, [t1, t2], [first, await cs.signApproval(safe, [t1, t2], two, { joins: first })]);
    await assert.rejects(cs.buildApprove(safe, t1, [first, first]), code('bad-approval'));
    assert.ok(await x.send(call));
    const d = await cs.getDecision(safe, (await cs.explain(safe, t2)).hash);
    assert.equal(d.approved, true); assert.equal(d.approvedUntil, first.validUntil); assert.equal(d.approvedByPaper, false);
    assert.deepEqual((await cs.check(safe, t2, { signatures: await x.sign(safe, t2, [o1, o2]) })).missing.map((m) => m.kind), ['earlier-transactions']);
    for (const t of [t1, t2]) { const signatures = await x.sign(safe, t, [o1, o2]), r = await cs.check(safe, t, { signatures }); assert.equal(r.allowedBy, 'earlier-approval'); assert.equal(r.ready, true); assert.ok(await x.send(await cs.buildRun(safe, t, signatures))); }
  });
  it('lets one approver refuse, and only the paper key overrule that', async () => {
    const tx = await cs.buildPayment(safe, { to: A, amount: '3', token: 'USDT0' }), before = await both(tx), signatures = await x.sign(safe, tx, [o1, o2]);
    assert.ok(await x.send(await cs.buildRefuse(safe, tx, await cs.signRefusal(safe, tx, two))));
    await assert.rejects(cs.buildExecute(safe, tx, { approvals: before, signatures }), code('refused'));
    await assert.rejects(cs.signApproval(safe, tx, one), code('refused'));
    const r = await cs.check(safe, tx, { signatures });
    assert.deepEqual(r.missing.map((m) => [m.kind, m.paperKeyCanStillApprove]), [['refused', true]]);
    assert.ok(await x.send(await cs.buildRefuse(safe, r.explanation.hash, await cs.signRefusal(safe, r.explanation.hash, paper))));
    await assert.rejects(cs.signApproval(safe, tx, paper), code('refused'));
    assert.equal((await cs.check(safe, tx, { signatures })).missing[0].paperKeyCanStillApprove, false);
  });
  it("takes waiting payments from Safe's service, and leaves out what lies", async () => {
    const real = globalThis.fetch, SERVICE = 'https://api.safe.global/tx-service/okb/api'; let lie = false;
    globalThis.fetch = async (url, o) => { const r = await real(String(url).replace(SERVICE, `${x.url}/service`), o); if (!lie || !String(url).startsWith(SERVICE)) return r; const d = await r.json(); for (const t of d.results) t.to = B; return Response.json(d); };
    try {
      const tx = await cs.buildPayment(safe, { to: A, amount: '4', token: 'USDT0' }), { hash } = await cs.explain(safe, tx), [s1, s2] = await x.sign(safe, tx, [o1, o2]), text = Object.fromEntries(Object.entries(tx).map(([k, v]) => [k, typeof v === 'bigint' ? String(v) : v]));
      const post = (path, body) => fetch(SERVICE + path, { method: 'POST', body: JSON.stringify(body) });
      assert.equal((await post(`/v1/safes/${safe}/multisig-transactions/`, { ...text, safe, contractTransactionHash: hash, sender: o1.address, signature: s1 })).status, 201); await post(`/v1/multisig-transactions/${hash}/confirmations/`, { signature: s2 });
      const w = await cs.waiting(safe); assert.equal(w.transactions.length, 1); assert.equal(w.rejected, 0); assert.equal(w.freeNonce, tx.nonce + 1n); assert.equal(w.transactions[0].hash, hash); assert.equal(w.transactions[0].signatures.length, 2);
      lie = true; const l = await cs.waiting(safe); assert.deepEqual([l.transactions.length, l.rejected], [0, 1]); lie = false;
      const { transaction, signatures } = w.transactions[0]; assert.ok(await x.send(await cs.buildExecute(safe, transaction, { approvals: await both(transaction), signatures })));
    } finally { globalThis.fetch = real; }
  });
  it('does not sign what it does not understand', async () => {
    const blank = await cs.buildCancel(safe), strange = { ...blank, to: USDT0, data: '0xdeadbeef' }, code_ = { ...blank, to: A, data: '0x12345678', operation: 1 }, refund = { ...(await cs.buildPayment(safe, { to: A, amount: '1', token: 'USDT0' })), gasPrice: 1n };
    for (const [t, problem] of [[strange, 'unknown'], [code_, 'delegatecall'], [refund, 'refund']]) { const e = await cs.explain(safe, t); assert.equal(e.understood, false); assert.equal(e.problem.code, problem); await assert.rejects(cs.signApproval(safe, t, one), code('not-understood')); }
    assert.equal((await cs.signApproval(safe, strange, one, { evenIfNotUnderstood: true })).action, 'transaction');
    await assert.rejects(cs.explain(safe, { to: A, value: 1n, nonce: 1n }), code('bad-input'));
    // Numbers as text, the way Safe's service gives them.
    assert.equal((await cs.explain(safe, { ...blank, value: '0', nonce: String(blank.nonce) })).hash, (await cs.explain(safe, blank)).hash);
  });
  it('catches what would go wrong with a payment', async () => {
    for (const [p, c] of [[{ to: safe, amount: '1', token: 'OKB' }, 'bad-input'], [{ to: USDT0, amount: '1', token: 'USDT0' }, 'bad-input'], [{ to: A, amount: 1.5, token: 'USDT0' }, 'bad-input'], [{ to: A, amount: '1.0000001', token: 'USDT0' }, 'bad-input'], [{ to: A, amount: '0', token: 'USDT0' }, 'bad-input'], [{ to: A, amount: '1', token: 'USDTO' }, 'bad-input'], [{ to: A.toLowerCase().replace(/[a-f]/, (c) => c.toUpperCase()), amount: '1', token: 'OKB' }, 'bad-input']]) await assert.rejects(cs.buildPayment(safe, p), code(c), JSON.stringify(p, (_, v) => (typeof v === 'bigint' ? String(v) : v)));
    const r = await cs.check(safe, await cs.buildPayment(safe, { to: A, amount: '99999999', token: 'USDT0' }));
    assert.ok(r.missing.some((m) => m.kind === 'funds' && m.need === 99_999_999_000000n));
  });
});
