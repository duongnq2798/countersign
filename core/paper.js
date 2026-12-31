// The paper key: 32 random bytes written as 24 words. It is the only root of recovery, and it is not a wallet phrase.
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { entropyToMnemonic, mnemonicToEntropy } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english';
import { slhDsaKey } from './pqc.js';

const INFO = new TextEncoder().encode('Countersign/paper/slh-dsa-sha2-128s/v1');
export const WORDS = wordlist;
export const newRoot = () => crypto.getRandomValues(new Uint8Array(32));
export const toWords = (root) => entropyToMnemonic(root, wordlist);

/** Returns the root, or throws when a word is wrong, missing or out of order (the last word carries a checksum). */
export function fromWords(text) {
  const words = text.toLowerCase().normalize('NFKD').split(/[^a-z]+/).filter(Boolean);
  if (words.length !== 24) throw new Error('needs 24 words');
  return mnemonicToEntropy(words.join(' '), wordlist);
}

/** The words only encode the root. The usual wallet derivation is not used, so typing them into a wallet opens nothing. */
export function paperKey(root) {
  const seed = hkdf(sha256, root, undefined, INFO, 48), key = slhDsaKey(seed);
  seed.fill(0);
  return key;
}
