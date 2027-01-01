// The one definition of a Safe transaction. The web app, the phone, the relay and the tests all use this file, so no two
// parts of the system can disagree about what is being signed. Pure code: no network, no storage.
import { concat, getAddress, hashMessage, hashTypedData, isAddress, isHex, pad, recoverAddress, size, slice, toHex, zeroAddress } from 'viem';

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
 * Contract signatures (v = 0) cannot be checked without the chain and are left out: see `contractClaims`. What the chain knows is added by `settle`.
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

/** The owners that stand in a sent payment as "approved on-chain". Only the Safe's own record can say whether they did. */
export const approversOf = (list) => list.filter(({ signature: s }) => size(s) === 65 && slice(s, 64) === '0x01').map(({ signature: s }) => getAddress(slice(s, 12, 32)));
/**
 * Who signed a payment that already ran. A Safe reads only as many signatures as it needs, and whoever sends the payment can write
 * anything behind those. So each one has to stand for itself: signed with the key of somebody who is an owner today, approved on-chain
 * (`agreed`), or confirmed by the owner's account before (`known`). @returns { names, all } all: there was nothing else in the list
 */
export async function signersOf(hash, list, { owners, agreed = [], known = [] }) {
  const sure = new Map((await ownerSignatures(hash, list, owners)).map((x) => [x.owner, x.signature])), told = new Set(known.map((x) => x.signature.toLowerCase())), today = new Set(owners.map((o) => getAddress(o)));
  for (const o of approversOf(list)) if (today.has(o) && agreed.includes(o)) sure.set(o, approvedSignature(o));
  for (const { signature } of list) { const c = readContract(signature); if (c && today.has(c.owner) && told.has(c.signature)) sure.set(c.owner, c.signature); }
  return { names: listed(sure), all: list.length > 0 && sure.size === list.length };
}

const word = (n) => toHex(n, { size: 32 }), MOST = 16384; // an OKX account's signature has 5,299 bytes
/**
 * A signature that the owner's own account checks (ERC-1271): owner, where its data starts, v = 0, then the data's length and the data.
 * Alone the data starts at 65, which is also how Safe's service keeps one. Only Safe 1.5.0 asks in the form OKX's accounts answer.
 */
export const contractSignature = (owner, data) => concat([pad(getAddress(owner)), word(65), '0x00', word(size(data)), data]).toLowerCase();
/** Reads one back. Null unless every byte is as above: no other offset, nothing after the data. It says nothing about being valid. */
export function readContract(signature) {
  if (!isHex(signature, { strict: true }) || signature.length % 2 || size(signature) < 97 || size(signature) > 97 + MOST) return null;
  const owner = getAddress(slice(signature, 12, 32)), data = size(signature) > 97 ? slice(signature, 97).toLowerCase() : '0x';
  return contractSignature(owner, data) === signature.toLowerCase() ? { owner, data, signature: signature.toLowerCase() } : null;
}
/** Contract signatures that claim to come from a current owner. Each one still has to be confirmed by that owner's account before it counts. */
export function contractClaims(confirmations, owners) {
  const known = new Set(owners.map((o) => getAddress(o))), out = new Map();
  for (const c of confirmations || []) { const x = readContract(c?.signature); if (x && known.has(x.owner) && out.size < 20) out.set(x.signature, x); }
  return [...out.values()];
}
/**
 * Brings signatures in line with the chain. `switchedOff`: owners who turned their ordinary key off in X Layer's EoaPolicy
 * (OKX's post-quantum upgrade). X Layer then rejects even a genuine signature of that key, and one such signature makes the
 * whole Safe transaction fail, so it must not be counted or sent. `approvedBy`: owners whose approveHash is on-chain.
 * `proven`: contract signatures the owner's account has just confirmed for this hash. No other contract signature counts.
 * An approval goes before one of those: it is short and does not expire.
 */
export function settle(signatures, owners, approvedBy = [], switchedOff = [], proven = []) {
  const off = new Set(switchedOff.map((o) => getAddress(o))), known = new Map(owners.map((o) => [getAddress(o), null]));
  for (const { owner, signature } of signatures) if (known.has(getAddress(owner)) && !off.has(getAddress(owner)) && !readContract(signature)) known.set(getAddress(owner), signature);
  for (const o of approvedBy) if (known.has(getAddress(o)) && !known.get(getAddress(o))) known.set(getAddress(o), approvedSignature(o));
  for (const { signature } of proven) { const c = readContract(signature); if (c && known.has(c.owner) && !known.get(c.owner)) known.set(c.owner, c.signature); }
  return listed(known);
}

/** One list out of two, each owner once, in the order a Safe demands: by address, lowest first. */
export const join = (a, b) => listed(new Map([...b, ...a].map((x) => [x.owner, x.signature])));
/** What a Safe takes: 65 bytes for each owner, then the data of the contract signatures. With more than enough, the long ones are left out first. */
export function packSignatures(list, threshold) {
  const all = join(list, []).map((x) => ({ ...x, c: readContract(x.signature) })), used = new Set([...all.filter((x) => !x.c), ...all.filter((x) => x.c)].slice(0, threshold)), tails = [];
  let at = 65 * used.size;
  const heads = all.filter((x) => used.has(x)).map(({ signature, c }) => { if (!c) return signature; const head = concat([slice(signature, 0, 32), word(at), '0x00']), tail = slice(signature, 65); tails.push(tail); at += size(tail); return head; });
  return concat([...heads, ...tails]);
}
/** The same back into single signatures. It stops at the first one whose data is not really there, so no data is ever read as a signature. */
export function unpackSignatures(blob) {
  const out = [], all = size(blob);
  for (let i = 0, end = all; (i + 1) * 65 <= end; i++) {
    const head = slice(blob, i * 65, i * 65 + 65);
    if (slice(head, 64) !== '0x00') { out.push(head); continue; }
    const at = BigInt(slice(head, 32, 64));
    if (at < BigInt((i + 1) * 65) || at + 32n > BigInt(all)) break;
    const from = Number(at) + 32, len = BigInt(slice(blob, from - 32, from));
    if (len > BigInt(MOST) || BigInt(from) + len > BigInt(all)) break;
    out.push(contractSignature(slice(head, 12, 32), len ? slice(blob, from, from + Number(len)) : '0x')); end = Math.min(end, Number(at));
  }
  return out;
}
