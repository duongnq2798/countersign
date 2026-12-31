// Key work runs here: an SLH-DSA signature takes about a second and would freeze the page. Secrets stay in this thread only
// for the length of one call.
import { mlDsaKey } from '../../../core/pqc.js';
import { fromWords, newRoot, paperKey, toWords } from '../../../core/paper.js';
const use = (key, fn) => { try { return fn(key); } finally { key.wipe(); } };
const jobs = {
  phonePublic: ({ seed }) => use(mlDsaKey(seed), (k) => k.publicKey),
  phoneSign: ({ seed, digest }) => use(mlDsaKey(seed), (k) => k.sign(digest)),
  paperNew: () => { const root = newRoot(), words = toWords(root); return { words, publicKey: use(paperKey(root), (k) => k.publicKey) }; },
  paperPublic: ({ words }) => use(paperKey(fromWords(words)), (k) => k.publicKey),
  paperSign: ({ words, digest }) => use(paperKey(fromWords(words)), (k) => k.sign(digest)),
};
self.onmessage = ({ data: { id, job, arg } }) => { try { self.postMessage({ id, ok: jobs[job](arg || {}) }); } catch (e) { self.postMessage({ id, error: e.message }); } };
