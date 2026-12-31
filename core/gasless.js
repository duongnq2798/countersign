// X Layer runs whitelisted calls at zero gas price. EntryPoint 0.7 is on that list, and CountersignGasless is an account
// behind it that forwards to Countersign. A throwaway key signs the outer transaction: it holds nothing and decides nothing.
import { concat, decodeEventLog, encodeFunctionData, hexToBigInt, pad, parseAbi, size, toHex, zeroHash } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { CHAIN_ID } from './safe-tx.js';

export const ENTRY_POINT = '0x0000000071727De22E5E9d8BAf0edAc6f37da032', WHITELIST = '0x19787404b0c70021b4752028f7e3a92313885B27';
const abi = parseAbi(['struct Op {address sender;uint256 nonce;bytes initCode;bytes callData;bytes32 accountGasLimits;uint256 preVerificationGas;bytes32 gasFees;bytes paymasterAndData;bytes signature;}', 'function handleOps(Op[] ops,address beneficiary)', 'function getGaslessAllowance(address to,bytes data) view returns (bool,uint64)', 'event UserOperationEvent(bytes32 indexed userOpHash,address indexed sender,address indexed paymaster,uint256 nonce,bool success,uint256 actualGasCost,uint256 actualGasUsed)']);

/** @param account CountersignGasless  @param call calldata for Countersign  @param gas for the inner call */
export function handleOps(account, call, gas, beneficiary) {
  const key = hexToBigInt(toHex(crypto.getRandomValues(new Uint8Array(24)))); // a fresh nonce lane, so nobody can block it
  return encodeFunctionData({ abi, functionName: 'handleOps', args: [[{ sender: account, nonce: key << 64n, initCode: '0x', callData: call, accountGasLimits: concat([pad(toHex(100_000n), { size: 16 }), pad(toHex(gas), { size: 16 })]), preVerificationGas: 0n, gasFees: zeroHash, paymasterAndData: '0x', signature: '0x' }], beneficiary] });
}
/** Sends one Countersign call for free. Throws 'not free' when X Layer would charge, so the caller can use a wallet instead. */
export async function sendFree(rpc, account, call, gas) {
  const one = privateKeyToAccount(generatePrivateKey()), data = handleOps(account, call, gas, one.address);
  const q = await rpc('eth_call', [{ to: WHITELIST, data: encodeFunctionData({ abi, functionName: 'getGaslessAllowance', args: [ENTRY_POINT, data] }) }, 'latest']);
  if (size(q) !== 64 || BigInt(q.slice(0, 66)) !== 1n) throw new Error('not free');
  // The calldata floor of EIP-7623 applies to the limit even at zero price.
  const zeros = (data.slice(2).match(/../g) || []).filter((b) => b === '00').length, bytes = size(data), limit = 21000n + 40n * BigInt(bytes - zeros) + 10n * BigInt(zeros) + gas + 300_000n;
  if (limit > BigInt('0x' + q.slice(66))) throw new Error('not free');
  const raw = await one.signTransaction({ chainId: CHAIN_ID, type: 'legacy', nonce: 0, to: ENTRY_POINT, data, gas: limit, gasPrice: 0n, value: 0n });
  return rpc('eth_sendRawTransaction', [raw]);
}
/** The outer transaction succeeds even when our call fails, so its log decides. */
export const freeSucceeded = (receipt) => receipt.logs.some((l) => { try { const e = decodeEventLog({ abi, data: l.data, topics: l.topics }); return e.eventName === 'UserOperationEvent' && e.args.success; } catch { return false; } });
