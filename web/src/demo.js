// The demo engine. Runs the real contracts against live X Layer state with eth_call; nothing is sent or stored.
// Injected into that one call: our contracts' code, a step runner, and 5,000 USDT0 for the demo Safe.
import {
  concat, decodeErrorResult, decodeFunctionResult, encodeDeployData, encodeFunctionData, getAddress, hashTypedData,
  keccak256, pad, parseAbi, size, stringToHex, toHex,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { USDT0, ZERO, abi, call, dec, enc, params, rpc, usdtSlot, word } from './chain.js';

const FACTORY = '0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67', SINGLETON = '0x29fcB43b46531BcA003ddC8FCB67FFE91900C762';
const MULTISEND = '0x9641d764fc13c8B624c04430C7356C1C7C8102e2', DEFAULT_HANDLER = '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99';
const GUARD = '0x00000000000000000000000000000000c0de5160', HANDLER = '0x00000000000000000000000000000000c0de0a4d', DRIVER = '0xd0000000000000000000000000000000000000aa';
const NONE = pad('0x0');
export const FUNDS = 5_000_000_000n;

const SAFE_TX = { SafeTx: [['address', 'to'], ['uint256', 'value'], ['bytes', 'data'], ['uint8', 'operation'], ['uint256', 'safeTxGas'], ['uint256', 'baseGas'], ['uint256', 'gasPrice'], ['address', 'gasToken'], ['address', 'refundReceiver'], ['uint256', 'nonce']].map(([type, name]) => ({ type, name })) };

/** @param contracts web/src/contracts.json  @param pq an object with async create/signMl/signSlh */
export async function createDemo(contracts, pq) {
  const { Countersign: CS, Handler, Driver } = contracts;
  const g = (functionName, args) => encodeFunctionData({ abi: CS.abi, functionName, args });
  const owners = [generatePrivateKey(), generatePrivateKey()].map((key) => ({ key, account: privateKeyToAccount(key) }))
    .sort((a, b) => (BigInt(a.account.address) < BigInt(b.account.address) ? -1 : 1));
  const fresh = () => privateKeyToAccount(generatePrivateKey()).address;
  const thief = fresh(), supplier = fresh();
  const evilHash = keccak256(generatePrivateKey());
  const create = enc('createProxyWithNonce', [SINGLETON, enc('setup', [owners.map((o) => o.account.address), 2n, ZERO, '0x', DEFAULT_HANDLER, ZERO, 0n, ZERO]), BigInt(Date.now())]);

  const [safeRaw, guardCode, separator, block, pub] = await Promise.all([
    call(FACTORY, create),
    rpc('eth_call', [{ data: encodeDeployData({ abi: CS.abi, bytecode: CS.bytecode, args: [HANDLER] }) }, 'latest', { [HANDLER]: { code: Handler.runtime } }]),
    call(USDT0, enc('DOMAIN_SEPARATOR')),
    rpc('eth_getBlockByNumber', ['latest', false]),
    pq.create(),
  ]);
  const safe = getAddress('0x' + safeRaw.slice(-40));
  const mlHash = keccak256(pub.ml);
  const configId = keccak256(params(['address', 'bytes32', 'bytes32', 'address'], [safe, mlHash, pub.slh, ZERO]));
  const digest = (action, value) => keccak256(params(['string', 'uint256', 'address', 'address', 'bytes32', 'bytes32', 'bytes32'], ['Countersign/v1', 196n, GUARD, safe, configId, keccak256(stringToHex(action)), value]));

  const hash = (x, nonce) => hashTypedData({ domain: { chainId: 196, verifyingContract: safe }, primaryType: 'SafeTx', types: SAFE_TX, message: { to: x.to, value: 0n, data: x.data, operation: x.op || 0, safeTxGas: 0n, baseGas: 0n, gasPrice: 0n, gasToken: ZERO, refundReceiver: ZERO, nonce } });
  const exec = async (x, nonce) => {
    const h = hash(x, nonce);
    const sigs = concat(await Promise.all(owners.map((o) => o.account.sign({ hash: h }))));
    return { to: safe, data: enc('execTransaction', [x.to, 0n, x.data, x.op || 0, 0n, 0n, 0n, ZERO, ZERO, sigs]) };
  };

  const errors = [...CS.abi, ...parseAbi(['error Error(string)'])];
  async function run(steps) {
    const all = [...steps, ...[safe, thief, supplier].map((a) => ({ to: USDT0, data: enc('balanceOf', [a]) }))];
    const raw = await rpc('eth_call', [
      { from: '0x1111111111111111111111111111111111111111', to: DRIVER, gas: '0x2faf080', data: encodeFunctionData({ abi: Driver.abi, functionName: 'run', args: [all] }) }, 'latest',
      { [DRIVER]: { code: Driver.runtime }, [GUARD]: { code: guardCode }, [HANDLER]: { code: Handler.runtime }, [USDT0]: { stateDiff: { [usdtSlot(safe)]: word(FUNDS) } } },
    ]);
    const res = decodeFunctionResult({ abi: Driver.abi, functionName: 'run', data: raw });
    const balances = res.slice(-3).map((r) => BigInt(r.ret));
    return {
      balances: { safe: balances[0], thief: balances[1], supplier: balances[2] },
      results: res.slice(0, -3).map((r) => {
        let reason = '';
        if (!r.ok) try { const e = decodeErrorResult({ abi: errors, data: r.ret }); reason = e.errorName === 'Error' ? e.args[0] : e.errorName; } catch { reason = 'reverted'; }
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

  return {
    safe, thief, supplier, block: Number(block.number), owners: owners.map((o) => ({ key: o.key, address: o.account.address })),
    isOn: () => isOn,

    /** kind: 'drain' | 'signed' | 'guard' | 'keys'. Never changes the demo state. */
    async steal(kind) {
      if (kind === 'signed') return attempt([await signedTransfer(await left())], false);
      if (kind === 'guard') return attempt([await exec({ to: safe, data: enc('setGuard', [ZERO]) }, nonce)], false);
      if (kind === 'keys') return attempt([await exec({ to: GUARD, data: g('configure', [evilHash, evilHash, ZERO]) }, nonce)], false);
      return attempt([await exec(send(thief, await left()), nonce)], false);
    },

    async turnOn() {
      const m = digest('ENROLL', NONE);
      const [a, b] = [await pq.signMl(m), await pq.signSlh(m)];
      const enroll = { to: GUARD, data: g('enroll', [safe, pub.ml, pub.slh, a, b, { account: ZERO, keyHash: NONE, salt: 0n, signature: '0x' }]) };
      const part = (to, data) => concat(['0x00', to, NONE, word(size(data)), data]);
      const install = await exec({ to: MULTISEND, op: 1, data: enc('multiSend', [concat([
        part(safe, enc('setFallbackHandler', [HANDLER])), part(safe, enc('setGuard', [GUARD])), part(GUARD, g('configure', [mlHash, pub.slh, ZERO])),
      ])]) }, nonce);
      const r = await attempt([enroll, install], true);
      if (r.ok) { nonce++; isOn = true; }
      return r;
    },

    /** The same owner-signed payment, before anyone approved it. */
    async payUnapproved(amount) { return attempt([await exec(send(supplier, amount), nonce)], false); },

    /** key: 'phone' (ML-DSA-65) or 'paper' (SLH-DSA). Approves, then runs the owner-signed payment. */
    async pay(amount, key) {
      const x = send(supplier, amount), h = hash(x, nonce), m = digest('APPROVE', h);
      const t = performance.now();
      const signature = key === 'paper' ? await pq.signSlh(m) : await pq.signMl(m);
      const signMs = Math.round(performance.now() - t);
      const r = await attempt([{ to: GUARD, data: g('approve', [safe, h, key === 'paper' ? 1 : 0, signature]) }, await exec(x, nonce)], true);
      if (r.ok) nonce++;
      return { ...r, signMs, signatureBytes: size(signature) };
    },
  };
}
export { abi };
