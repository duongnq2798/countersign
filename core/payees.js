// Has this Safe paid that address before? Worked out from what it ran. The list comes from Safe's service, which is not trusted, so
// a payment only counts once X Layer's own receipt shows that very payment, and "first" is only said when every number so far is
// accounted for. A warning needs less: an earlier payee that only looks the same is named even when its payment could not be confirmed.
// Pure code: no network, no storage.
import { getAddress } from 'viem';

const key = (a) => a.toLowerCase();
/** The same first four and last four characters, and yet another address: what people see of an address when they only glance at it. */
export const looksLike = (a, b) => key(a) !== key(b) && key(a).slice(0, 6) === key(b).slice(0, 6) && key(a).slice(-4) === key(b).slice(-4);
/** An address in pieces, marked where it differs from the other one. */
export function differences(a, b) {
  const out = [], mine = getAddress(a), x = key(a), y = key(b);
  for (let i = 0; i < mine.length; i++) { const diff = x[i] !== y[i], last = out.at(-1); if (last && last.diff === diff) last.text += mine[i]; else out.push({ text: mine[i], diff }); }
  return out;
}

/** One payment in one transaction. A transaction alone is not enough: a made-up payment could point at the receipt of a real one. */
export const runId = (x) => `${x.chain}/${x.hash}`;
/** How many receipts are read for one address. Above that it is "at least". */
export const ENOUGH = 20;
/**
 * @param list what the Safe ran: [{ nonce, chain, hash, to: [addresses it paid], clear }]. clear: every step of it was understood
 * @param nonce the Safe's number now, as X Layer says it  @param more the service has older ones that are not in the list
 */
export function pastPayees(list, { nonce, more = false, modules = false }) {
  const of = new Map(), numbers = new Set();
  let checked = 0, clear = true;
  for (const x of [...list].sort((a, b) => (a.nonce > b.nonce ? -1 : 1))) {
    if (numbers.has(x.nonce)) clear = false; // one number runs once, so one of the two is not true
    numbers.add(x.nonce); if (x.to.length) checked++; if (!x.clear) clear = false;
    for (const a of new Set(x.to.map(key))) of.set(a, [...(of.get(a) || []), x]);
  }
  // A module moves money without using a number, so with one the list can never be whole.
  return { of, checked, whole: clear && !more && !modules && BigInt(numbers.size) === BigInt(nonce) && [...numbers].every((n) => n < nonce) };
}
const alikeTo = (to, past) => [...past.of.keys()].filter((a) => looksLike(a, to));
/** The payments whose receipts are needed to answer for these payees: newest first, and each only once. */
export function toConfirm(payees, past) {
  const most = payees.length === 1 ? ENOUGH : 1;
  return [...new Set(payees.flatMap((to) => [...(past.of.get(key(to)) || []).slice(0, most), ...alikeTo(to, past).flatMap((a) => past.of.get(a).slice(0, 1))]))];
}
/**
 * @param ran Map from runId to true when the receipt shows that the Safe ran this payment, false when it shows that it did not. Anything else: no receipt was read
 * @returns { kind: 'before', times, least, last } | { kind: 'first' } | { kind: 'absent', checked } | { kind: 'unknown' }, each with
 * `alike`: earlier payees that only look the same, `sure` when a receipt confirms one payment to it
 */
export function judgePayee(to, past, ran) {
  const mine = past.of.get(key(to)) || [], yes = mine.filter((x) => ran.get(runId(x))), alike = alikeTo(to, past).map((a) => ({ to: getAddress(a), sure: past.of.get(a).some((x) => ran.get(runId(x))) }));
  const doubt = [...mine, ...alikeTo(to, past).flatMap((a) => past.of.get(a))].some((x) => ran.get(runId(x)) === false);
  if (yes.length) return { kind: 'before', times: yes.length, least: !past.whole || doubt || yes.length < mine.length, last: yes[0], alike };
  if (mine.length) return { kind: 'unknown', alike }; // listed, but no receipt shows it
  if (past.whole && !doubt) return { kind: 'first', alike };
  return past.checked ? { kind: 'absent', checked: past.checked, alike } : { kind: 'unknown', alike };
}
