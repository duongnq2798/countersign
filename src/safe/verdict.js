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

/**
 * @param f what readAddress gave for a Safe
 * @returns { is, why } is: 'open' owner keys alone are enough · 'shut' our guard stands in the way · 'leaving' an exit is open right now ·
 *   'half' our guard is on without keys · 'unknown', with the reasons in `why`
 */
export function judge(f, core = CORE) {
  const ours = f.guard === getAddress(core), ordinary = f.owners.filter((o) => f.kinds[o] === 'ordinary').length, why = [];
  if (!f.tested) return { is: 'unknown', why: ['version'] }; // nothing else such a contract says can be relied on
  if (f.guard === null || f.modules === null) return { is: 'unknown', why: ['silent'] };
  if (ours && f.level > 0) return { is: f.exit.usable ? 'leaving' : 'shut', why };
  if (ours) return { is: 'half', why };
  if (f.modules.length) why.push('modules');
  if (f.guard === getAddress(V1)) why.push('old'); else if (f.guard !== zeroAddress) why.push('guard');
  // Enough ordinary keys among the owners: then a thief needs no others.
  if (ordinary < f.threshold) { if (Object.values(f.kinds).includes('off')) why.push('upgraded'); if (Object.values(f.kinds).includes('contract')) why.push('contracts'); }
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
/** The same Safe with Countersign turned on first. It counts only when the contract itself then calls the Safe protected. */
export const readTurnedOn = (r) => (r.enrolled && r.installed && r.level > 0 && r.theft ? readTheft(r.theft) : 'unknown');

/** The parts after #, which our mainnet demo writes. A part that is not a transaction's hash is dropped. */
export function readHash(hash) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, '')), one = (k) => { const v = q.get(k); return v && /^0x[0-9a-f]{64}$/i.test(v) ? v.toLowerCase() : null; };
  return { theft: one('theft'), paid: one('paid') };
}

/** Regular payments that owners can still make alone. `frozen`: somebody objected, so none of them works for now. */
export const activeRules = (list, now, frozen) => (frozen ? [] : list.filter(({ rule }) => rule && rule[0] > 0n && Math.floor(now / 86400) <= Number(rule[3])));
