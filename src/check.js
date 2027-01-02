// Reads what is at an address on X Layer, for the page of a Safe (/safe/0x…). Nothing here can send a transaction.
// What the answers mean is decided in safe/verdict.js. `rpc` is (method, params) => result and throws when nobody answers.
// An answer that is missing stays null or throws. It is never filled in, because a silent node must not look like a safe Safe.
import { decodeFunctionResult, encodeFunctionData, getAddress, keccak256, parseAbi, zeroAddress } from 'viem';
import * as C from '../core/countersign.js';
import { CORE, MULTICALL } from '../core/live.js';
import { EOA_POLICY, eoaPolicyAbi } from '../core/okx-policy.js';
import { TOKENS } from '../core/tokens.js';

const SENTINEL = '0x0000000000000000000000000000000000000001';
export const GUARD_SLOT = '0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8';
/** Our first version. Only our own test Safe used it. */
export const V1 = '0x6107ADE0C3179612F175A7c323131B4d1afE3a05';
// Exactly the contracts that the attack suite runs against. Each version also has a build without the events that Safe's service reads
// on layer 2: Countersign protects such a Safe too, but the service lists none of its transactions.
const TESTED = {
  '0x3e5c63644e683549055b9be8653de26e0b4cd36e': '1.3.0', '0xfb1bffc9d739b8d520daf37df666da4c687191ea': '1.3.0', '0x29fcb43b46531bca003ddc8fcb67ffe91900c762': '1.4.1', '0xedd160febbd92e350d4d398fb636302fccd67c7e': '1.5.0',
}, QUIET = {
  '0xd9db270c1b5e3bd161e8c8503c55ceabee709552': '1.3.0', '0x69f4d1788e39c87893c980c06edf4b7f686e2938': '1.3.0', '0x41675c099f32341bf84bfc5382af534df5c7461a': '1.4.1', '0xff51a5898e281db6dfc7855790607438df2ca44b': '1.5.0',
};
/** The code of a genuine Safe proxy, of 1.3.0, 1.4.1 and 1.5.0: the same list as in the contract's `configure`. A Safe can have moved to a newer version since. Any other code could answer whatever it likes. */
const PROXY = ['0xb89c1b3bdf2cf8827818646bce9a8f6e372885f8c55e5c07acbd307cb133b000', '0xd7d408ebcd99b2b70be43e20253d6d92a8ea8fab29bd3be7f55b10032331fb4c', '0x4e381985ca68b3e5d27b4425fa581c19cf33146d3f887a3cfca96f55528ea46f'];

const mc = parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])', 'function getEthBalance(address) view returns (uint256)', 'function getCurrentBlockTimestamp() view returns (uint256)', 'function getBlockNumber() view returns (uint256)']);
const safeAbi = parseAbi(['function VERSION() view returns (string)', 'function getThreshold() view returns (uint256)', 'function getOwners() view returns (address[])', 'function nonce() view returns (uint256)', 'function getModulesPaginated(address,uint256) view returns (address[],address)', 'function getStorageAt(uint256,uint256) view returns (bytes)', 'function balanceOf(address) view returns (uint256)']);
const addr = (w) => getAddress(`0x${w.slice(-40)}`);

/** Calls one after the other inside one eth_call, so all at one block. `over`: what the node shall pretend, for this call only. */
export async function together(rpc, calls, over) {
  const data = encodeFunctionData({ abi: mc, functionName: 'aggregate3', args: [calls.map((c) => ({ target: c.to, allowFailure: true, callData: c.data }))] });
  return decodeFunctionResult({ abi: mc, functionName: 'aggregate3', data: await rpc('eth_call', [{ to: MULTICALL, data }, 'latest', ...(over ? [over] : [])]) }).map((r) => ({ ok: r.success, data: r.returnData }));
}
export const ask = (abi, to, functionName, args = []) => ({ to, data: encodeFunctionData({ abi, functionName, args }), read: (r) => { try { return r.ok && r.data !== '0x' ? decodeFunctionResult({ abi, functionName, data: r.data }) : null; } catch { return null; } } });
/** The genuine code that a Safe runs, as its first storage word names it. */
export const runsGenuine = (slot0) => { const a = addr(slot0).toLowerCase(); return a in TESTED || a in QUIET; };
/** More owners than this are not asked about one by one: each is a question of its own, and a node turns away who asks too many. */
const MANY = 60;
const many = async (rpc, list) => { const out = await together(rpc, list); return list.map((q, i) => q.read(out[i])); };
/** For a simulation: what somebody holds at the end, and the block it ran on. */
export const holds = (token, who) => (token === zeroAddress ? ask(mc, MULTICALL, 'getEthBalance', [who]) : ask(safeAbi, token, 'balanceOf', [who]));
export const atBlock = ask(mc, MULTICALL, 'getBlockNumber');

/** Of these addresses, the Safes that X Layer says have `who` as an owner. */
export async function ownedBy(rpc, list, who) { const own = list.length ? await many(rpc, list.map((a) => ask(safeAbi, a, 'getOwners'))) : []; return list.filter((_, i) => own[i]?.includes(getAddress(who))); }

/**
 * @returns { is: 'wallet', used, off, okb } where no contract is, { is: 'contract' } for any other contract, or { is: 'safe', … }
 * `kinds` is empty for a Safe that is not judged by its owners: code we did not test, or very many owners.
 * `holds` has OKB under the zero address; null there means that this token did not answer.
 */
export async function readAddress(rpc, address, core = CORE) {
  const a = getAddress(address), code = await rpc('eth_getCode', [a, 'latest']), disabled = (o) => ask(eoaPolicyAbi, EOA_POLICY, 'isEoaSignDisabled', [o]);
  if (code === '0x' || code.startsWith('0xef0100')) { // the second is an ordinary account that borrows code (EIP-7702)
    const [sent, [off, okb, owners]] = await Promise.all([rpc('eth_getTransactionCount', [a, 'latest']), many(rpc, [disabled(a), holds(zeroAddress, a), ask(safeAbi, a, 'getOwners')])]);
    if (off === null || okb === null) throw new Error('incomplete answer');
    // A node that is behind does not know a new Safe yet. So nothing is called a wallet before the code was asked for twice, and while it
    // answers like a Safe it is none.
    if (code === '0x' && (owners?.length || (await rpc('eth_getCode', [a, 'latest'])) !== '0x')) throw new Error('the node is behind');
    return { is: 'wallet', address: a, used: BigInt(sent) > 0n || code !== '0x', off, okb };
  }
  const s = (fn, args) => ask(safeAbi, a, fn, args), genuine = PROXY.includes(keccak256(code));
  // Asked alone first: another contract may burn all the gas of the question, and the answers of the others with it.
  if (!genuine && !(await many(rpc, [s('getOwners')]))[0]?.length) return { is: 'contract', address: a };
  const c = (fn) => ask(C.abi, core, fn, [a]), known = Object.keys(TOKENS);
  const [slot0, [version, threshold, owners, nonce, modules, guard, block, time, state, escape, level, vetoed, okb, ...sums]] = await Promise.all([rpc('eth_getStorageAt', [a, '0x0', 'latest']), many(rpc, [
    s('VERSION'), s('getThreshold'), s('getOwners'), s('nonce'), s('getModulesPaginated', [SENTINEL, 20n]), s('getStorageAt', [BigInt(GUARD_SLOT), 1n]), atBlock, ask(mc, MULTICALL, 'getCurrentBlockTimestamp'),
    c('state'), c('escapes'), c('level'), c('vetoedAt'), holds(zeroAddress, a), ...known.map((x) => holds(x, a))])]);
  if (version === null || threshold === null || !owners?.length || nonce === null || !threshold) return { is: 'contract', address: a };
  if ([block, time, state, escape, level, vetoed, okb].includes(null)) throw new Error('incomplete answer');
  const singleton = addr(slot0).toLowerCase(), st = { policy: state[0], generation: state[1], lastJoint: state[2], contestedSince: state[3], vetoedAt: Number(vetoed) };
  // Only a Safe with code we tested is judged by its owners. Any other contract could name thousands, for this visitor to ask about.
  const tested = genuine && (TESTED[singleton] || QUIET[singleton]) === version, each = tested && owners.length <= MANY ? owners : [], off = each.length ? await many(rpc, each.map(disabled)) : [], kinds = {};
  if (off.includes(null)) throw new Error('incomplete answer');
  // A few at a time, so that a Safe with many owners does not get this visitor turned away. A question without an answer stops everything.
  for (let i = 0; i < each.length; i += 5) await Promise.all(each.slice(i, i + 5).map(async (o, k) => { const has = await rpc('eth_getCode', [o, 'latest']); kinds[o] = off[i + k] ? 'off' : has === '0x' || has.startsWith('0xef0100') ? 'ordinary' : 'contract'; }));
  return {
    is: 'safe', address: a, version, threshold: Number(threshold), owners: [...owners], kinds, nonce, modules: modules ? [...modules[0]] : null, guard: guard && addr(guard), quiet: singleton in QUIET,
    tested, holds: { [zeroAddress]: okb, ...Object.fromEntries(known.map((x, i) => [x, sums[i]])) },
    block: Number(block), now: Number(time), level: Number(level), state: st, exit: C.readExit(st, { newPolicy: escape[0], queuedAt: escape[1], readyAt: escape[2] }, Number(time)),
  };
}
