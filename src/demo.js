// The demo engine. Runs the real contracts against live X Layer state with eth_call; nothing is sent or stored.
// Injected into that one call: our contracts' code, a step runner, and 5,000 USDT0 for the demo Safe.
import { FUNDS } from './funds.js';
import {
  concat, decodeErrorResult, decodeFunctionResult, encodeFunctionData, getAddress, hashTypedData, keccak256, size, stringToHex,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import * as C from '../core/countersign.js';
import { ownerSignatures, packSignatures, plainTx, safeTxHash } from '../core/safe-tx.js';
import { USDT0, ZERO, abi, call, dec, enc, params, rpc, usdtSlot, word } from './chain.js';

const FACTORY = '0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67', SINGLETON = '0x29fcB43b46531BcA003ddC8FCB67FFE91900C762';
const DEFAULT_HANDLER = '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99', DRIVER = '0xd0000000000000000000000000000000000000aa';
export { FUNDS };

/** @param contracts src/contracts.json  @param pq an object with async create/signMl/signSlh */
export async function createDemo(contracts, pq) {
  const { from, core, handler, coreCreation, handlerRuntime, driver } = contracts;
  const owners = [generatePrivateKey(), generatePrivateKey()].map((key) => ({ key, account: privateKeyToAccount(key) }))
    .sort((a, b) => (BigInt(a.account.address) < BigInt(b.account.address) ? -1 : 1));
  const fresh = () => privateKeyToAccount(generatePrivateKey()).address;
  const thief = fresh(), supplier = fresh();
  const create = enc('createProxyWithNonce', [SINGLETON, enc('setup', [owners.map((o) => o.account.address), 2n, ZERO, '0x', DEFAULT_HANDLER, ZERO, 0n, ZERO]), BigInt(Date.now())]);

  const [safeRaw, coreCode, separator, block, pub] = await Promise.all([
    call(FACTORY, create),
    rpc('eth_call', [{ from, data: coreCreation }, 'latest']),
    call(USDT0, enc('DOMAIN_SEPARATOR')),
    rpc('eth_getBlockByNumber', ['latest', false]),
    pq.create(),
  ]);
  const safe = getAddress('0x' + safeRaw.slice(-40));
  const policy = C.makePolicy(core, { safe, threshold: 1, phones: [{ publicKey: pub.ml }], paper: pub.slh });
  const prove = async (action, subject, key) => {
    const validUntil = Number(block.timestamp) + 86400, d = C.decisionDigest(core, { safe, policy: policy.address, action, subject, validUntil });
    return key === 'paper' ? C.makeProof(policy, validUntil, 'paper', await pq.signSlh(d)) : C.makeProof(policy, validUntil, 'phones', [{ publicKey: pub.ml, signature: await pq.signMl(d) }]);
  };
  /** One transaction signed by both owners, ready for the Safe. */
  const exec = async (calls, nonce) => {
    const tx = plainTx({ ...C.batch(calls), nonce }), h = safeTxHash(safe, tx), sigs = await ownerSignatures(h, await Promise.all(owners.map(async (o) => ({ signature: await o.account.sign({ hash: h }) }))), owners.map((o) => o.account.address));
    return { to: safe, data: C.execCall(tx, packSignatures(sigs, 2)), hash: h };
  };

  async function run(steps) {
    const all = [...steps, ...[safe, thief, supplier].map((a) => ({ to: USDT0, data: enc('balanceOf', [a]) }))];
    const raw = await rpc('eth_call', [
      { from: '0x1111111111111111111111111111111111111111', to: DRIVER, gas: '0x2faf080', data: encodeFunctionData({ abi: driver.abi, functionName: 'run', args: [all.map(({ to, data }) => ({ to, data }))] }) }, 'latest',
      { [DRIVER]: { code: driver.runtime }, [core]: { code: coreCode, nonce: '0x2' }, [handler]: { code: handlerRuntime }, [USDT0]: { stateDiff: { [usdtSlot(safe)]: word(FUNDS) } } },
    ]);
    const res = decodeFunctionResult({ abi: driver.abi, functionName: 'run', data: raw });
    const balances = res.slice(-3).map((r) => BigInt(r.ret));
    return {
      balances: { safe: balances[0], thief: balances[1], supplier: balances[2] },
      results: res.slice(0, -3).map((r) => {
        let reason = '';
        if (!r.ok) try { const e = decodeErrorResult({ abi: C.abi, data: r.ret }); reason = e.errorName === 'Error' ? e.args[0] : e.errorName; } catch { reason = 'reverted'; }
        return { ok: r.ok, gas: Number(r.gas), reason };
      }),
    };
  }

  // The state of the demo is the list of steps that succeeded so far; each action replays it plus one attempt.
  const base = [{ to: FACTORY, data: create }];
  let history = base, nonce = 0n, isOn = false;

  /** Runs new steps on top of the history. `keep` commits them when all succeed. */
  async function attempt(steps, keep) {
    const out = await run([...history, ...steps]);
    const mine = out.results.slice(history.length);
    if (out.results.slice(0, history.length).some((r) => !r.ok)) throw new Error('The demo state could not be replayed.');
    const failed = mine.find((r) => !r.ok);
    if (!failed && keep) history = [...history, ...steps];
    return { ok: !failed, reason: failed?.reason || '', gas: mine.reduce((n, r) => n + r.gas, 0), balances: out.balances };
  }

  const send = (to, amount) => ({ to: USDT0, data: enc('transfer', [to, amount]) });
  const left = async () => (await run(history)).balances.safe;

  async function signedTransfer(amount) {
    const auth = [safe, thief, amount, 0n, BigInt(block.timestamp) + 86400n, generatePrivateKey()];
    const inner = keccak256(concat(['0x1901', separator, keccak256(params(['bytes32', 'address', 'address', 'uint256', 'uint256', 'uint256', 'bytes32'], [keccak256(stringToHex('TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)')), ...auth]))]));
    const h = hashTypedData({ domain: { chainId: 196, verifyingContract: safe }, primaryType: 'SafeMessage', types: { SafeMessage: [{ type: 'bytes', name: 'message' }] }, message: { message: inner } });
    const sigs = concat(await Promise.all(owners.map((o) => o.account.sign({ hash: h }))));
    return { to: USDT0, data: enc('transferWithAuthorization', [...auth, sigs]) };
  }

  // The paper key takes a few seconds to sign. What it signs to be enrolled is known from the start, so it starts now and nobody waits for it later.
  const enrolling = (async () => { const m = C.enrollDigest(core, policy); return [await pq.signMl(m), await pq.signSlh(m)]; })(); enrolling.catch(() => {});

  return {
    safe, thief, supplier, key: pub.ml, block: Number(block.number), owners: owners.map((o) => ({ key: o.key, address: o.account.address })),
    isOn: () => isOn,

    /** kind: 'drain' | 'signed' | 'guard'. Never changes the demo state. */
    async steal(kind) {
      if (kind === 'signed') return attempt([await signedTransfer(await left())], false);
      if (kind === 'guard') return attempt([await exec(C.removeCalls(safe, '1.4.1'), nonce)], false);
      return attempt([await exec([send(thief, await left())], nonce)], false);
    },

    async turnOn() {
      const [a, b] = await enrolling;
      const enroll = { to: core, data: C.enrollCall(policy, b, { [pub.ml]: a }) }, install = await exec(C.installCalls(core, handler, safe, policy.address, '1.4.1'), nonce);
      const r = await attempt([enroll, install], true);
      if (r.ok) { nonce++; isOn = true; }
      return r;
    },

    /** The same owner-signed payment, before anyone approved it. */
    async payUnapproved(amount) { return attempt([await exec([send(supplier, amount)], nonce)], false); },

    /** key: 'phone' (ML-DSA-65) or 'paper' (SLH-DSA). Approves and pays in one transaction. */
    async pay(amount, key) {
      const x = await exec([send(supplier, amount)], nonce), t = performance.now(), proof = await prove('transaction', x.hash, key), signMs = Math.round(performance.now() - t);
      const r = await attempt([{ to: core, data: C.encode('execute', [safe, x.hash, proof, x.data]) }], true);
      if (r.ok) nonce++;
      return { ...r, signMs, signatureBytes: size(proof) - 7 };
    },
  };
}
export { abi };
