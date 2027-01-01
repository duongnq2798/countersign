// What the page of a Safe may say, and what it may not. Pure code: no network, no storage.
// Two rules stand above the others. "Refused" is said only for our contract's own reason, from a Safe whose guard is our contract.
// And what this page cannot judge, it does not judge: it says so, and why.
import { getAddress, isAddress, toFunctionSelector, zeroAddress } from 'viem';
import { CORE } from '../../core/live.js';
import { TOKENS } from '../../core/tokens.js';
import { V1 } from '../check.js';

/** The reason our guard gives, as the bytes a refused call returns. */
export const REASON = 'PostQuantumApprovalRequired', NEEDED = toFunctionSelector(`${REASON}()`);

/** Finds the one address in what somebody typed or pasted: alone, with a short chain name before it, or inside a link. */
export function readInput(text) {
  const found = [...new Set(String(text ?? '').match(/0x[0-9a-f]{40}(?![0-9a-f])/gi) || [])];
  if (found.length !== 1) return { bad: 'form' };
  const [a] = found, mixed = /[a-f]/.test(a.slice(2)) && /[A-F]/.test(a.slice(2));
  // Capital letters are a check sum. A wrong one means that a character was changed, and the page would show a stranger's Safe.
  return mixed && !isAddress(a) ? { bad: 'typo' } : { address: getAddress(a.toLowerCase()) };
}

/** How many owners pay with an ordinary key. Only such a key can be stolen and used by itself. */
export const ordinaryOf = (f) => f.owners.filter((o) => f.kinds[o] === 'ordinary').length;

/**
 * @param f what readAddress gave for a Safe
 * @returns { is, why } is: 'open' owner keys alone are enough · 'shut' our guard stands in the way · 'leaving' an exit is open right now, and
 *   owners may take the guard off · 'changing' the same for new approval keys · 'half' our guard is on without keys · 'unknown', with the reasons in `why`
 */
export function judge(f, core = CORE) {
  const ours = f.guard === getAddress(core), ordinary = ordinaryOf(f), why = [];
  if (!f.tested) return { is: 'unknown', why: ['version'] }; // nothing else such a contract says can be relied on
  if (f.guard === null || f.modules === null) return { is: 'unknown', why: ['silent'] };
  if (ours && f.level > 0) return { is: !f.exit.usable ? 'shut' : f.exit.newPolicy === zeroAddress ? 'leaving' : 'changing', why };
  if (ours) return { is: 'half', why };
  if (f.modules.length) why.push('modules');
  if (f.guard === getAddress(V1)) why.push('old'); else if (f.guard !== zeroAddress) why.push('guard');
  // Enough ordinary keys among the owners: then a thief needs no others.
  if (ordinary < f.threshold && !Object.keys(f.kinds).length) why.push('many');
  else if (ordinary < f.threshold) { if (Object.values(f.kinds).includes('off')) why.push('upgraded'); if (Object.values(f.kinds).includes('contract')) why.push('contracts'); }
  return { is: why.length ? 'unknown' : 'open', why };
}

/** Very rough prices in dollars. They decide only which amount is written on the order, never a word or a number. */
const ROUGH = { OKB: 90, WOKB: 90, WETH: 3000, xETH: 3000, xBTC: 90000, xSOL: 150 };
const worth = ({ token, amount }) => { const t = TOKENS[token] || { symbol: 'OKB', decimals: 18 }; return (Number(amount) / 10 ** t.decimals) * (ROUGH[t.symbol] || 1); };
/** What a thief would take: everything that can be read, the largest first. Of an empty Safe he takes the Safe. `silent`: tokens that did not answer. */
export function loot(f) {
  const all = Object.entries(f.holds).filter(([, n]) => n > 0n).map(([token, amount]) => ({ token, amount })).sort((a, b) => worth(b) - worth(a));
  return { kind: all.length ? 'money' : 'owner', all, silent: Object.keys(f.holds).filter((t) => f.holds[t] === null) };
}

/** One simulated theft. `got`: what the thief holds afterwards, or whether he is now an owner who needs nobody else. */
export function readTheft({ ok, data, got, owner }) {
  if (ok) return owner || got?.some((x) => x.amount > 0n) ? 'taken' : 'unknown';
  return data === NEEDED ? 'refused' : 'unknown';
}
/**
 * The theft on a protected Safe, as it is now. `guard` and `level` were asked in the same call, just before it: owners can take Countersign
 * off while the page is open, and then neither a refusal nor a theft says anything about Countersign. `left`: with an exit open, the thief leaves first.
 */
export const readNow = (r, core = CORE) => (r.guard === getAddress(core) && r.level > 0 && r.left !== false ? readTheft(r) : 'unknown');
/** The same Safe with Countersign turned on first. It counts only when the contract itself then calls the Safe protected. */
export const readTurnedOn = (r) => (r.enrolled && r.installed && r.level > 0 && r.theft ? readTheft(r.theft) : 'unknown');

/** The parts after #, which our mainnet demo writes. A part that is not a transaction's hash is dropped. */
export function readHash(hash) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, '')), one = (k) => { const v = q.get(k); return v && /^0x[0-9a-f]{64}$/i.test(v) ? v.toLowerCase() : null; };
  return { theft: one('theft'), paid: one('paid') };
}

/** Regular payments that owners can still make alone. `frozen`: somebody objected, so none of them works for now. */
export const activeRules = (list, now, frozen) => (frozen ? [] : list.filter(({ rule }) => rule && rule[0] > 0n && Math.floor(now / 86400) <= Number(rule[3])));
/** The number of the day, week or calendar month a day is in, as the contract counts them. */
const periodOf = (day, kind) => { const d = new Date(day * 864e5); return kind === 0 ? day : kind === 1 ? Math.floor((day + 3) / 7) : d.getUTCFullYear() * 12 + d.getUTCMonth(); };
/**
 * Can owner keys alone send out everything this Safe holds, over time, by payments that were approved before? They go to the payees of
 * those payments only. `list`: what activeRules gave, each with what is `left` in this period.
 */
export function coveredBy(list, f) {
  const today = Math.floor(f.now / 86400), reach = {}, add = (token, n) => { const k = token || zeroAddress; reach[k] = (reach[k] || 0n) + n; };
  for (const { a, rule, left } of list) {
    const all = left + rule[0] * BigInt(periodOf(Number(rule[3]), rule[4]) - periodOf(today, rule[4])); // later periods start full
    if (a.kind === 'budget') add(a.token, all); else for (const x of a.inner?.actions || []) if (x.kind === 'send') add(x.token.address, x.amount * all);
  }
  const held = Object.entries(f.holds).filter(([, n]) => n > 0n);
  return held.length > 0 && held.every(([token, n]) => (reach[token] || 0n) >= n);
}
