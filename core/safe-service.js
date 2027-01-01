// Safe's own transaction service for X Layer. It carries proposals and owner signatures between people. It is not trusted:
// it can hide or delay a transaction, but every field and signature it returns is recomputed here before anyone sees it.
import { getAddress } from 'viem';
import { BadInput, contractClaims, ownerSignatures, parseTx, safeTxHash } from './safe-tx.js';

export const SERVICE = 'https://api.safe.global/tx-service/okb/api';
export class ServiceDown extends Error {}

async function get(path, fetcher) {
  let r;
  try { r = await fetcher(SERVICE + path, { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' } }); } catch (e) { throw new ServiceDown(e.message); }
  if (r.status === 404) return null;
  if (!r.ok) throw new ServiceDown(`HTTP ${r.status}`);
  try { return await r.json(); } catch { throw new ServiceDown('unreadable answer'); }
}

/** Checks one record. `signatures` are proven here; `claims` are contract signatures that only the chain can confirm. `owners` must come from the chain, never from the service. `chain` is where it is said to have run, which its receipt has to show. Throws BadInput if the record lies about its hash. */
export async function checkRecord(safe, raw, owners) {
  const tx = parseTx(raw), hash = safeTxHash(safe, tx);
  if (getAddress(raw.safe) !== getAddress(safe)) throw new BadInput('This transaction belongs to another Safe');
  if (String(raw.safeTxHash).toLowerCase() !== hash) throw new BadInput('The hash does not match the transaction');
  const chain = /^0x[0-9a-f]{64}$/i.test(raw.transactionHash || '') ? raw.transactionHash.toLowerCase() : null;
  return { tx, hash, signatures: await ownerSignatures(hash, raw.confirmations, owners), claims: contractClaims(raw.confirmations, owners), ...(chain && { chain }) };
}

/** Transactions waiting at or after `nonce`. Records that fail a check are counted, not shown. */
export async function pending(safe, nonce, owners, fetcher = fetch) {
  const page = await get(`/v2/safes/${getAddress(safe)}/multisig-transactions/?executed=false&nonce__gte=${nonce}&ordering=nonce&limit=50`, fetcher);
  const items = [];
  let rejected = 0;
  for (const raw of page?.results || []) try { items.push(await checkRecord(safe, raw, owners)); } catch { rejected++; }
  return { items, rejected, more: !!page?.next };
}

/** The first number nobody waits on. Not "highest plus one": a single owner key could then push every new payment out of reach. */
export function firstFree(nonce, items) { const used = new Set(items.map((i) => i.tx.nonce)); let n = nonce; while (used.has(n)) n++; return n; }
/** The same, read from the service. It lists 50 at a time in order, so a full page is only trusted up to its last number. */
export async function nextFree(safe, nonce, owners, fetcher = fetch, taken = []) {
  let n = nonce;
  for (let page = 0; page < 5; page++) {
    const { items, more } = await pending(safe, n, owners, fetcher);
    const last = items.reduce((m, i) => (i.tx.nonce > m ? i.tx.nonce : m), n);
    n = firstFree(n, [...items, ...taken.map((x) => ({ tx: { nonce: x } }))]);
    if (!more || n < last) break;
  }
  return n;
}

/** Records that are said to have run with this number. */
export async function byNumber(safe, nonce, fetcher = fetch) {
  const page = await get(`/v2/safes/${getAddress(safe)}/multisig-transactions/?executed=true&nonce=${nonce}&limit=5`, fetcher), out = [];
  for (const raw of page?.results || []) try { const r = await checkRecord(safe, raw, []); if (r.tx.nonce === nonce && r.chain) out.push(r); } catch { /* not what it claims to be */ }
  return out;
}
export async function byHash(safe, hash, owners, fetcher = fetch) {
  const raw = await get(`/v2/multisig-transactions/${hash}/`, fetcher);
  if (!raw) return null;
  const r = await checkRecord(safe, raw, owners);
  if (r.hash !== hash.toLowerCase()) throw new BadInput('The service answered with another transaction');
  return r;
}
