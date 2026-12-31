// Payments, or owner signatures on them, that Safe's service did not take: because it was down, because the Safe is so new that
// it does not know it yet, or because the owner approved on-chain. An owner's agreement is final, so it is kept on this device
// until the service lists it or the payment's number has passed: shown with the others, and its number is not used again.
import { safeTxHash } from '../../core/safe-tx.js';

const at = (safe) => `countersign/unlisted/${safe.toLowerCase()}`;
const read = (safe) => { try { const l = JSON.parse(localStorage.getItem(at(safe))); return Array.isArray(l) ? l : []; } catch { return []; } };
const write = (safe, list) => { try { list.length ? localStorage.setItem(at(safe), JSON.stringify(list.slice(-50))) : localStorage.removeItem(at(safe)); } catch { /* private window: the page's link still carries the payment */ } };
/** @param signatures owner signatures over this payment, added to those already kept */
export function remember(safe, tx, signatures = []) {
  const hash = safeTxHash(safe, tx), plain = Object.fromEntries(Object.entries(tx).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v])), list = read(safe), had = list.find((x) => x.safeTxHash === hash)?.confirmations?.map((c) => c.signature) || [];
  write(safe, [...list.filter((x) => x.safeTxHash !== hash), { ...plain, safe, safeTxHash: hash, confirmations: [...new Set([...had, ...signatures])].map((signature) => ({ signature })) }]);
}
/** In the shape of the service's own records, so they go through the same checks. */
export const unlisted = (safe) => read(safe);
export const forget = (safe, gone) => { const l = read(safe), keep = l.filter((x) => !gone(x)); if (keep.length !== l.length) write(safe, keep); };
