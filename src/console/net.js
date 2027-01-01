// The apps' only contact with the outside: X Layer, and Safe's transaction service. Both servers are
// treated as untrusted: whatever they say is recomputed or re-checked by core/ before anyone sees it.
import { decodeErrorResult, decodeEventLog, decodeFunctionResult, encodeEventTopics, encodeFunctionData, getAddress, parseAbi, toHex, zeroAddress } from 'viem';
import live from './addresses.json';
import { NetworkError } from '../chain.js';
import * as C from '../../core/countersign.js';
import { purseBalance, sendFromPurse } from './purse.js';
import { forget, unlisted } from './unlisted.js';
import { EOA_POLICY, IMPLEMENTATION_SLOT, PQ_SBT, domainAbi, eoaPolicyAbi, expired, pqSbtAbi, saysOkx } from '../../core/okx.js';
import { TOKENS, unlistedToken } from '../../core/tokens.js';
import { adminCalls, describe, tokenCalls } from '../../core/decode.js';
import { askAgainFor, serviceFetch } from './service.js';
import { SAMPLE } from './sample.js';
import { SERVICE, ServiceDown, byHash, byNumber, checkRecord, nextFree, pending } from '../../core/safe-service.js';
import { MASTER_COPY, callsTo, isProxy, isSingleton, tokensMoved } from '../../core/receipt.js';
import { join, ownerSignatures, readContract, safeTxHash, approversOf, settle, signersOf } from '../../core/safe-tx.js';

// Only a development build can be pointed at the private test chain.
const devUrl = process.env.NODE_ENV === 'development' ? new URLSearchParams(location.search).get('dev') : null;
/** Two public nodes run by OKX. When one is silent or overloaded, the next try goes to the other. A signed transaction is the same bytes on both, so it can never be paid twice. */
export const NODES = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'];
export const net = { nodes: NODES, service: SERVICE, ...live, dev: null };
export const USDT0 = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736', EXPLORER = 'https://www.oklink.com/x-layer/';

export class Reverted extends Error { constructor(name) { super(name); this.reason = name; } }
export async function rpc(method, params = []) {
  let last = 'no answer';
  for (let i = 0; i < 4; i++) {
    let d;
    try {
      const r = await fetch(net.nodes[i % net.nodes.length], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(net.dev ? 20000 : 9000) });
      if (r.status !== 429 && r.status < 500) d = await r.json(); else last = `HTTP ${r.status}`;
    } catch (e) { last = e.message; }
    if (d && 'result' in d) return d.result;
    if (d?.error) {
      last = d.error.message;
      if (d.error.data || d.error.code === 3 || /revert/i.test(last)) throw new Reverted(reason(d.error.data) || last);
      if (method === 'eth_sendRawTransaction') throw new Error(last);
    }
    await new Promise((r) => setTimeout(r, 400 * 2 ** i));
  }
  throw new NetworkError(last);
}
const reason = (data) => { try { const e = decodeErrorResult({ abi: C.abi, data }); return e.errorName === 'Error' ? e.args[0] : e.errorName; } catch { return ''; } };

export async function boot() {
  if (!devUrl) return;
  net.nodes = [devUrl]; net.service = `${devUrl}/service`;
  const d = await rpc('dev_info');
  Object.assign(net, { core: d.core, handler: d.handler, dev: d });
}

// ---------------------------------------------------------------------------------------------------------------- reading
const MULTICALL = '0xcA11bde05977b3631167028862bE2a173976CA11';
const mc = parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])', 'function getEthBalance(address) view returns (uint256)', 'function getCurrentBlockTimestamp() view returns (uint256)', 'function getBlockNumber() view returns (uint256)']);
const safeAbi = parseAbi(['function VERSION() view returns (string)', 'function getThreshold() view returns (uint256)', 'function getOwners() view returns (address[])', 'function nonce() view returns (uint256)', 'function getModulesPaginated(address,uint256) view returns (address[],address)', 'function getStorageAt(uint256,uint256) view returns (bytes)', 'function balanceOf(address) view returns (uint256)', 'function approvedHashes(address,bytes32) view returns (uint256)', 'function approveHash(bytes32)']);
const GUARD = 0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8n, HANDLER = 0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5n;
/** Many reads, one request, one block. [abi, to, function, args] each; a failed one gives null. */
export async function readMany(list) {
  const calls = list.map(([abi, target, functionName, args = []]) => ({ target, allowFailure: true, callData: encodeFunctionData({ abi, functionName, args }) }));
  const out = decodeFunctionResult({ abi: mc, functionName: 'aggregate3', data: await rpc('eth_call', [{ to: MULTICALL, data: encodeFunctionData({ abi: mc, functionName: 'aggregate3', args: [calls] }) }, 'latest']) });
  return out.map((r, i) => { try { return r.success && r.returnData !== '0x' ? decodeFunctionResult({ abi: list[i][0], functionName: list[i][2], data: r.returnData }) : null; } catch { return null; } });
}
const policies = new Map();
export async function loadPolicy(address) {
  // Only a key set that was found is remembered: a node one block behind may not have it yet.
  if (!policies.has(address)) { const p = C.readPolicy(net.core, address, await rpc('eth_getCode', [address, 'latest'])); if (!p) return null; policies.set(address, p); }
  return policies.get(address);
}
export const blockNow = async () => Number(BigInt(await rpc('eth_blockNumber')));
/**
 * The newest key set published for this Safe since block `from`. Anyone can publish one, so the person compares the check words.
 * @param onEmpty called with the block to go on from, so that a long search is not done twice
 */
export async function keysPublished(safe, from, onEmpty = () => {}) {
  const head = await blockNow(), topics = encodeEventTopics({ abi: C.abi, eventName: 'Enrolled', args: { safe } });
  let last;
  for (let at = from; at <= head; at += 500) { // X Layer's nodes answer for 100 blocks at a time, and make one each second
    const parts = await Promise.all([0, 100, 200, 300, 400].filter((k) => at + k <= head).map((k) => rpc('eth_getLogs', [{ address: net.core, topics, fromBlock: toHex(at + k), toBlock: toHex(Math.min(at + k + 99, head)) }])));
    last = parts.flat().at(-1) || last;
    if (!last) onEmpty(Math.max(from, Math.min(at + 500, head - 20))); // the other node may be a few blocks behind
  }
  return last ? getAddress(`0x${last.topics[2].slice(-40)}`) : '';
}
/** Tokens that are not on our list, as the chain describes them. Kept while the page is open. */
export const book = new Map();
const erc20 = parseAbi(['function decimals() view returns (uint8)', 'function symbol() view returns (string)', 'function totalSupply() view returns (uint256)', 'function supportsInterface(bytes4) view returns (bool)', 'function allowance(address,address) view returns (uint256)']);
/** Asks the chain about tokens nobody has looked up yet. One that does not answer like a token stays unknown, and a payment in it stays blocked. */
export async function learn(addresses) {
  const ask = [...new Set(addresses.map((x) => getAddress(x)))].filter((x) => !TOKENS[x] && !book.has(x) && x !== zeroAddress).slice(0, 40);
  if (!ask.length) return;
  const r = await readMany(ask.flatMap((x) => [[erc20, x, 'decimals'], [erc20, x, 'symbol'], [erc20, x, 'totalSupply'], [erc20, x, 'supportsInterface', ['0x80ac58cd']]]));
  // An NFT collection can have a transfer that looks the same, where the number names a piece and not an amount.
  ask.forEach((x, i) => { const [decimals, symbol, supply, nft] = r.slice(4 * i, 4 * i + 4), tok = nft === true ? null : unlistedToken(x, symbol, decimals, supply); if (tok) book.set(x, tok); });
}
export const tokenAt = (a) => TOKENS[getAddress(a)] || book.get(getAddress(a)) || null;
/** Addresses that hold a contract (true), or held none when last asked (the time). An account that only borrows code is not one. */
const coded = new Map();
/** Safe and token contract: true when the Safe lets that contract spend none of the tokens known here. */
const idle = new Map();
async function learnContracts(safe, items) {
  const all = [...new Set(items.filter((i) => i.tx).flatMap((i) => adminCalls(i.tx)))], ask = all.filter((x) => coded.get(x) !== true && !(Date.now() - coded.get(x) < 60_000)).slice(0, 60), money = [...Object.keys(TOKENS), ...book.keys()];
  for (let k = 0; k < ask.length; k += 6) await Promise.all(ask.slice(k, k + 6).map(async (x) => { const code = await rpc('eth_getCode', [x, 'latest']); coded.set(x, (code !== '0x' && !code.startsWith('0xef0100')) || Date.now()); }));
  // Asked every time: what a Safe lets others spend can change.
  for (const x of all.filter(tokenAt).slice(0, 10)) { const r = await readMany(money.map((m) => [erc20, m, 'allowance', [safe, x]])).catch(() => []); idle.set(`${safe}/${x}`, r.length > 0 && r.every((v, i) => v === 0n || (v === null && !TOKENS[money[i]]))); }
}
/** For core/decode.js: where an administration call may go. Not to anything that has a part in the Safe's own control. */
export function mayAdmin(safe) {
  const own = new Set([net.core, net.handler, safe.guard, safe.handler, safe.policy?.address, ...(safe.modules || []), ...(safe.owners || [])].filter(Boolean).map((x) => getAddress(x)));
  return { contracts: (x) => coded.get(x) === true && !own.has(x), idle: (x) => idle.get(`${safe.address}/${x}`) === true };
}
/** Tokens in payments and in the regular payments a transaction would allow, and the contracts it would administer. */
export const learnFrom = (safe, items) => learnTokens(safe, items).then(() => learnContracts(safe, items)).catch(() => {});
const learnTokens = async (safe, items) => learn(items.filter((i) => i.tx).flatMap(({ tx }) => [...tokenCalls(tx), ...describe(tx, { safe, extra: C.namer(net.core, net.handler) }).actions.flatMap((a) => (a.kind === 'budget' ? [a.token] : a.kind === 'order' ? tokenCalls(a.call) : []))])).catch(() => {});

/** Everything the screens show about a Safe. Null when the address is not a Safe. */
export async function loadSafe(address) {
  const safe = getAddress(address), s = (fn, args) => [safeAbi, safe, fn, args], c = (fn, args = [safe]) => [C.abi, net.core, fn, args];
  const known = [...Object.keys(TOKENS), ...book.keys()], [version, threshold, owners, nonce, modules, guard, handler, okb, time, state, escape, level, vetoed, ...sums] = await readMany([
    s('VERSION'), s('getThreshold'), s('getOwners'), s('nonce'), s('getModulesPaginated', ['0x0000000000000000000000000000000000000001', 20n]), s('getStorageAt', [GUARD, 1n]), s('getStorageAt', [HANDLER, 1n]),
    [mc, MULTICALL, 'getEthBalance', [safe]], [mc, MULTICALL, 'getCurrentBlockTimestamp'], c('state'), c('escapes'), c('level'), c('vetoedAt'), ...known.map((x) => [safeAbi, x, 'balanceOf', [safe]])]);
  if (!owners || threshold === null || nonce === null) return null;
  if (time === null || state === null || level === null || escape === null || vetoed === null) throw new NetworkError('incomplete answer');
  const st = { policy: state[0], generation: state[1], lastJoint: state[2], contestedSince: state[3], vetoedAt: Number(vetoed) }, now = Number(time), [policy, kinds] = await Promise.all([st.policy === zeroAddress ? null : loadPolicy(st.policy), ownerKinds(owners)]), a = (w) => getAddress(`0x${w.slice(-40)}`);
  if (!policy && st.policy !== zeroAddress) throw new NetworkError('keys not readable yet');
  return {
    address: safe, version, threshold: Number(threshold), owners: [...owners], kinds, upgraded: owners.filter((o) => kinds[o] === 'off'), nonce, modules: [...(modules?.[0] || [])], guard: a(guard), handler: a(handler), okb, usdt: sums[known.indexOf(USDT0)], holds: Object.fromEntries(known.map((x, i) => [x, sums[i]])), now, state: st, level: Number(level), generation: st.generation,
    on: Number(level) > 0, policy, exit: C.readExit(st, { newPolicy: escape[0], queuedAt: escape[1], readyAt: escape[2] }, now),
  };
}
/** Of these accounts, those whose ordinary key was turned off (OKX's post-quantum upgrade). Read afresh each time: it can be undone. */
export async function switchedOff(accounts) { const off = await readMany(accounts.map((o) => [eoaPolicyAbi, EOA_POLICY, 'isEoaSignDisabled', [o]])); return accounts.filter((_, i) => off[i] === true); }
/**
 * 'okx' or 'contract' when a contract is at this address, else null. An ordinary account that only points to code (EIP-7702) still
 * signs with its own key. Each address is asked about alone, so that no owner's contract can spoil the answer about another.
 */
const codes = new Map();
async function contractKind(a) {
  const was = codes.get(a);
  if (was && (was.kind || Date.now() - was.at < 300_000)) return was.kind;
  try {
    const code = await rpc('eth_getCode', [a, 'latest']), kind = code === '0x' || code.startsWith('0xef0100') ? null : saysOkx(a, (await readMany([[domainAbi, a, 'eip712Domain']]))[0]) ? 'okx' : 'contract';
    codes.set(a, { kind, at: Date.now() }); return kind;
  } catch { return null; }
}
/** Owners whose ordinary signature cannot count: 'off' turned that key off, 'okx' is an OKX post-quantum account, 'contract' any other contract. All others are left out. */
async function ownerKinds(owners) {
  const [off, code] = await Promise.all([switchedOff(owners), Promise.all(owners.map(contractKind))]);
  return Object.fromEntries(owners.map((o, i) => [o, off.includes(o) ? 'off' : code[i]]).filter(([, k]) => k));
}
/** Of these accounts, those that hold OKX's post-quantum soulbound token. Shown, never required. */
export async function sbtHolders(accounts) { const has = await readMany(accounts.map((o) => [pqSbtAbi, PQ_SBT, 'hasClaimed', [o]])); return accounts.filter((_, i) => has[i] === true); }
/** Per hash, the owners who approved it on-chain with the Safe's own approveHash. */
async function approvals(safe, hashes) {
  const out = hashes.map(() => []), asks = hashes.flatMap((h, i) => safe.owners.map((o) => [i, o, h]));
  for (let k = 0; k < asks.length; k += 250) (await readMany(asks.slice(k, k + 250).map(([, o, h]) => [safeAbi, safe.address, 'approvedHashes', [o, h]]))).forEach((v, j) => { if (v) out[asks[k + j][0]].push(asks[k + j][1]); });
  return out;
}
/**
 * Per item, the contract signatures that the owner's own account confirms for this hash, asked with a read. One that X Layer did not
 * answer for does not count. A yes is used again for five minutes, but never for sending: such a signature can expire or be undone.
 */
const MAGIC = `0x1626ba7e${'0'.repeat(56)}`, signed1271 = parseAbi(['function isValidSignature(bytes32,bytes) view returns (bytes32)']), yes = new Map();
export async function confirmed(safe, items, fresh) {
  const out = items.map(() => []);
  if (safe.version !== '1.5.0') return out; // older Safes ask in a form these accounts do not answer
  const asks = [];
  items.forEach((i, k) => (i.claims || []).forEach((c) => { if (!safe.owners.includes(c.owner) || expired(c, safe.now)) return; const id = i.hash + c.signature; if (!fresh && Date.now() - yes.get(id) < 300_000) out[k].push(c); else asks.push([k, i.hash, c, id]); }));
  // One request for each owner, ten signatures at most, so that no owner's contract can spoil the answer about another.
  for (const o of new Set(asks.map((x) => x[2].owner))) for (let own = asks.filter((x) => x[2].owner === o); own.length;) {
    const some = own.splice(0, 10), said = await readMany(some.map(([, h, c]) => [signed1271, c.owner, 'isValidSignature', [h, c.data]])).catch(() => []);
    some.forEach(([k, , c, id], j) => { if (said[j] === MAGIC) { yes.set(id, Date.now()); out[k].push(c); } else yes.delete(id); });
  }
  return out;
}
/** Counts signatures the way the Safe will: without switched-off keys, with approvals made on-chain and signatures an owner's account confirms. `fresh`: about to be sent. */
export async function settleAll(safe, items, fresh) {
  if (!items.length) return items;
  await learnFrom(safe.address, items);
  const by = await approvals(safe, items.map((i) => i.hash)).catch(() => items.map(() => [])), own = await confirmed(safe, items, fresh);
  return items.map((i, k) => { const signatures = settle(i.signatures, safe.owners, by[k], safe.upgraded, own[k]), local = i.local || !!i.ours?.some((c) => signatures.some((s) => s.signature === c.signature)); return { ...i, signatures, ...(local && { local }) }; });
}
/** Code addresses an OKX account's signature may name: the account's own, and that of the code an upgraded account points to. */
export async function okxCode(account) {
  const code = await rpc('eth_getCode', [account, 'latest']), to = code.startsWith('0xef0100') ? `0x${code.slice(8, 48)}` : null, a = (w) => `0x${w.slice(-40)}`;
  return [a(await rpc('eth_getStorageAt', [account, IMPLEMENTATION_SLOT, 'latest'])), ...(to ? [to, a(await rpc('eth_getStorageAt', [to, IMPLEMENTATION_SLOT, 'latest']))] : [])];
}
const svcFetch = (url, o) => serviceFetch(url.replace(SERVICE, net.service), o), freshFetch = (url, o) => svcFetch(url, { ...o, fresh: true }), onceFetch = (url, o) => svcFetch(url, { ...o, fresh: true, once: true });
/** `fresh`: true to ask the service again and insist, 'once' when the page asks by itself. */
const fetcherOf = (fresh) => (fresh === 'once' ? onceFetch : fresh ? freshFetch : svcFetch);
/** One small question to X Layer about an order that is open: the Safe's number now, what was decided about this payment, and which owners approved it on-chain. */
export async function glance(safe, hash) {
  const [nonce, word, head, ...own] = await readMany([[safeAbi, safe.address, 'nonce'], [C.abi, net.core, 'decision', [safe.address, hash]], [mc, MULTICALL, 'getBlockNumber'], ...safe.owners.map((o) => [safeAbi, safe.address, 'approvedHashes', [o, hash]])]);
  if (nonce === null) throw new NetworkError('incomplete answer');
  return { nonce, word: safe.policy ? word : 0n, head: head === null ? null : Number(head), agreed: own.filter(Boolean).length };
}
/** Adds signatures kept on this device to a payment. `local`: Safe's service does not have all of them, so only the page's own link carries them. */
export function merge(item, own) {
  const chain = item.chain || own.chain, signatures = join(item.signatures, own.signatures.filter((s) => !readContract(s.signature))), ours = own.claims.filter((c) => !item.claims.some((x) => x.signature === c.signature)), local = signatures.length > item.signatures.length;
  // Whether a contract signature of ours counts, and so whether the link must carry it, is known after settleAll.
  return local || ours.length || chain !== item.chain ? { ...item, ...(chain && { chain }), signatures, claims: [...item.claims, ...ours], ours: [...(item.ours || []), ...ours], ...(local && { local }) } : item;
}
/** Payments waiting. `down` means Safe's service gave no list, and only what this device keeps is shown. */
export async function loadPending(safe, fresh) {
  let p, down = false;
  try { p = await pending(safe.address, safe.nonce, safe.owners, fetcherOf(fresh)); } catch { down = true; p = { items: [], rejected: 0 }; }
  const items = p.items.map((i) => ({ ...i, listed: true })), done = new Set(), kept = new Set();
  for (const raw of unlisted(safe.address)) try {
    const own = await checkRecord(safe.address, raw, safe.owners), i = items.findIndex((x) => x.hash === own.hash);
    if (own.tx.nonce < safe.nonce) done.add(own.hash);
    else if (i < 0) items.push({ ...own, listed: false, local: true });
    else { items[i] = merge(items[i], own); kept.add(own.hash); }
  } catch { /* damaged storage */ }
  const all = await settleAll(safe, items.sort((a, b) => (a.tx.nonce < b.tx.nonce ? -1 : a.tx.nonce > b.tx.nonce ? 1 : 0)));
  // Kept here only as long as it adds something. A contract signature that is not confirmed now may be later, so it stays too.
  for (const i of all) if (kept.has(i.hash) && !i.local && !i.ours?.some((c) => !i.signatures.some((s) => s.owner === c.owner))) done.add(i.hash);
  forget(safe.address, (x) => done.has(x.safeTxHash));
  return { ...p, down, items: all };
}
/** The number for a new proposal, read afresh, because the screen's own list can be 15 seconds old. */
export async function nonceNow(safe) { const [nonce] = await readMany([[safeAbi, safe.address, 'nonce']]); if (nonce === null) throw new NetworkError('incomplete answer'); return nonce; }
export async function freeNumber(safe) { const nonce = await nonceNow(safe); return nextFree(safe.address, nonce, safe.owners, freshFetch, unlisted(safe.address).map((x) => BigInt(x.nonce))); }
/** What this device, and the page's own link, know about one payment. Safe's service is not asked. */
export async function ownOne(safe, hash, packed) {
  let own = null;
  for (const raw of [unlisted(safe.address).find((x) => x.safeTxHash === hash.toLowerCase()), packed]) if (raw) try { const r = await checkRecord(safe.address, raw, safe.owners); if (r.hash === hash.toLowerCase()) own = own ? merge(own, r) : r; } catch { /* a damaged link is the same as no link */ }
  return own && { ...own, listed: false, local: true };
}
/**
 * One payment: the service's record, with the signatures only we have added to it. `listed`: true when the service has it, false when it
 * said that it does not, null when it did not answer. @param was what the screen shows already: one question that fails takes nothing away from it
 */
export async function loadOne(safe, hash, own, fresh = false, was = null) {
  let r = null;
  try { r = await byHash(safe.address, hash, safe.owners, fetcherOf(fresh)); r = r ? { ...r, listed: true } : was ? { ...was, asking: false, listed: false, local: true } : own; } catch (e) {
    if (!was && !own) throw e;
    r = was ? { ...was, asking: false } : own.listed ? own : { ...own, listed: null };
  }
  if (r && own && r !== own) r = merge(r, own);
  return r && (await settleAll(safe, [r]))[0];
}
export async function safesOf(owner) { const r = await svcFetch(`${SERVICE}/v1/owners/${getAddress(owner)}/safes/`); if (!r.ok) throw new NetworkError(`HTTP ${r.status}`); return (await r.json()).safes.map((x) => getAddress(x)); }
/** Executed transactions, newest first: the app finds standing rules in them and reads each from the chain. */
export const ruleHistory = async (safe) => (await executed(safe)).results;
/** The newest 100, and whether there are older ones. `behind`: X Layer already ran one that Safe's service does not list yet. */
const lags = new Map();
export async function executed(safe) {
  const url = `${SERVICE}/v2/safes/${safe.address}/multisig-transactions/?executed=true&ordering=-nonce&limit=100`, saved = safe.address === SAMPLE ? (await import('./sample-history.json')).default : null;
  // The example's list is also kept in this project, so that it opens even when Safe's service is busy. It is checked line by line like any other answer.
  if (saved && BigInt(saved[0].nonce) === safe.nonce - 1n) return { results: saved, more: false, behind: false };
  const r = await svcFetch(url).catch((e) => ({ ok: false, status: e.message }));
  if (!r.ok) { if (saved) return { results: saved, more: false, behind: true }; throw new NetworkError(`HTTP ${r.status}`); }
  const d = await r.json(), results = d.results || [];
  const behind = safe.nonce > 0n && !(results[0] && BigInt(results[0].nonce) >= safe.nonce - 1n);
  // Asked again soon, but only a few times for each number: the service gives every visitor a few thousand questions a month.
  if (behind) { const k = `${safe.address}/${safe.nonce}`, n = lags.get(k) || 0; if (n < 8) { lags.set(k, n + 1); askAgainFor(url.replace(SERVICE, net.service)); } }
  return { results, more: !!d.next, behind };
}

const post = async (path, body) => { const r = await svcFetch(SERVICE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch((e) => { throw new ServiceDown(e.message); }); if (!r.ok) throw new ServiceDown(`HTTP ${r.status}`); };
export const propose = (safe, tx, sender, signature) => post(`/v1/safes/${safe.address}/multisig-transactions/`, { ...Object.fromEntries(Object.entries(tx).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v])), safe: safe.address, contractTransactionHash: safeTxHash(safe.address, tx), sender, signature, origin: 'Countersign' });
export const confirmTx = (hash, signature) => post(`/v1/multisig-transactions/${hash}/confirmations/`, { signature });

// ---------------------------------------------------------------------------------------------------------------- sending
/** Would this call succeed right now? Throws Reverted with the contract's own reason. */
export const preflight = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
export const feesHere = () => purseBalance(rpc);
/** X Layer makes a block each second, so the first ten seconds are asked about twice as often as that. */
const patience = (i) => new Promise((x) => setTimeout(x, i < 20 ? 500 : 1500)), TRIES = 75;
/** Waits until X Layer has a sent transaction in a block. */
export async function settled(hash, onStage = () => {}) {
  onStage('waiting');
  for (let i = 0; i < TRIES; i++) {
    const r = await rpc('eth_getTransactionReceipt', [hash]).catch(() => null);
    if (r) { if (r.status !== '0x1') throw new Reverted('failed on chain'); return { hash }; }
    await patience(i);
  }
  throw Object.assign(new Error('unconfirmed'), { hash });
}
/**
 * Sends a call for Countersign, or an execTransaction for a Safe. The fee comes from this device's purse, or else from the connected wallet.
 * @returns { hash }. Throws Reverted when the chain says no, or Error('needs wallet').
 */
export async function deliver(to, data, wallet, onStage = () => {}) {
  onStage('checking');
  await preflight(to, data);
  onStage('sending');
  let hash = await sendFromPurse(rpc, to, data);
  if (!hash) {
    if (!wallet) throw new Error('needs wallet');
    // Said before the wallet opens: many wallets only answer "insufficient funds" in words of their own.
    if (!net.dev) { const [gas, price, have] = await Promise.all([rpc('eth_estimateGas', [{ from: wallet.address, to, data }]), rpc('eth_gasPrice'), rpc('eth_getBalance', [wallet.address, 'latest'])].map((x) => x.then(BigInt, () => null))); if (gas && price && have !== null && have < gas * price) throw new Error('needs wallet'); }
    onStage('wallet'); hash = await wallet.send(to, data);
  }
  return settled(hash, onStage);
}

/**
 * An owner whose ordinary key is off approves on-chain instead of signing. It must come from the owner's own account, so the
 * wallet pays. The Safe's record is what counts, so that is what is waited for, whatever kind of receipt the wallet returns.
 */
export async function approveOnChain(safe, hash, wallet, onStage = () => {}) {
  const data = encodeFunctionData({ abi: safeAbi, functionName: 'approveHash', args: [hash] }), done = async () => !!(await readMany([[safeAbi, safe.address, 'approvedHashes', [wallet.address, hash]]]))[0];
  onStage('checking');
  if (await done()) return;
  await rpc('eth_call', [{ from: wallet.address, to: safe.address, data }, 'latest']);
  onStage('wallet');
  const sent = await wallet.send(safe.address, data);
  onStage('waiting');
  for (let i = 0; i < TRIES; i++) { if (await done().catch(() => false)) return; await patience(i); }
  throw Object.assign(new Error('unconfirmed'), { hash: sent });
}

// ---------------------------------------------------------------------------------------------------------------- history
const RAN = '0x442e715f626346e8c54381002da614f62bee8d27386535b2521ec8540898556e', FAILED = '0x23428b18acfb3ea64b08dc0c1d296ea9c09702c09083ca5272e64d115b687d23'; // ExecutionSuccess and ExecutionFailure, (bytes32,uint256)
const about = (l) => l.topics[1] || l.data.slice(0, 66); // Safe 1.3.0 puts the hash in the data
/** What a Safe transaction pays out. Read from its bytes alone, like everything else. */
const sendsOf = (safe, tx) => describe(tx, { safe: safe.address, tokens: book, extra: C.namer(net.core, net.handler) }).actions.filter((a) => a.kind === 'send');
/** How one executed transaction was allowed, read from its own receipt. Null when the receipt does not show that it ran and that its tokens moved, or is not there. */
export const howAllowed = async (safe, item, chain) => { const r = await readRun(safe, item, chain); return !r || r.failed || !r.moved ? null : r; };
/** Did it run? True or false when the receipt says so, undefined when X Layer has no receipt or did not answer: that is no answer, and not a no. */
export const didRun = (safe, item, chain) => readRun(safe, item, chain).then((r) => (r === undefined ? undefined : !!r && !r.failed && r.moved), () => undefined);
/**
 * What the receipt says about this one payment. Undefined when there is none, null when it does not name the payment. `failed`: it used up
 * its number without going through. `moved`: the tokens it pays left the Safe. `says`: is there such an event about another hash?
 */
async function readRun(safe, { hash, tx }, chain) {
  const r = await rpc('eth_getTransactionReceipt', [chain]), says = (topic, h) => r.logs.some((l) => getAddress(l.address) === safe.address && l.topics[0] === topic && (!h || about(l) === h));
  if (!r) return undefined;
  if (r.status !== '0x1') return null;
  const base = { says: (h) => says(RAN, h), mixed: says(FAILED), gas: Number(BigInt(r.gasUsed)), fee: BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice || 0) };
  if (!says(RAN, hash)) return says(FAILED, hash) ? { ...base, failed: true } : null;
  const e = r.logs.filter((l) => getAddress(l.address) === net.core).map((l) => { try { return decodeEventLog({ abi: C.abi, data: l.data, topics: l.topics }); } catch { return null; } }).filter((x) => x && x.args.safe === safe.address);
  const signed = e.find((x) => x.eventName === 'Countersigned' && x.args.safeTxHash === hash)?.args.signers;
  base.moved = tokensMoved(safe.address, sendsOf(safe, tx), r.logs);
  if (signed !== undefined) return { ...base, by: signed === 0n ? 'paper' : signed >> 255n ? 'earlier' : 'phone' };
  const exit = e.find((x) => x.eventName === 'EscapeUsed'); // also comes with Protected when the exit changed the keys, so it is asked first
  return { ...base, by: exit ? (exit.args.newPolicy === zeroAddress ? 'left' : 'exitKeys') : e.some((x) => x.eventName === 'RuleUsed') ? 'rule' : e.some((x) => x.eventName === 'Protected') ? 'on' : 'owners' };
}
/** When a sent transaction ran, and what it handed to this Safe, if that used this number. */
async function sentAs(safe, chain, nonce) {
  const t = await rpc('eth_getTransactionByHash', [chain]);
  if (!t) throw new NetworkError('not there yet'); // the other server may be a few blocks behind
  const at = Number(BigInt(t.blockTimestamp || (await rpc('eth_getBlockByNumber', [t.blockNumber, false])).timestamp));
  return { at, block: Number(BigInt(t.blockNumber)), from: getAddress(t.from), calls: callsTo(safe.address, t, { core: net.core, nonce }) };
}
/**
 * Is this address one of Safe's own contracts, and was it when this block was made? Anything else can write whatever events it likes. The
 * owners can also put other code behind a real Safe and take it away again, so it is asked about the time before and after that block.
 */
const shells = new Map();
const shellOf = async (safe) => { if (!shells.has(safe.address)) shells.set(safe.address, isProxy(await rpc('eth_getCode', [safe.address, 'latest']))); return shells.get(safe.address); }; // a proxy's code never changes
async function realSafe(safe, block) {
  if (!await shellOf(safe)) return false;
  const [was, is] = await Promise.all([block - 1, block].map((n) => rpc('eth_call', [{ to: safe.address, data: MASTER_COPY }, toHex(n)])));
  return isSingleton(is) && (was === '0x' || isSingleton(was)); // '0x': made in this very block
}
/** Whose signatures on a sent payment are certain: see core/safe-tx.js. Null when that is fewer than were needed. */
async function namesOn(safe, { hash, signatures: known }, { from }, call) {
  const ask = approversOf(call.signatures).filter((o) => safe.owners.includes(o)), said = ask.length ? await readMany(ask.map((o) => [safeAbi, safe.address, 'approvedHashes', [o, hash]])).catch(() => []) : [];
  const { names, all } = await signersOf(hash, call.signatures, { owners: safe.owners, known, agreed: ask.filter((o, i) => said[i] || (call.straight && o === from)) });
  return all || names.length >= safe.threshold ? names : null;
}
/**
 * What became of a payment whose number has been used. Only what X Layer shows counts; Safe's service and the link may say where to look.
 * 'ran': this payment, and its money moved. 'failed': it used the number and did not go through. 'replaced': another one that carries the
 * same number ran. 'unproven': X Layer has an event about this payment, but it does not show that the money moved (see core/receipt.js).
 * 'unknown': none of these can be shown, `down` when the service did not answer.
 * @param head the newest block, when somebody has just asked for it
 */
export async function fateOf(safe, item, { hint, head, fresh } = {}) {
  const { hash, tx: { nonce } } = item, tried = new Set();
  let unsure = null;
  shellOf(safe).catch(() => {}); // asked at the same time as the receipt, so that nobody waits for it later
  const empty = (tx) => tx.to === safe.address && !tx.value && tx.data === '0x' && !tx.gasPrice && !tx.operation; // with a gas price it would pay whoever sent it
  const other = ({ hash: h, tx, signatures = [] }, chain, at) => ({ kind: 'replaced', hash: h, tx, signatures, chain, at, empty: empty(tx) });
  const own = async (chain) => {
    if (!chain || tried.has(chain)) return null;
    tried.add(chain);
    const [h, t] = await Promise.all([readRun(safe, item, chain), sentAs(safe, chain, nonce).catch((e) => e)]);
    if (!h) return null; // also when a link or the service names a transaction that is not there
    if (t instanceof Error) throw t;
    const { says, mixed, moved, ...rest } = h, call = t.calls.find((c) => c.hash === hash), real = await realSafe(safe, t.block), rival = real && !call && t.calls.find((c) => says(c.hash));
    if (rival) return other(rival, chain, t.at); // the event names this payment, but the call that used the number was another
    if (real && call && h.failed) return { ...rest, kind: 'failed', chain, at: t.at };
    // Sent in a way this app does not follow, only the tokens' own records can show that all of it happened.
    const tokens = () => { const d = describe(item.tx, { safe: safe.address, tokens: book }); return !d.blocked && d.actions.every((a) => a.kind === 'send' && a.token.address); };
    if (real && !h.failed && moved && (call ? !mixed : tokens())) return { ...rest, kind: 'ran', chain, at: t.at, signers: call ? await namesOn(safe, item, t, call) : null };
    unsure ||= { kind: 'unproven', chain, at: t.at };
    return null;
  };
  for (const c of [hint, item.chain]) { const f = await own(c); if (f) return f; }
  // The newest 100 blocks, which is all a node gives at once: enough for whoever watches it happen.
  let silent = null, down = false;
  const top = head || await blockNow(), logs = await rpc('eth_getLogs', [{ address: safe.address, topics: [[RAN, FAILED]], fromBlock: toHex(Math.max(0, top - 94)), toBlock: 'latest' }]).catch((e) => { silent = e; return []; });
  for (const l of logs) if (about(l) === hash) { const f = await own(l.transactionHash); if (f) return f; }
  // The number is part of the hash, so another payment with its own hash in an event proves that it used this number.
  for (const l of logs.filter((l) => about(l) !== hash).slice(-8).reverse()) { const t = await sentAs(safe, l.transactionHash, nonce), c = t.calls.find((x) => x.hash === about(l)); if (c && await realSafe(safe, t.block)) return other(c, l.transactionHash, t.at); }
  try {
    const r = await byHash(safe.address, hash, [], fetcherOf(fresh)), f = await own(r?.chain);
    if (f) return f;
    for (const o of await byNumber(safe.address, nonce, fetcherOf(fresh))) {
      if (o.hash === hash) { const g = await own(o.chain); if (g) return g; continue; }
      if (!await readRun(safe, o, o.chain)) continue;
      const t = await sentAs(safe, o.chain, nonce); // an event without the call itself does not outweigh one about this payment
      if ((!unsure || t.calls.some((c) => c.hash === o.hash)) && await realSafe(safe, t.block)) return other({ ...o, signatures: [] }, o.chain, t.at);
    }
  } catch (e) { if (e instanceof NetworkError) throw e; down = true; }
  if (unsure) return unsure;
  if (silent) throw silent instanceof NetworkError ? silent : new NetworkError(silent.message);
  return { kind: 'unknown', down };
}
/** The day a transaction ran, by X Layer's clock. */
export const ranAt = async (safe, chain) => (await sentAs(safe, chain, 0n)).at;
/** A payment X Layer refused. Nothing on-chain lists these, so each must be known by its transaction. Everything shown is read from it. */
export async function readRefused(safe, tx, nonce) {
  const [t, r] = await Promise.all([rpc('eth_getTransactionByHash', [tx]), rpc('eth_getTransactionReceipt', [tx])]);
  if (!t || r?.status !== '0x0' || getAddress(t.to) !== safe.address) return null;
  const x = C.readExec(t.input, nonce);
  if (!x) return null;
  const hash = safeTxHash(safe.address, x.tx), signatures = await ownerSignatures(hash, x.signatures, safe.owners), b = t.blockTimestamp || (await rpc('eth_getBlockByNumber', [t.blockNumber, false])).timestamp;
  return { hash, tx: x.tx, signatures, chain: tx, at: Number(BigInt(b)), refused: true, gas: Number(BigInt(r.gasUsed)), fee: BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice || 0) };
}
export async function balanceIn(token, account) { const [n] = await readMany([[safeAbi, token, 'balanceOf', [account]]]); if (n === null) throw new NetworkError('incomplete answer'); return n; }
