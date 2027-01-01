// Safes whose keys are made but which X Layer has not confirmed yet. The address of a new Safe comes from a random number. If only
// the open page knew that number, a reload would lose it, and money sent to the address early could never be reached. So it is kept
// on this device until the Safe is protected. Nothing here is secret: owners, that number, and a call anyone may send. While a phone
// makes the keys, `policy` is empty and `phone` holds the small purse that pays the phone's fees.
import { safeAddress } from '../../core/create.js';

const AT = 'countersign/opening', MOST = 10;
export function drafts() {
  try { return JSON.parse(localStorage.getItem(AT)).filter((d) => Array.isArray(d.owners) && Number.isInteger(d.threshold) && (/^0x[0-9a-f]{40}$/i.test(d.policy) || (d.policy === '' && /^0x[0-9a-f]{64}$/i.test(d.phone?.key))) && /^0x[0-9a-f]*$/i.test(d.enroll) && safeAddress(d.owners[0], d.salt) === d.safe); } catch { return []; }
}
export const draftOf = (safe) => drafts().find((d) => d.safe.toLowerCase() === String(safe).toLowerCase()) || null;
export function keepDraft(d) {
  localStorage.setItem(AT, JSON.stringify([d, ...drafts().filter((x) => x.safe !== d.safe)].slice(0, MOST)));
  if (!draftOf(d.safe)) throw new Error('storage');
}
export function dropDraft(safe) { try { localStorage.setItem(AT, JSON.stringify(drafts().filter((d) => d.safe !== safe))); } catch { /* it is only offered once more */ } }
