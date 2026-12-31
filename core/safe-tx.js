// The one definition of a Safe transaction. The web app, the phone, the relay and the tests all use this file, so no two
// parts of the system can disagree about what is being signed. Pure code: no network, no storage.
import { concat, getAddress, hashMessage, hashTypedData, isAddress, isHex, recoverAddress, size, slice, zeroAddress } from 'viem';

export const CHAIN_ID = 196;
const FIELDS = [['address', 'to'], ['uint256', 'value'], ['bytes', 'data'], ['uint8', 'operation'], ['uint256', 'safeTxGas'], ['uint256', 'baseGas'], ['uint256', 'gasPrice'], ['address', 'gasToken'], ['address', 'refundReceiver'], ['uint256', 'nonce']];
const types = { SafeTx: FIELDS.map(([type, name]) => ({ type, name })) };

export class BadInput extends Error {}

const uint = (name, v, max = 2n ** 256n) => {
  if (typeof v === 'number' ? !Number.isSafeInteger(v) : typeof v !== 'bigint' && !(typeof v === 'string' && /^\d{1,78}$/.test(v))) throw new BadInput(`${name} is not a whole number`);
  const n = BigInt(v);
  if (n < 0n || n >= max) throw new BadInput(`${name} is out of range`);
  return n;
};
const addr = (name, v) => { if (typeof v !== 'string' || !isAddress(v, { strict: false })) throw new BadInput(`${name} is not an address`); return getAddress(v); };

/** Turns untrusted input into an exact transaction, or throws. Every field must be present: a missing one is never guessed. */
export function parseTx(raw) {
  if (!raw || typeof raw !== 'object') throw new BadInput('No transaction');
  for (const [, name] of FIELDS) if (raw[name] === undefined || (raw[name] === null && name !== 'data')) throw new BadInput(`${name} is missing`);
  const data = raw.data ?? '0x';
  if (!isHex(data, { strict: true }) || data.length % 2) throw new BadInput('data is not hex');
  return {
    to: addr('to', raw.to), value: uint('value', raw.value), data: data.toLowerCase(), operation: Number(uint('operation', raw.operation, 2n)),
    safeTxGas: uint('safeTxGas', raw.safeTxGas), baseGas: uint('baseGas', raw.baseGas), gasPrice: uint('gasPrice', raw.gasPrice),
    gasToken: addr('gasToken', raw.gasToken), refundReceiver: addr('refundReceiver', raw.refundReceiver), nonce: uint('nonce', raw.nonce),
  };
}

/** A plain transaction: no gas refund, which could carry funds out of the Safe. */
export const plainTx = ({ to, value = 0n, data = '0x', operation = 0, baseGas = 0n, nonce }) =>
  parseTx({ to, value, data, operation, safeTxGas: 0n, baseGas, gasPrice: 0n, gasToken: zeroAddress, refundReceiver: zeroAddress, nonce });

export const safeTxTypedData = (safe, tx) => ({ domain: { chainId: CHAIN_ID, verifyingContract: getAddress(safe) }, primaryType: 'SafeTx', types, message: tx });
export const safeTxHash = (safe, tx) => hashTypedData(safeTxTypedData(safe, tx));

/**
 * Keeps only signatures that really come from a current owner over this exact hash; the service's own claims are ignored.
 * Contract signatures (v = 0) cannot be checked without the chain and are left out. What the chain knows is added by `settle`.
 */
export async function ownerSignatures(hash, confirmations, owners) {
  const known = new Map(owners.map((o) => [getAddress(o), null]));
  for (const c of confirmations || []) {
    const s = c?.signature;
    if (!isHex(s, { strict: true }) || size(s) !== 65) continue;
    const v = Number(slice(s, 64));
    try {
      // v above 30 is Safe's marker for a signature made with eth_sign.
      const signer = v > 30 ? await recoverAddress({ hash: hashMessage({ raw: hash }), signature: concat([slice(s, 0, 64), `0x${(v - 4).toString(16)}`]) })
        : v === 27 || v === 28 ? await recoverAddress({ hash, signature: s }) : null;
      if (signer && known.has(signer)) known.set(signer, s.toLowerCase());
    } catch { /* not a valid curve point */ }
  }
  return listed(known);
}
const listed = (known) => [...known].filter(([, s]) => s).map(([owner, signature]) => ({ owner, signature })).sort((a, b) => (BigInt(a.owner) < BigInt(b.owner) ? -1 : 1));
/** Safe's way to say "this owner approved the hash on-chain with approveHash". */
export const approvedSignature = (owner) => concat([`0x${'0'.repeat(24)}${getAddress(owner).slice(2).toLowerCase()}`, `0x${'0'.repeat(64)}`, '0x01']);
/**
 * Brings signatures in line with the chain. `switchedOff`: owners who turned their ordinary key off in X Layer's EoaPolicy
 * (OKX's post-quantum upgrade). X Layer then rejects even a genuine signature of that key, and one such signature makes the
 * whole Safe transaction fail, so it must not be counted or sent. `approvedBy`: owners whose approveHash is on-chain.
 */
export function settle(signatures, owners, approvedBy = [], switchedOff = []) {
  const off = new Set(switchedOff.map((o) => getAddress(o))), known = new Map(owners.map((o) => [getAddress(o), null]));
  for (const { owner, signature } of signatures) if (known.has(getAddress(owner)) && !off.has(getAddress(owner))) known.set(getAddress(owner), signature);
  for (const o of approvedBy) if (known.has(getAddress(o)) && !known.get(getAddress(o))) known.set(getAddress(o), approvedSignature(o));
  return listed(known);
}

/** One list out of two, each owner once, in the order a Safe demands: by address, lowest first. */
export const join = (a, b) => listed(new Map([...b, ...a].map((x) => [x.owner, x.signature])));
export const packSignatures = (list, threshold) => concat(join(list, []).slice(0, threshold).map((x) => x.signature));
