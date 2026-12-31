// The apps' only contact with the outside: X Layer, and Safe's transaction service. Both servers are
// treated as untrusted: whatever they say is recomputed or re-checked by core/ before anyone sees it.
import { decodeErrorResult, decodeEventLog, decodeFunctionResult, encodeFunctionData, getAddress, parseAbi, zeroAddress } from 'viem';
import live from './addresses.json';
import { NetworkError } from '../chain.js';
import * as C from '../../core/countersign.js';
import { purseBalance, sendFromPurse } from './purse.js';
import { forget, unlisted } from './unlisted.js';
import { EOA_POLICY, IMPLEMENTATION_SLOT, eoaPolicyAbi } from '../../core/okx.js';
import { SERVICE, ServiceDown, byHash, checkRecord, nextFree, pending } from '../../core/safe-service.js';
import { ownerSignatures, safeTxHash, settle } from '../../core/safe-tx.js';

// Only a development build can be pointed at the private test chain.
const devUrl = process.env.NODE_ENV === 'development' ? new URLSearchParams(location.search).get('dev') : null;
export const net = { rpc: 'https://rpc.xlayer.tech', service: SERVICE, ...live, dev: null };
export const USDT0 = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736', EXPLORER = 'https://www.oklink.com/x-layer/';

export class Reverted extends Error { constructor(name) { super(name); this.reason = name; } }
export async function rpc(method, params = []) {
  let last = 'no answer';
  for (let i = 0; i < 4; i++) {
    let d;
    try {
      const r = await fetch(net.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) });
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
  net.rpc = devUrl; net.service = `${devUrl}/service`;
  const d = await rpc('dev_info');
  Object.assign(net, { core: d.core, handler: d.handler, dev: d });
}

// ---------------------------------------------------------------------------------------------------------------- reading
const MULTICALL = '0xcA11bde05977b3631167028862bE2a173976CA11';
const mc = parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])', 'function getEthBalance(address) view returns (uint256)', 'function getCurrentBlockTimestamp() view returns (uint256)']);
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
/** Everything the screens show about a Safe. Null when the address is not a Safe. */
export async function loadSafe(address) {
  const safe = getAddress(address), s = (fn, args) => [safeAbi, safe, fn, args], c = (fn, args = [safe]) => [C.abi, net.core, fn, args];
  const [version, threshold, owners, nonce, modules, guard, handler, usdt, okb, time, state, escape, level, vetoed] = await readMany([
    s('VERSION'), s('getThreshold'), s('getOwners'), s('nonce'), s('getModulesPaginated', ['0x0000000000000000000000000000000000000001', 20n]), s('getStorageAt', [GUARD, 1n]), s('getStorageAt', [HANDLER, 1n]),
    [safeAbi, USDT0, 'balanceOf', [safe]], [mc, MULTICALL, 'getEthBalance', [safe]], [mc, MULTICALL, 'getCurrentBlockTimestamp'], c('state'), c('escapes'), c('level'), c('vetoedAt')]);
  if (!owners || threshold === null || nonce === null) return null;
  if (time === null || state === null || level === null || escape === null || vetoed === null) throw new NetworkError('incomplete answer');
  const st = { policy: state[0], generation: state[1], lastJoint: state[2], contestedSince: state[3], vetoedAt: Number(vetoed) }, now = Number(time), [policy, upgraded] = await Promise.all([st.policy === zeroAddress ? null : loadPolicy(st.policy), switchedOff(owners)]), a = (w) => getAddress(`0x${w.slice(-40)}`);
  if (!policy && st.policy !== zeroAddress) throw new NetworkError('keys not readable yet');
  return {
    address: safe, version, threshold: Number(threshold), owners: [...owners], upgraded, nonce, modules: [...(modules?.[0] || [])], guard: a(guard), handler: a(handler), usdt, okb, now, state: st, level: Number(level), generation: st.generation,
    on: Number(level) > 0, policy, exit: C.readExit(st, { newPolicy: escape[0], queuedAt: escape[1], readyAt: escape[2] }, now),
  };
}
/** Of these accounts, those whose ordinary key was turned off (OKX's post-quantum upgrade). Read afresh each time: it can be undone. */
export async function switchedOff(accounts) { const off = await readMany(accounts.map((o) => [eoaPolicyAbi, EOA_POLICY, 'isEoaSignDisabled', [o]])); return accounts.filter((_, i) => off[i] === true); }
/** Per hash, the owners who approved it on-chain with the Safe's own approveHash. */
async function approvals(safe, hashes) {
  const out = hashes.map(() => []), asks = hashes.flatMap((h, i) => safe.owners.map((o) => [i, o, h]));
  for (let k = 0; k < asks.length; k += 250) (await readMany(asks.slice(k, k + 250).map(([, o, h]) => [safeAbi, safe.address, 'approvedHashes', [o, h]]))).forEach((v, j) => { if (v) out[asks[k + j][0]].push(asks[k + j][1]); });
  return out;
}
/** Counts signatures the way the Safe will: without switched-off keys, with approvals made on-chain. */
export async function settleAll(safe, items) { if (!items.length) return items; const by = await approvals(safe, items.map((i) => i.hash)).catch(() => items.map(() => [])); return items.map((i, k) => ({ ...i, signatures: settle(i.signatures, safe.owners, by[k], safe.upgraded) })); }
/** Code addresses an OKX account's signature may name: the account's own, and that of the code an upgraded account points to. */
export async function okxCode(account) {
  const code = await rpc('eth_getCode', [account, 'latest']), to = code.startsWith('0xef0100') ? `0x${code.slice(8, 48)}` : null, a = (w) => `0x${w.slice(-40)}`;
  return [a(await rpc('eth_getStorageAt', [account, IMPLEMENTATION_SLOT, 'latest'])), ...(to ? [to, a(await rpc('eth_getStorageAt', [to, IMPLEMENTATION_SLOT, 'latest']))] : [])];
}
const svcFetch = (url, o) => fetch(url.replace(SERVICE, net.service), o);
export async function loadPending(safe) { const p = await pending(safe.address, safe.nonce, safe.owners, svcFetch); 
  const here = new Set(p.items.map((i) => i.hash)), items = p.items.map((i) => ({ ...i, listed: true }));
  forget(safe.address, (x) => here.has(x.safeTxHash) || BigInt(x.nonce) < safe.nonce);
  for (const raw of unlisted(safe.address)) try { items.push({ ...(await checkRecord(safe.address, raw, safe.owners)), listed: false }); } catch { /* damaged storage */ }
  return { ...p, items: await settleAll(safe, items.sort((a, b) => (a.tx.nonce < b.tx.nonce ? -1 : a.tx.nonce > b.tx.nonce ? 1 : 0))) };
}
/** The number for a new proposal, read afresh, because the screen's own list can be 15 seconds old. */
export async function nonceNow(safe) { const [nonce] = await readMany([[safeAbi, safe.address, 'nonce']]); if (nonce === null) throw new NetworkError('incomplete answer'); return nonce; }
export async function freeNumber(safe) { const nonce = await nonceNow(safe); return nextFree(safe.address, nonce, safe.owners, svcFetch, unlisted(safe.address).map((x) => BigInt(x.nonce))); }
export async function loadOne(safe, hash) {
  const mine = unlisted(safe.address).find((x) => x.safeTxHash === hash.toLowerCase());
  let r = null;
  try { r = await byHash(safe.address, hash, safe.owners, svcFetch); if (r) r = { ...r, listed: true }; } catch (e) { if (!mine) throw e; }
  if (!r && mine) r = { ...(await checkRecord(safe.address, mine, safe.owners)), listed: false };
  return r && (await settleAll(safe, [r]))[0];
}
export async function safesOf(owner) { const r = await svcFetch(`${SERVICE}/v1/owners/${getAddress(owner)}/safes/`, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new NetworkError(`HTTP ${r.status}`); return (await r.json()).safes.map((x) => getAddress(x)); }
/** Executed transactions, newest first: the app finds standing rules in them and reads each from the chain. */
export const ruleHistory = async (safe) => (await executed(safe)).results;
/** The newest 100, and whether there are older ones. */
export async function executed(safe) { const r = await svcFetch(`${SERVICE}/v2/safes/${safe.address}/multisig-transactions/?executed=true&ordering=-nonce&limit=100`, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new NetworkError(`HTTP ${r.status}`); const d = await r.json(); return { results: d.results || [], more: !!d.next }; }

const post = async (path, body) => { const r = await svcFetch(SERVICE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }).catch((e) => { throw new ServiceDown(e.message); }); if (!r.ok) throw new ServiceDown(`HTTP ${r.status}`); };
export const propose = (safe, tx, sender, signature) => post(`/v1/safes/${safe.address}/multisig-transactions/`, { ...Object.fromEntries(Object.entries(tx).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v])), safe: safe.address, contractTransactionHash: safeTxHash(safe.address, tx), sender, signature, origin: 'Countersign' });
export const confirmTx = (hash, signature) => post(`/v1/multisig-transactions/${hash}/confirmations/`, { signature });

// ---------------------------------------------------------------------------------------------------------------- sending
/** Would this call succeed right now? Throws Reverted with the contract's own reason. */
export const preflight = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
export const feesHere = () => purseBalance(rpc);
/**
 * Sends a call for Countersign, or an execTransaction for a Safe. The fee comes from this device's purse, or else from the connected wallet.
 * @returns { hash }. Throws Reverted when the chain says no, or Error('needs wallet').
 */
export async function deliver(to, data, wallet, onStage = () => {}) {
  onStage('checking');
  await preflight(to, data);
  onStage('sending');
  let hash = await sendFromPurse(rpc, to, data);
  if (!hash) { if (!wallet) throw new Error('needs wallet'); onStage('wallet'); hash = await wallet.send(to, data); }
  onStage('waiting');
  for (let i = 0; i < 60; i++) {
    const r = await rpc('eth_getTransactionReceipt', [hash]).catch(() => null);
    if (r) { if (r.status !== '0x1') throw new Reverted('failed on chain'); return { hash }; }
    await new Promise((x) => setTimeout(x, 1500));
  }
  throw Object.assign(new Error('unconfirmed'), { hash });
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
  for (let i = 0; i < 60; i++) { if (await done().catch(() => false)) return; await new Promise((x) => setTimeout(x, 1500)); }
  throw Object.assign(new Error('unconfirmed'), { hash: sent });
}

// ---------------------------------------------------------------------------------------------------------------- history
const RAN = '0x442e715f626346e8c54381002da614f62bee8d27386535b2521ec8540898556e'; // ExecutionSuccess(bytes32,uint256)
/** How one executed transaction was allowed, read from its own receipt. Null when the receipt does not show that it ran. */
export async function howAllowed(safe, hash, tx) {
  const r = await rpc('eth_getTransactionReceipt', [tx]);
  if (!r || r.status !== '0x1' || !r.logs.some((l) => getAddress(l.address) === safe.address && l.topics[0] === RAN && (l.topics[1] || l.data.slice(0, 66)) === hash)) return null;
  const e = r.logs.filter((l) => getAddress(l.address) === net.core).map((l) => { try { return decodeEventLog({ abi: C.abi, data: l.data, topics: l.topics }); } catch { return null; } }).filter((x) => x && x.args.safe === safe.address);
  const signed = e.find((x) => x.eventName === 'Countersigned' && x.args.safeTxHash === hash)?.args.signers, base = { gas: Number(BigInt(r.gasUsed)), fee: BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice || 0) };
  if (signed !== undefined) return { ...base, by: signed === 0n ? 'paper' : signed >> 255n ? 'earlier' : 'phone' };
  const exit = e.find((x) => x.eventName === 'EscapeUsed'); // also comes with Protected when the exit changed the keys, so it is asked first
  return { ...base, by: exit ? (exit.args.newPolicy === zeroAddress ? 'left' : 'exitKeys') : e.some((x) => x.eventName === 'RuleUsed') ? 'rule' : e.some((x) => x.eventName === 'Protected') ? 'on' : 'owners' };
}
/** A payment X Layer refused. Nothing on-chain lists these, so each must be known by its transaction. Everything shown is read from it. */
export async function readRefused(safe, tx, nonce) {
  const [t, r] = await Promise.all([rpc('eth_getTransactionByHash', [tx]), rpc('eth_getTransactionReceipt', [tx])]);
  if (!t || r?.status !== '0x0' || getAddress(t.to) !== safe.address) return null;
  const x = C.readExec(t.input, nonce);
  if (!x) return null;
  const hash = safeTxHash(safe.address, x.tx), signatures = await ownerSignatures(hash, x.signatures, safe.owners), b = t.blockTimestamp || (await rpc('eth_getBlockByNumber', [t.blockNumber, false])).timestamp;
  return { hash, tx: x.tx, signatures, chain: tx, at: Number(BigInt(b)), refused: true, gas: Number(BigInt(r.gasUsed)), fee: BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice || 0) };
}
