// Key work runs here: an SLH-DSA signature or a passphrase takes about a second and would freeze the page. Secrets stay in this thread only
// for the length of one call.
import { argon2id } from '@noble/hashes/argon2.js';
import { mlDsaKey, mlDsaVerify } from '../../core/pqc.js';
import { fromWords, newRoot, paperKey, toWords } from '../../core/paper.js';
const use = (key, fn) => { try { return fn(key); } finally { key.wipe(); } };
const jobs = {
  // Slow on purpose: whoever copies the stored key has to pay this for every guess. Changing a number here would lock every key made before.
  phrase: ({ phrase, salt }) => argon2id(new TextEncoder().encode(phrase.normalize('NFKC')), salt, { t: 3, m: 65536, p: 1, dkLen: 32 }),
  phonePublic: ({ seed }) => use(mlDsaKey(seed), (k) => k.publicKey),
  phoneSign: ({ seed, digest }) => use(mlDsaKey(seed), (k) => k.sign(digest)),
  phoneCheck: ({ publicKey, digest, signature }) => mlDsaVerify(publicKey, digest, signature),
  paperNew: () => { const root = newRoot(), words = toWords(root); return { words, publicKey: use(paperKey(root), (k) => k.publicKey) }; },
  paperPublic: ({ words }) => use(paperKey(fromWords(words)), (k) => k.publicKey),
  paperSign: ({ words, digest }) => use(paperKey(fromWords(words)), (k) => k.sign(digest)),
};
self.onmessage = ({ data: { id, job, arg } }) => { try { self.postMessage({ id, ok: jobs[job](arg || {}) }); } catch (e) { self.postMessage({ id, error: e.message }); } };
