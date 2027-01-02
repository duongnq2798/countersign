import { createPublicClient, decodeErrorResult, decodeFunctionResult, encodeFunctionData, fallback, getAddress, http, isAddress, multicall3Abi, parseAbi, type Address, type Hex } from 'viem';
import { xLayer } from 'viem/chains';
import { CHAIN_ID, MULTICALL, SLH_DSA, abi as coreAbi, slhDsaInput } from './core.js';
import { fail, meaning } from './errors.js';

/** A call that anybody can send. Nothing in this package sends it. */
export interface Call { to: Address; data: Hex; value: bigint }
/** Anything that answers JSON-RPC questions, such as a viem public client. Only reading methods are ever asked. */
export interface Reader { request(args: { method: any; params?: any }): Promise<any> }
export interface Simulated { ok: boolean; reason: string | null; meaning: string | null }

/** The only questions this package asks a node. None of them can change anything. */
const READS = new Set(['eth_chainId', 'eth_call', 'eth_getCode', 'eth_blockNumber', 'eth_getLogs']);
/** Two public nodes of X Layer. When one is silent or overloaded, the other is asked. */
export const NODES = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'];

export const safeAbi = parseAbi([
  'function VERSION() view returns (string)', 'function getThreshold() view returns (uint256)', 'function getOwners() view returns (address[])', 'function nonce() view returns (uint256)',
  'function getModulesPaginated(address,uint256) view returns (address[],address)', 'function getStorageAt(uint256,uint256) view returns (bytes)', 'function approvedHashes(address,bytes32) view returns (uint256)',
]);
export const tokenAbi = parseAbi(['function decimals() view returns (uint8)', 'function symbol() view returns (string)', 'function totalSupply() view returns (uint256)', 'function supportsInterface(bytes4) view returns (bool)', 'function balanceOf(address) view returns (uint256)']);
export const multicallAbi = parseAbi(['function getEthBalance(address) view returns (uint256)', 'function getCurrentBlockTimestamp() view returns (uint256)', 'function getBlockNumber() view returns (uint256)']);

export type Ask = [abi: readonly any[], to: Address, functionName: string, args?: readonly unknown[]];

export const toAddress = (name: string, v: unknown): Address => {
  // Mixed case carries a checksum, and a wrong one means a typing error.
  if (typeof v !== 'string' || !isAddress(v, { strict: false }) || (/[a-f]/.test(v.slice(2)) && /[A-F]/.test(v.slice(2)) && !isAddress(v))) return fail('bad-input', `${name} is not an address`);
  return getAddress(v);
};
export const isHash = (v: unknown): v is Hex => typeof v === 'string' && /^0x[0-9a-fA-F]{64}$/.test(v);

export function makeChain(reader?: Reader) {
  const client: Reader = reader ?? (createPublicClient({ chain: xLayer, transport: fallback(NODES.map((url) => http(url, { timeout: 10_000, retryCount: 4, retryDelay: 400 }))) }) as Reader);
  let checked: Promise<void> | null = null;

  async function raw(method: string, params: unknown[] = []): Promise<any> {
    if (!READS.has(method)) throw new Error(`${method} is not a reading method`);
    try { return await client.request({ method, params }); } catch (e) { return fail('no-answer', `X Layer did not answer ${method}: ${(e as any)?.details || (e as Error)?.message || e}`, e); }
  }
  /** Signatures here are only good for X Layer mainnet, so a node of another chain is refused before anything is believed. */
  const onXLayer = () => (checked ??= raw('eth_chainId').then((id) => { if (Number(BigInt(id)) !== CHAIN_ID) fail('wrong-chain', `This node is on chain ${Number(BigInt(id))}. Countersign is on X Layer, chain ${CHAIN_ID}.`); }).catch((e) => { checked = null; throw e; }));
  const rpc = async (method: string, params: unknown[] = []) => { await onXLayer(); return raw(method, params); };

  const together = async (calls: { to: Address; data: Hex }[]) => decodeFunctionResult({
    abi: multicall3Abi, functionName: 'aggregate3',
    data: await rpc('eth_call', [{ to: MULTICALL, data: encodeFunctionData({ abi: multicall3Abi, functionName: 'aggregate3', args: [calls.map((c) => ({ target: c.to, allowFailure: true, callData: c.data }))] }) }, 'latest']),
  });
  async function ask(list: Ask[]): Promise<any[]> {
    const out = await together(list.map(([abi, to, functionName, args = []]) => ({ to, data: encodeFunctionData({ abi, functionName, args } as any) })));
    return out.map((r, i) => { try { return r.success && r.returnData !== '0x' ? decodeFunctionResult({ abi: list[i]![0], functionName: list[i]![2], data: r.returnData } as any) : null; } catch { return null; } });
  }
  // Public nodes turn away whoever asks too often, so reads that are wanted at the same moment go out as one question.
  let queue: { list: Ask[]; ok: (r: any[]) => void; no: (e: unknown) => void }[] = [];
  const flush = async () => {
    const all = queue; queue = [];
    try { const out = await ask(all.flatMap((q) => q.list)); let at = 0; for (const q of all) q.ok(out.slice(at, (at += q.list.length))); } catch (e) { for (const q of all) q.no(e); }
  };
  return {
    rpc,
    code: async (address: Address): Promise<Hex> => (await rpc('eth_getCode', [address, 'latest'])) || '0x',
    /** Many reads in one question, so all at one block. One that failed gives null, never a made-up value. */
    readMany: (list: Ask[]): Promise<any[]> => (list.length ? new Promise((ok, no) => { if (queue.push({ list, ok, no }) === 1) setTimeout(flush, 0); }) : Promise.resolve([])),
    /** The same for contracts that a stranger may have written: one that burns all the gas then spoils only its own answer. */
    readAlone: (list: Ask[]): Promise<any[]> => (list.length ? ask(list) : Promise.resolve([])),
    /** Asks X Layer's own verifier about a paper signature. */
    async paperSigned(publicKey: Hex, digest: Hex, signature: Hex): Promise<boolean> {
      let input: Hex;
      try { input = slhDsaInput(publicKey, digest, signature); } catch { return false; }
      const word = await rpc('eth_call', [{ to: SLH_DSA, data: input }, 'latest']);
      return !word || word === '0x' ? fail('no-answer', "X Layer's SLH-DSA verifier did not answer") : BigInt(word) === 1n;
    },
    /** Runs calls one after the other on X Layer's present state, without sending them. */
    async simulate(calls: Call[]): Promise<Simulated[]> {
      if (!calls.length) fail('bad-input', 'There is no call to simulate');
      for (const c of calls) if (c.value) fail('bad-input', 'Only calls without OKB can be simulated here');
      return (await together(calls)).map((r) => { if (r.success) return { ok: true, reason: null, meaning: null }; const reason = reasonOf(r.returnData); return { ok: false, reason, meaning: meaning(reason) }; });
    },
  };
}
/** Waits for all of them and then throws the first error in the order given, so the same mistake always gives the same message. */
export async function inOrder<T extends readonly unknown[]>(jobs: { [K in keyof T]: Promise<T[K]> }): Promise<T> { const all = await Promise.allSettled(jobs); for (const r of all) if (r.status === 'rejected') throw r.reason; return all.map((r: any) => r.value) as any; }
export type Chain = ReturnType<typeof makeChain>;
function reasonOf(data: Hex): string { try { const e: any = decodeErrorResult({ abi: coreAbi, data }); return e.errorName === 'Error' ? String(e.args[0]) : e.errorName; } catch { return data === '0x' ? 'no reason given' : data.slice(0, 74); } }
