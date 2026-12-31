// Payments an owner already approved on-chain that Safe's service did not take. That approval is permanent, so they are kept on
// this device until the service lists them or their number has passed: shown with the others, and their numbers are not reused.
import { safeTxHash } from '../../../core/safe-tx.js';

const at = (safe) => `countersign/unlisted/${safe.toLowerCase()}`;
const read = (safe) => { try { const l = JSON.parse(localStorage.getItem(at(safe))); return Array.isArray(l) ? l : []; } catch { return []; } };
const write = (safe, list) => { try { list.length ? localStorage.setItem(at(safe), JSON.stringify(list.slice(-50))) : localStorage.removeItem(at(safe)); } catch { /* private window: the page's link still carries the payment */ } };
export function remember(safe, tx) {
  const hash = safeTxHash(safe, tx), plain = Object.fromEntries(Object.entries(tx).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v]));
  write(safe, [...read(safe).filter((x) => x.safeTxHash !== hash), { ...plain, safe, safeTxHash: hash, confirmations: [] }]);
}
/** In the shape of the service's own records, so they go through the same checks. */
export const unlisted = (safe) => read(safe);
export const forget = (safe, gone) => { const l = read(safe), keep = l.filter((x) => !gone(x)); if (keep.length !== l.length) write(safe, keep); };
