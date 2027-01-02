// "What if they steal…?": one Safe, two owners, two phones and a paper key. The visitor says which of them a thief holds, and X Layer answers.
// Like the demo above it, this runs the real contracts with one eth_call for each answer. Nothing is sent or stored, and no answer is written here.
import { concat, decodeErrorResult, decodeFunctionResult, encodeFunctionData, getAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import * as C from '../core/countersign.js';
import { ownerSignatures, packSignatures, plainTx, safeTxHash } from '../core/safe-tx.js';
import { USDT0, ZERO, call, enc, rpc, usdtSlot, word } from './chain.js';
import { FUNDS } from './funds.js';

const FACTORY = '0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67', SINGLETON = '0x29fcB43b46531BcA003ddC8FCB67FFE91900C762';
const HANDLER = '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99', DRIVER = '0xd0000000000000000000000000000000000000aa';

/** @returns { steal, key: the first phone's public key, safe }  @param contracts src/contracts.json  @param pq the worker of the demo: async create, signMl, second, signMl2, signSlh */
export async function createBench(contracts, pq) {
  const { from, core, handler, coreCreation, handlerRuntime, driver } = contracts;
  const owners = [generatePrivateKey(), generatePrivateKey()].map((k) => privateKeyToAccount(k)).sort((a, b) => (BigInt(a.address) < BigInt(b.address) ? -1 : 1));
  const thief = privateKeyToAccount(generatePrivateKey()).address;
  const create = enc('createProxyWithNonce', [SINGLETON, enc('setup', [owners.map((o) => o.address), 2n, ZERO, '0x', HANDLER, ZERO, 0n, ZERO]), BigInt(Date.now())]);
  const [raw, coreCode, block, one, two] = await Promise.all([call(FACTORY, create), rpc('eth_call', [{ from, data: coreCreation }, 'latest']), rpc('eth_getBlockByNumber', ['latest', false]), pq.create(), pq.second()]);
  const safe = getAddress('0x' + raw.slice(-40)), until = Number(block.timestamp) + 30 * 86400, phones = [one.ml, two];
  const sets = [1, 2].map((threshold) => C.makePolicy(core, { safe, threshold, phones: phones.map((publicKey) => ({ publicKey })), paper: one.slh }));
  const exec = async (calls, nonce, held) => {
    const tx = plainTx({ ...C.batch(calls), nonce }), hash = safeTxHash(safe, tx), who = owners.filter((_, i) => held[i]);
    const sigs = await ownerSignatures(hash, await Promise.all(who.map(async (o) => ({ signature: await o.sign({ hash }) }))), owners.map((o) => o.address));
    return { to: safe, hash, data: C.execCall(tx, who.length ? packSignatures(sigs, who.length) : '0x') };
  };
  const turnOn = await Promise.all(sets.map((p) => exec(C.installCalls(core, handler, safe, p.address, '1.4.1'), 0n, [true, true])));

  const kept = new Map(), once = (name, digest, sign) => { const k = name + digest; if (!kept.has(k)) kept.set(k, sign(digest)); return kept.get(k); }; // the same theft needs the same signature, and the paper key is slow
  /**
   * The thief tries to take everything, in the best way these keys allow.
   * @param held { owners: [bool, bool], phones: [bool, bool], paper: bool }  @param both must both phones approve?
   */
  async function steal(held, both) {
    const p = sets[+both], x = await exec([{ to: USDT0, data: enc('transfer', [thief, FUNDS]) }], 1n, held.owners);
    const digest = C.decisionDigest(core, { safe, policy: p.address, action: 'transaction', subject: x.hash, validUntil: until }), mine = phones.filter((_, i) => held.phones[i]);
    const proof = held.paper ? C.makeProof(p, until, 'paper', await once('paper', digest, pq.signSlh))
      : mine.length ? C.makeProof(p, until, 'phones', await Promise.all(mine.slice(0, p.threshold).map(async (publicKey) => ({ publicKey, signature: await (publicKey === phones[0] ? once('one', digest, pq.signMl) : once('two', digest, pq.signMl2)) })))) : null;
    const go = proof ? { to: core, data: C.encode('execute', [safe, x.hash, proof, x.data]) } : x;
    const steps = [{ to: FACTORY, data: create }, turnOn[+both], go, { to: USDT0, data: enc('balanceOf', [thief]) }].map(({ to, data }) => ({ to, data }));
    const out = decodeFunctionResult({ abi: driver.abi, functionName: 'run', data: await rpc('eth_call', [
      { from: '0x1111111111111111111111111111111111111111', to: DRIVER, gas: '0x2faf080', data: encodeFunctionData({ abi: driver.abi, functionName: 'run', args: [steps] }) }, 'latest',
      // The key set is put there as it would stand after it was enrolled: its code is the list of keys, and its address commits to them.
      { [DRIVER]: { code: driver.runtime }, [core]: { code: coreCode, nonce: '0x2' }, [handler]: { code: handlerRuntime }, [p.address]: { code: concat(['0x00', p.body]) }, [USDT0]: { stateDiff: { [usdtSlot(safe)]: word(FUNDS) } } },
    ]) });
    if (!out[0].ok || !out[1].ok) throw new Error('the Safe of this demo could not be set up');
    const taken = BigInt(out[3].ret) === FUNDS; let reason = '';
    if (!out[2].ok) try { const e = decodeErrorResult({ abi: C.abi, data: out[2].ret }); reason = e.errorName === 'Error' ? e.args[0] : e.errorName; } catch { reason = 'reverted'; }
    if (out[2].ok !== taken) throw new Error('the answer and the balances do not agree');
    return { taken, reason, block: Number(block.number) };
  }
  return { steal, key: one.ml, safe };
}
