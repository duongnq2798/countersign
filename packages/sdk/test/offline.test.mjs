// What can be tested without any chain: keys, events, watching, and what happens when a node gives no good answer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { encodeAbiParameters, encodeEventTopics, pad, toHex } from 'viem';
import { CHAIN_ID, CONTRACTS, CountersignError, abi, approvalKeyFromSeed, createCountersign, paperKeyFromSeed, paperKeyFromWords, readEvent } from 'countersign-pq';
import { newRoot, paperKey, toWords } from '../../../core/paper.js';
import { mlDsaVerify } from '../../../core/pqc.js';
import { code, seed } from './private.mjs';

const SAFE = '0x0fd93e1e27B2599207726e59456E13b76645c4da', KEYS = '0x550eE3564F1Ea912E2Ea17f9c27bdE02111f0E12', TO = '0x192EF0972fac75C0496F608158020F3f27cb4AeD', HASH = `0x${'ab'.repeat(32)}`, NONE = '0x0000000000000000000000000000000000000000', NOW = 1798890000;
const log = (eventName, args, block = 100, index = 0) => {
  const e = abi.find((x) => x.type === 'event' && x.name === eventName), plain = e.inputs.filter((i) => !i.indexed);
  return { address: CONTRACTS.countersign, topics: encodeEventTopics({ abi, eventName, args: { safe: SAFE, ...args } }), data: encodeAbiParameters(plain, plain.map((i) => args[i.name])), blockNumber: toHex(block), transactionHash: pad(toHex(block)), logIndex: toHex(index) };
};
const wait = async (until) => { for (let i = 0; i < 300 && !until(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(until(), 'waited too long'); };

describe('the package', () => {
  it('uses the contracts that are live', () => {
    const d = JSON.parse(readFileSync(new URL('../../../deployments/v2-196.json', import.meta.url)));
    assert.deepEqual({ ...CONTRACTS }, { countersign: d.countersign.address, handler: d.handler.address }); assert.equal(CHAIN_ID, d.chainId);
  });
  it('ships no claim it cannot keep', () => {
    for (const f of ['../README.md', '../package.json', '../dist/index.js']) { const text = readFileSync(new URL(f, import.meta.url), 'utf8'); assert.doesNotMatch(text, /unhackable|quantum[- ]proof|(?<!not )audited/i, f); }
    assert.match(readFileSync(new URL('../README.md', import.meta.url), 'utf8'), /not audited/i);
  });
});
describe('the README', () => {
  it('names only what is there, and all of it', () => {
    const text = readFileSync(new URL('../README.md', import.meta.url), 'utf8'), has = Object.keys(createCountersign({ client: { request: async () => '0xc4' } }));
    for (const [, m] of text.matchAll(/countersign\.(\w+)\(/g)) assert.ok(has.includes(m), m);
    for (const m of has) if (m !== 'contracts') assert.ok(text.includes(`\`${m}`), `${m} is not in the README`);
  });
});
describe('keys', () => {
  it('come out the same from the same seed, and sign', () => {
    const s = seed(), hex = toHex(s), a = approvalKeyFromSeed(s), b = approvalKeyFromSeed(hex);
    assert.equal(a.publicKey, b.publicKey); assert.equal(a.publicKey.length, 2 + 2 * 1952); assert.equal(toHex(s), hex, 'the seed of the caller is left alone');
    assert.ok(mlDsaVerify(a.publicKey, HASH, a.sign(HASH)));
    assert.deepEqual(Object.keys(a).sort(), ['algorithm', 'kind', 'publicKey', 'sign', 'wipe']); assert.ok(!JSON.stringify(a).includes(hex.slice(2)));
    a.wipe(); assert.throws(() => a.sign(HASH));
  });
  it('are not made from a bad seed', () => {
    for (const bad of [new Uint8Array(32), new Uint8Array(31).map((_, i) => i), 'password', `0x${'ff'.repeat(32)}`, undefined, seed(48)]) assert.throws(() => approvalKeyFromSeed(bad), code('bad-seed'));
    assert.throws(() => paperKeyFromSeed(seed(32)), code('bad-seed'));
  });
  it('read the 24 words that the app prints', () => {
    const root = newRoot(), words = toWords(root), k = paperKeyFromWords(words);
    assert.equal(k.publicKey, paperKey(root).publicKey); assert.equal(k.kind, 'paper');
    assert.throws(() => paperKeyFromWords(words.split(' ').slice(1).join(' ')), (e) => code('bad-seed')(e) && !words.split(' ').slice(1, 4).every((w) => e.message.includes(w)));
  });
});
describe('events', () => {
  const day = 20900, word = (n, flags = 0n) => BigInt(n) | flags;
  for (const [name, args, want] of [
    ['Enrolled', { policy: KEYS }, { keySet: KEYS, urgent: false }], ['Protected', { policy: KEYS }, { keySet: KEYS, urgent: true }],
    ['Countersigned', { safeTxHash: HASH, signers: 0n }, { hash: HASH, by: 'paper', approvers: [] }], ['Countersigned', { safeTxHash: HASH, signers: 5n }, { by: 'approvers', approvers: [0, 2] }], ['Countersigned', { safeTxHash: HASH, signers: 2n ** 256n - 1n }, { by: 'earlier-approval', approvers: [] }],
    ['Decided', { safeTxHash: HASH, decision: word(NOW), signers: 1 }, { verdict: 'approved', validUntil: NOW, by: 'approvers' }], ['Decided', { safeTxHash: HASH, decision: word(NOW, 1n << 49n), signers: 2 }, { verdict: 'refused', validUntil: null, approvers: [1] }],
    ['Decided', { safeTxHash: HASH, decision: word(NOW, 1n << 49n | 1n << 48n), signers: 0 }, { verdict: 'approved', by: 'paper' }], ['Decided', { safeTxHash: HASH, decision: word(0, 1n << 50n), signers: 0 }, { verdict: 'refused', by: 'paper' }],
    ['EscapeQueued', { newPolicy: NONE, readyAt: BigInt(NOW) }, { removesProtection: true, newKeySet: null, readyAt: NOW, urgent: true }], ['EscapeQueued', { newPolicy: KEYS, readyAt: BigInt(NOW) }, { removesProtection: false, newKeySet: KEYS }],
    ['Vetoed', { vetoPowerEndsAt: BigInt(NOW), signers: 1 }, { objectionsUntil: NOW, urgent: true }], ['EscapeUsed', { newPolicy: NONE }, { removesProtection: true, urgent: true }], ['Left', {}, { urgent: true }],
    ['PayeeSet', { token: NONE, to: TO, cap: 5n, period: 2, lastDay: day }, { token: null, to: TO, limit: 5n, period: 'month', until: '2027-03-23' }], ['OrderSet', { ruleId: HASH, runs: 1n, period: 1, lastDay: day }, { ruleId: HASH, runs: 1n, period: 'week' }], ['RuleUsed', { ruleId: HASH, amount: 9n }, { amount: 9n }],
  ]) it(`${name} ${Object.values(want).slice(0, 2).join(' ').slice(0, 40)}`, () => { const e = readEvent(log(name, args, 7, 3)); assert.equal(e.event, name); assert.deepEqual([e.safe, e.block, e.logIndex], [SAFE, 7, 3]); assert.ok(e.text.length > 10); for (const [k, v] of Object.entries(want)) assert.deepEqual(e[k], v, k); });
  it('leaves other logs alone', () => assert.equal(readEvent({ topics: [HASH], data: '0x', blockNumber: '0x1', transactionHash: HASH, logIndex: '0x0' }), null));
});
describe('watching', () => {
  const node = (logs) => { const n = { head: 1000, logs, fail: 0, ranges: [], request: async ({ method, params }) => { if (method === 'eth_chainId') return '0xc4'; if (n.fail-- > 0) throw new Error('busy'); if (method === 'eth_blockNumber') return toHex(n.head); const q = params[0], from = Number(q.fromBlock), to = Number(q.toBlock); n.ranges.push([from, to]); assert.ok(to - from < 100); return n.logs.filter((l) => Number(l.blockNumber) >= from && Number(l.blockNumber) <= to); } }; return n; };
  it('reads long stretches in parts of 100 blocks, in order, without gaps', async () => {
    const n = node([log('Left', {}, 950), log('Protected', { policy: KEYS }, 10), log('Protected', { policy: KEYS }, 950, 1)]), list = await createCountersign({ client: n }).getEvents(SAFE, { fromBlock: 1, toBlock: 950 });
    assert.deepEqual(list.map((e) => [e.block, e.logIndex]), [[10, 0], [950, 0], [950, 1]]); n.ranges.sort((a, b) => a[0] - b[0]); assert.equal(n.ranges[0][0], 1); assert.equal(n.ranges.at(-1)[1], 950); n.ranges.slice(1).forEach((r, i) => assert.equal(r[0], n.ranges[i][1] + 1));
  });
  it('tells each event once, also one that a slow node shows late, and goes on after errors', async () => {
    const n = node([]), got = [], errors = [], blocks = []; let trip = true;
    const stop = createCountersign({ client: n }).watch(SAFE, { every: 5, fromBlock: 990, onEvent: (e) => { if (e.block === 1003 && trip) { trip = false; throw new Error('mail server'); } got.push(e.block); }, onError: (e) => errors.push(e), onBlock: (b) => blocks.push(b) });
    await wait(() => blocks.at(-1) === 997); n.head = 1010; n.logs.push(log('Left', {}, 1003)); await wait(() => got.length === 1);
    assert.equal(errors[0].message, 'mail server'); await wait(() => blocks.at(-1) === 1007);
    n.logs.push(log('Left', {}, 1001)); await wait(() => got.length === 2); n.fail = 2; await wait(() => errors.length >= 2);
    n.head = 1020; n.logs.push(log('Left', {}, 1015)); await wait(() => got.length === 3); await new Promise((r) => setTimeout(r, 60)); stop();
    assert.deepEqual(got, [1003, 1001, 1015]); const asked = n.ranges.length; await new Promise((r) => setTimeout(r, 40)); assert.ok(n.ranges.length <= asked + 1, 'it stops');
  });
});
describe('a node that cannot be trusted to answer', () => {
  it('of another chain is refused', async () => { await assert.rejects(createCountersign({ client: { request: async () => '0x1' } }).getSafe(SAFE), code('wrong-chain')); });
  it('that is silent gives an error, never "not protected"', async () => {
    for (const answer of [async () => { throw new Error('down'); }, async () => '0x']) await assert.rejects(createCountersign({ client: { request: async (q) => (q.method === 'eth_chainId' ? '0xc4' : answer()) } }).getSafe(SAFE), (e) => e instanceof Error && e.code !== 'not-a-safe' && e.code !== 'not-protected');
    // Every single read failed inside an answer that looks fine.
    const empty = encodeAbiParameters([{ type: 'tuple[]', components: [{ type: 'bool' }, { type: 'bytes' }] }], [Array.from({ length: 13 }, () => [false, '0x'])]);
    await assert.rejects(createCountersign({ client: { request: async (q) => (q.method === 'eth_chainId' ? '0xc4' : empty) } }).getSafe(SAFE), code('no-answer'));
  });
  it('has errors of one kind', () => assert.ok(new CountersignError('expired', 'x') instanceof Error));
});
