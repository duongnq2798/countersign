// Shared chain access. Everything here only reads X Layer mainnet; nothing can send a transaction.
import { parseAbi, encodeFunctionData, decodeFunctionResult, keccak256, encodeAbiParameters, pad, toHex } from 'viem';

/** Two public nodes run by OKX. When one is silent or overloaded, the next try goes to the other. */
const NODES = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'];
export const EXPLORER = 'https://www.oklink.com/x-layer/address/';
export const USDT0 = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736';
export const ZERO = '0x0000000000000000000000000000000000000000';

/** X Layer could not be reached or is overloaded. */
export class NetworkError extends Error {}
/** X Layer answered, and the call itself failed. Retrying cannot help. */
export class CallError extends Error {}

export async function rpc(method, params) {
  let last = 'no answer';
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(NODES[i % 2], {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(6000),
      });
      if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      if ('result' in d) return d.result;
      last = d.error?.message || 'unexpected answer';
      if (/revert|EVM error|invalid opcode|out of gas|stack|jump/i.test(last)) throw new CallError(last);
    } catch (e) { if (e instanceof CallError) throw e; last = e.message; }
    await new Promise((r) => setTimeout(r, 300 * 2 ** i));
  }
  throw new NetworkError(last);
}

export const abi = parseAbi([
  'function setup(address[],uint256,address,bytes,address,address,uint256,address)',
  'function createProxyWithNonce(address,bytes,uint256) returns (address)',
  'function execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes) returns (bool)',
  'function setGuard(address)', 'function setFallbackHandler(address)', 'function multiSend(bytes)',
  'function balanceOf(address) view returns (uint256)', 'function transfer(address,uint256) returns (bool)',
  'function transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,bytes)',
  'function VERSION() view returns (string)', 'function getThreshold() view returns (uint256)', 'function getOwners() view returns (address[])',
  'function getModulesPaginated(address,uint256) view returns (address[],address)', 'function DOMAIN_SEPARATOR() view returns (bytes32)',
]);
export const enc = (functionName, args = []) => encodeFunctionData({ abi, functionName, args });
export const dec = (functionName, data) => decodeFunctionResult({ abi, functionName, data });
export const params = (types, values) => encodeAbiParameters(types.map((type) => ({ type })), values);
export const word = (n) => pad(toHex(n));
export const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
/** Storage slot of balanceOf[account] in USDT0 on X Layer (mapping at slot 51). */
export const usdtSlot = (account) => keccak256(params(['address', 'uint256'], [account, 51n]));
export const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
