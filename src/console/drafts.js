// Safes whose keys are made but which X Layer has not confirmed yet. The address of a new Safe comes from a random number. If only
// the open page knew that number, a reload would lose it, and money sent to the address early could never be reached. So it is kept
// on this device until the Safe is protected. Nothing here is secret: owners, that number, and a call anyone may send. While a phone
// makes the keys, `policy` is empty and `phone` holds the small purse that pays the phone's fees.
import { safeAddress } from '../../core/create.js';

const AT = 'countersign/opening', MOST = 20;
export function drafts() {
  try { return JSON.parse(localStorage.getItem(AT)).filter((d) => Array.isArray(d.owners) && Number.isInteger(d.threshold) && (/^0x[0-9a-f]{40}$/i.test(d.policy) || (d.policy === '' && /^0x[0-9a-f]{64}$/i.test(d.phone?.key))) && /^0x[0-9a-f]*$/i.test(d.enroll) && safeAddress(d.owners[0], d.salt) === d.safe); } catch { return []; }
}
export const draftOf = (safe) => drafts().find((d) => d.safe.toLowerCase() === String(safe).toLowerCase()) || null;
export function keepDraft(d) {
  const all = [d, ...drafts().filter((x) => x.safe !== d.safe)];
  // One that nobody has paid anything for goes first.
  while (all.length > MOST) { const i = all.findLastIndex((x) => x !== d && x.phone && !x.phone.paid && !x.policy); all.splice(i < 0 ? all.length - 1 : i, 1); }
  localStorage.setItem(AT, JSON.stringify(all));
  if (!draftOf(d.safe)) throw new Error('storage');
}
export function dropDraft(safe) { try { localStorage.setItem(AT, JSON.stringify(drafts().filter((d) => d.safe !== safe))); } catch { /* it is only offered once more */ } }
/** A second approver in the making. On the device that approves now: the small purse in the code, and from where to look for the answer. */
const SECOND = 'countersign/second', JOINED = 'countersign/joined';
const store = (at) => { const all = () => { try { return JSON.parse(localStorage.getItem(at)) || {}; } catch { return {}; } }; return { of: (safe) => all()[safe] || null, keep: (safe, v) => { const { [safe]: _, ...rest } = all(); localStorage.setItem(at, JSON.stringify(v ? { ...rest, [safe]: v } : rest)); } }; };
export const asking = store(SECOND);
/** On the new device: the key set that its key would belong to, and what it has to send. Only public parts. */
export const joining = store(JOINED);
/** On the phone: the key set it made for a new Safe, and whether it is on X Layer yet. Only public parts. What a link says about it does not count. */
const MADE = 'countersign/made';
const allMade = () => { try { return JSON.parse(localStorage.getItem(MADE)) || {}; } catch { return {}; } };
export const madeHere = (safe) => allMade()[safe] || null;
export function keepMade(safe, m) { localStorage.setItem(MADE, JSON.stringify({ ...allMade(), [safe]: m })); if (!madeHere(safe)) throw new Error('storage'); }
