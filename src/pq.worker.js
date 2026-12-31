import { pq } from './pq.js';
self.onmessage = ({ data: { id, fn, arg } }) => {
  try { self.postMessage({ id, ok: pq[fn](arg) }); } catch (e) { self.postMessage({ id, error: e.message }); }
};
