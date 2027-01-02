// Post-quantum keys of the demo. Runs in a worker in the browser because an SLH-DSA signature takes about a second.
import { bytesToHex } from 'viem';
import { ML_DSA, SLH_DSA, mlDsaInput, mlDsaKey, slhDsaInput, slhDsaKey } from '../core/pqc.js';

let phone, paper, other;
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
export const pq = {
  create(seeds = { ml: random(32), slh: random(48) }) {
    phone = mlDsaKey(seeds.ml); paper = slhDsaKey(seeds.slh);
    return { ml: phone.publicKey, slh: paper.publicKey };
  },
  /** The key of a second phone. */
  second() { other = mlDsaKey(random(32)); return other.publicKey; },
  signMl: (digest) => phone.sign(digest), signMl2: (digest) => other.sign(digest),
  signSlh: (digest) => paper.sign(digest),
  /** A new key signs a random message once. `good` asks X Layer about that message, `bad` about the same one with its last digit changed. */
  sample(kind) {
    const [make, size, to, input] = kind === 'ml' ? [mlDsaKey, 32, ML_DSA, mlDsaInput] : [slhDsaKey, 48, SLH_DSA, slhDsaInput];
    const key = make(random(size)), said = bytesToHex(random(32)), other = said.slice(0, -1) + (said.endsWith('0') ? '1' : '0'), s = key.sign(said); key.wipe();
    return { to, good: input(key.publicKey, said, s), bad: input(key.publicKey, other, s) };
  },
};
