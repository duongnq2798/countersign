// Post-quantum keys of the demo. Runs in a worker in the browser because an SLH-DSA signature takes about a second.
import { mlDsaKey, slhDsaKey } from '../../core/pqc.js';

let phone, paper;
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
export const pq = {
  create(seeds = { ml: random(32), slh: random(48) }) {
    phone = mlDsaKey(seeds.ml); paper = slhDsaKey(seeds.slh);
    return { ml: phone.publicKey, slh: paper.publicKey };
  },
  signMl: (digest) => phone.sign(digest),
  signSlh: (digest) => paper.sign(digest),
};
