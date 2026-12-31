// The apps' only contact with the outside: X Layer, Safe's transaction service, and the free route. Both servers are
// treated as untrusted: whatever they say is recomputed or re-checked by core/ before anyone sees it.
import { decodeErrorResult, decodeFunctionResult, encodeFunctionData, getAddress, parseAbi, zeroAddress } from 'viem';
import live from './addresses.json';
import { NetworkError } from '../chain.js';
import * as C from '../../../core/countersign.js';
import { freeSucceeded, sendFree } from '../../../core/gasless.js';
import { SERVICE, ServiceDown, byHash, nextFree, pending } from '../../../core/safe-service.js';
import { safeTxHash } from '../../../core/safe-tx.js';

// Only a development build can be pointed at the private test chain.
const devUrl = import.meta.env.DEV ? new URLSearchParams(location.search).get('dev') : null;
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
  Object.assign(net, { core: d.core, handler: d.handler, gasless: d.gasless, dev: d });
}

// ---------------------------------------------------------------------------------------------------------------- reading
const MULTICALL = '0xcA11bde05977b3631167028862bE2a173976CA11';
const mc = parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])', 'function getEthBalance(address) view returns (uint256)', 'function getCurrentBlockTimestamp() view returns (uint256)']);
const safeAbi = parseAbi(['function VERSION() view returns (string)', 'function getThreshold() view returns (uint256)', 'function getOwners() view returns (address[])', 'function nonce() view returns (uint256)', 'function getModulesPaginated(address,uint256) view returns (address[],address)', 'function getStorageAt(uint256,uint256) view returns (bytes)', 'function balanceOf(address) view returns (uint256)']);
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
  const st = { policy: state[0], generation: state[1], lastJoint: state[2], contestedSince: state[3], vetoedAt: Number(vetoed) }, now = Number(time), policy = st.policy === zeroAddress ? null : await loadPolicy(st.policy), a = (w) => getAddress(`0x${w.slice(-40)}`);
  if (!policy && st.policy !== zeroAddress) throw new NetworkError('keys not readable yet');
  return {
    address: safe, version, threshold: Number(threshold), owners: [...owners], nonce, modules: [...(modules?.[0] || [])], guard: a(guard), handler: a(handler), usdt, okb, now, state: st, level: Number(level), generation: st.generation,
    on: Number(level) > 0, policy, exit: C.readExit(st, { newPolicy: escape[0], queuedAt: escape[1], readyAt: escape[2] }, now),
  };
}
const svcFetch = (url, o) => fetch(url.replace(SERVICE, net.service), o);
export const loadPending = (safe) => pending(safe.address, safe.nonce, safe.owners, svcFetch);
/** The number for a new proposal, read afresh, because the screen's own list can be 15 seconds old. */
export async function freeNumber(safe) { const [nonce] = await readMany([[safeAbi, safe.address, 'nonce']]); if (nonce === null) throw new NetworkError('incomplete answer'); return nextFree(safe.address, nonce, safe.owners, svcFetch); }
export const loadOne = (safe, hash) => byHash(safe.address, hash, safe.owners, svcFetch);
export async function safesOf(owner) { const r = await svcFetch(`${SERVICE}/v1/owners/${getAddress(owner)}/safes/`, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new NetworkError(`HTTP ${r.status}`); return (await r.json()).safes.map((x) => getAddress(x)); }
/** Executed transactions that touched Countersign, newest first: the app finds standing rules in them and reads each from the chain. */
export async function ruleHistory(safe) { const r = await svcFetch(`${SERVICE}/v2/safes/${safe.address}/multisig-transactions/?executed=true&ordering=-nonce&limit=100`, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new NetworkError(`HTTP ${r.status}`); return (await r.json()).results; }

const post = async (path, body) => { const r = await svcFetch(SERVICE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }).catch((e) => { throw new ServiceDown(e.message); }); if (!r.ok) throw new ServiceDown(`HTTP ${r.status}`); };
export const propose = (safe, tx, sender, signature) => post(`/v1/safes/${safe.address}/multisig-transactions/`, { ...Object.fromEntries(Object.entries(tx).map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v])), safe: safe.address, contractTransactionHash: safeTxHash(safe.address, tx), sender, signature, origin: 'Countersign' });
export const confirmTx = (hash, signature) => post(`/v1/multisig-transactions/${hash}/confirmations/`, { signature });

// ---------------------------------------------------------------------------------------------------------------- sending
const runAbi = parseAbi(['function run(address safe,bytes call_)']);
/** Would this call succeed right now? Throws Reverted with the contract's own reason. */
export const preflight = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
/**
 * Sends a call for Countersign, or an execTransaction for a Safe. Free first; if X Layer declines, from the connected wallet.
 * @returns { hash, free }. Throws Reverted when the chain says no, or Error('needs wallet').
 */
export async function deliver(to, data, wallet, onStage = () => {}) {
  onStage('checking');
  await preflight(to, data);
  const inner = getAddress(to) === getAddress(net.core) ? data : encodeFunctionData({ abi: runAbi, functionName: 'run', args: [to, data] });
  let hash, free = false;
  if (net.gasless) try {
    const gas = BigInt(await rpc('eth_estimateGas', [{ to: net.gasless, data: inner }]));
    onStage('sending'); hash = await sendFree(rpc, net.gasless, inner, (gas * 13n) / 10n); free = true;
  } catch (e) { console.warn('free route:', e.message); } // also when it reverts: the call itself was just checked, and this route serves only protected Safes
  if (!hash) { if (!wallet) throw new Error('needs wallet'); onStage('wallet'); hash = await wallet.send(to, data); }
  onStage('waiting');
  for (let i = 0; i < 60; i++) {
    const r = await rpc('eth_getTransactionReceipt', [hash]).catch(() => null);
    if (r) { if (r.status !== '0x1' || (free && !freeSucceeded(r))) throw new Reverted('failed on chain'); return { hash, free }; }
    await new Promise((x) => setTimeout(x, 1500));
  }
  throw Object.assign(new Error('unconfirmed'), { hash });
}
