import { hexToBytes, isHex, type Hex } from 'viem';
import { fromWords, mlDsaKey, paperKeyFromRoot, slhDsaKey, type Signer } from './core.js';
import { fail } from './errors.js';

/** A key in memory. It is never stored or sent. `wipe()` overwrites the secret as far as JavaScript allows. */
export interface Key {
  readonly kind: 'approver' | 'paper';
  readonly algorithm: 'ML-DSA-65' | 'SLH-DSA-SHA2-128s';
  readonly publicKey: Hex;
  /** Signs one 32-byte digest. The methods of this package call it. Calling it yourself signs something nobody has checked. */
  sign(digest: Hex): Hex;
  wipe(): void;
}

function bytes(seed: Uint8Array | Hex, size: number): Uint8Array {
  const b = typeof seed === 'string' && isHex(seed, { strict: true }) && seed.length === 2 + size * 2 ? hexToBytes(seed) : seed instanceof Uint8Array ? Uint8Array.from(seed) : null;
  if (!b || b.length !== size) return fail('bad-seed', `The seed must be ${size} random bytes, as a Uint8Array or as 0x-hex`);
  // An empty buffer or a placeholder would make a key that anybody can make again.
  if (b.every((x) => x === b[0])) return fail('bad-seed', 'The seed is not random: every byte is the same');
  return b;
}
const wrap = (kind: Key['kind'], algorithm: Key['algorithm'], s: Signer): Key => Object.freeze({ kind, algorithm, publicKey: s.publicKey.toLowerCase() as Hex, sign: s.sign, wipe: s.wipe });

/** An everyday approval key (ML-DSA-65) from 32 random bytes that you keep. The same seed always gives the same key. */
export function approvalKeyFromSeed(seed: Uint8Array | Hex): Key { const b = bytes(seed, 32); try { return wrap('approver', 'ML-DSA-65', mlDsaKey(b)); } finally { b.fill(0); } }
/** A paper key (SLH-DSA-SHA2-128s) from 48 random bytes that you keep. Signing with it takes a second or more and blocks the thread. */
export function paperKeyFromSeed(seed: Uint8Array | Hex): Key { const b = bytes(seed, 48); try { return wrap('paper', 'SLH-DSA-SHA2-128s', slhDsaKey(b)); } finally { b.fill(0); } }
/** The paper key that the Countersign app printed as 24 words. Throws when a word is wrong, missing or out of order. */
export function paperKeyFromWords(words: string): Key {
  let root: Uint8Array;
  try { root = fromWords(words); } catch { return fail('bad-seed', 'These are not the 24 words of a paper key'); } // never repeats the words
  try { return wrap('paper', 'SLH-DSA-SHA2-128s', paperKeyFromRoot(root)); } finally { root.fill(0); }
}
