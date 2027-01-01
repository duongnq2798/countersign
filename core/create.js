// A new Safe that is protected from its first moment: created, given its owners, its approval keys and Countersign in one
// transaction. The first owner signs once. It starts as an ordinary Safe with that one owner, whose signature then allows a
// single list of steps: add the other owners, set how many must sign, turn Countersign on. All of it happens, or nothing does.
// Pure code: no network, no storage.
import { encodeAbiParameters, encodeFunctionData, getAddress, getContractAddress, keccak256, parseAbi, zeroAddress } from 'viem';
import * as C from './countersign.js';
import { DEFAULT_HANDLER, MULTICALL } from './live.js';
import { plainTx } from './safe-tx.js';

/** Safe 1.5.0, whose guard also covers modules. The same code the attack suite runs against (npm run test:1.5.0). */
export const VERSION = '1.5.0', FACTORY = '0x14F2982D601c9458F93bd70B218933A6f8165e7b', SINGLETON = '0xEdd160fEBBD92E350D4D398fb636302fccd67C7e';
export const MAX_OWNERS = 10;

const abi = parseAbi([
  'function setup(address[],uint256,address,bytes,address,address,uint256,address)', 'function createProxyWithNonce(address,bytes,uint256) returns (address)', 'function addOwnerWithThreshold(address,uint256)',
  'function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])',
]);
const enc = (functionName, args) => encodeFunctionData({ abi, functionName, args });

/** What is wrong with a choice of owners: '' when nothing is. */
export function ownersProblem(owners, threshold, safe) {
  const list = owners.map((o) => getAddress(o));
  if (!list.length || list.length > MAX_OWNERS) return 'count';
  if (new Set(list).size !== list.length) return 'twice';
  if (list.some((o) => BigInt(o) <= 0xffffn || (safe && o === getAddress(safe)))) return 'address'; // zero, Safe's own list marker, and X Layer's built-in programs
  return Number.isInteger(threshold) && threshold >= 1 && threshold <= list.length ? '' : 'threshold';
}
const start = (first) => enc('setup', [[getAddress(first)], 1n, zeroAddress, '0x', DEFAULT_HANDLER, zeroAddress, 0n, zeroAddress]);
export const createCall = (first, salt) => ({ to: FACTORY, data: enc('createProxyWithNonce', [SINGLETON, start(first), BigInt(salt)]) });
/** keccak256 of what the factory deploys: its proxyCreationCode() followed by SINGLETON. test/create.mjs compares it with the live factory. */
const PROXY = '0xc00f8ed2d8e1bacf9a81836a956d9be01fbb50416bce76c09d18859e6bb6d223';
/** The address the Safe will have, worked out here so that no server gets to name it. It depends on the first owner and the salt, not on the others. */
export const safeAddress = (first, salt) => getContractAddress({ opcode: 'CREATE2', from: FACTORY, bytecodeHash: PROXY, salt: keccak256(encodeAbiParameters([{ type: 'bytes32' }, { type: 'uint256' }], [keccak256(start(first)), BigInt(salt)])) });
/** The one Safe transaction the first owner signs. Countersign's own call comes last, because it checks everything before it. */
export function setupTx({ core, handler, safe, policy, owners, threshold }) {
  const problem = ownersProblem(owners, threshold, safe);
  if (problem) throw new Error(`owners: ${problem}`);
  const others = owners.slice(1), join = others.map((o, i) => ({ to: safe, data: enc('addOwnerWithThreshold', [getAddress(o), BigInt(i === others.length - 1 ? threshold : 1)]) }));
  return plainTx({ ...C.batch([...join, ...C.installCalls(core, handler, safe, policy, VERSION)]), nonce: 0n });
}
/**
 * @param enroll the call that publishes the approval keys, or '0x' when they are on X Layer already  @param signature the first owner's, over setupTx
 * @param made true when somebody already created the empty Safe at this address. That changes nothing about it, so the rest just follows.
 */
export const openCall = ({ core, first, salt, safe, enroll, tx, signature, made = false }) => ({ to: MULTICALL, data: enc('aggregate3', [[...(made ? [] : [createCall(first, salt)]), ...(enroll === '0x' ? [] : [{ to: core, data: enroll }]), { to: safe, data: C.execCall(tx, signature) }].map((c) => ({ target: c.to, allowFailure: false, callData: c.data }))]) });
