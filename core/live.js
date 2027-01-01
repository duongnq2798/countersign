// "Steal it yourself" on mainnet: what the page signs and what the relay sends. Both build every call from here, so the
// relay never takes a call from anyone: it takes keys and signatures, and rebuilds the rest.
import { concat, encodeAbiParameters, encodeFunctionData, getAddress, getContractAddress, keccak256, parseAbi, zeroAddress } from 'viem';
import * as C from './countersign.js';
import { plainTx } from './safe-tx.js';

export const CORE = '0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e', HANDLER = '0x580751f25640C985474ee3162886DD9979C93562';
export const FACTORY = '0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67', SINGLETON = '0x29fcB43b46531BcA003ddC8FCB67FFE91900C762', DEFAULT_HANDLER = '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99', MULTICALL = '0xcA11bde05977b3631167028862bE2a173976CA11';
/** What the demo wallet lends each Safe. The approved payment gives it back. */
export const LOAN = 10_000_000_000_000n; // 0.00001 OKB
/** How long after setup the relay still pays for a Safe. The Safe itself stays, and anyone with the keys can go on with their own OKB. */
export const SESSION = 30 * 60;
export const THEFTS = ['drain', 'guard'];

const abi = parseAbi([
  'function setup(address[],uint256,address,bytes,address,address,uint256,address)', 'function createProxyWithNonce(address,bytes,uint256) returns (address)',
  'function aggregate3Value((address target,bool allowFailure,uint256 value,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])',
]);
const enc = (functionName, args) => encodeFunctionData({ abi, functionName, args });
const start = (owners) => enc('setup', [owners.map((o) => getAddress(o)), 2n, zeroAddress, '0x', DEFAULT_HANDLER, zeroAddress, 0n, zeroAddress]);
/** An ordinary Safe 1.4.1 that needs both owners. Calling the factory with this returns the address it will have. */
export const createCall = (owners, salt) => ({ to: FACTORY, data: enc('createProxyWithNonce', [SINGLETON, start(owners), BigInt(salt)]) });
/** keccak256 of what the factory deploys: its proxyCreationCode() followed by SINGLETON. test/live.mjs compares it with the live factory. */
const PROXY = '0xe298282cefe913ab5d282047161268a8222e4bd4ed106300c547894bbefd31ee';
/** The same address, worked out without asking anyone. Once the Safe exists the factory no longer answers, and a phone may scan the code late. */
export const safeAddress = (owners, salt) => getContractAddress({ opcode: 'CREATE2', from: FACTORY, bytecodeHash: PROXY, salt: keccak256(encodeAbiParameters([{ type: 'bytes32' }, { type: 'uint256' }], [keccak256(start(owners)), BigInt(salt)])) });
export const policyFor = (core, safe, phone, paper) => C.makePolicy(core, { safe, threshold: 1, phones: [{ publicKey: phone }], paper });

/** The Safe transactions of a run. Setup uses number 0; a refused theft uses up no number, so theft and payment both have 1. */
export const installTx = (core, handler, safe, policy) => plainTx({ ...C.batch(C.installCalls(core, handler, safe, policy, '1.4.1')), nonce: 0n });
export const theftTx = (kind, { safe, thief }) => plainTx({ ...C.batch(kind === 'drain' ? [{ to: thief, value: LOAN }] : C.removeCalls(safe, '1.4.1')), nonce: 1n });
export const paymentTx = (payer) => plainTx({ to: payer, value: LOAN, data: '0x', nonce: 1n });

/** One transaction: create the Safe, publish its approval keys, turn protection on, lend it the money. All or nothing. */
export function openCall({ core, handler, owners, salt, safe, phone, paper, phoneProof, paperProof, signatures }) {
  const policy = policyFor(core, safe, phone, paper), calls = [
    createCall(owners, salt), { to: core, data: C.enrollCall(policy, paperProof, { [policy.phones[0].publicKey]: phoneProof }) },
    { to: safe, data: C.execCall(installTx(core, handler, safe, policy.address), signatures) }, { to: safe, data: '0x', value: LOAN },
  ];
  return { to: MULTICALL, value: LOAN, data: enc('aggregate3Value', [calls.map((c) => ({ target: c.to, allowFailure: false, value: c.value || 0n, callData: c.data }))]) };
}
export const joined = (list) => concat(list.map((x) => x.signature));
