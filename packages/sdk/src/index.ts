import { getAddress } from 'viem';
import { makeApprove } from './approve.js';
import { makeChain, toAddress, type Call, type Reader, type Simulated } from './chain.js';
import { deployment, safeTxTypedData } from './core.js';
import { makeExplain, readTransaction, type Explain, type SafeTransactionInput } from './explain.js';
import { makeReads, type Contracts, type Reads, type SafeInfo } from './safe.js';
import { makeSetup } from './setup.js';
import { makeWatch } from './watch.js';
import type { Address } from 'viem';

/** Countersign on X Layer mainnet, chain 196. */
export const CONTRACTS: Readonly<Contracts> = Object.freeze({ countersign: getAddress(deployment.countersign.address), handler: getAddress(deployment.handler.address) });

export interface Options {
  /** A viem public client, or anything else with `request({ method, params })`. X Layer's two public nodes if you say nothing. */
  client?: Reader;
  /** Only for a private test chain. The contracts on mainnet if you say nothing. */
  contracts?: Contracts;
}

/** What `createCountersign` gives. Spelled out from its parts, so that an editor shows the description of each method. */
export type Countersign = Pick<Reads, 'getSafe' | 'getDecision' | 'getBudget' | 'getToken'> & Pick<Explain, 'explain' | 'check'> & ReturnType<typeof makeApprove> & ReturnType<typeof makeSetup> & ReturnType<typeof makeWatch> & {
  /** The addresses in use. */
  contracts: Contracts;
  /** What an owner's wallet signs, for `signTypedData`. */
  ownerTypedData(safe: Address | SafeInfo, transaction: SafeTransactionInput): ReturnType<typeof safeTxTypedData>;
  /** Would X Layer take this call now? Several calls are tried one after the other, each on top of the one before. Nothing is sent. */
  simulate<T extends Call | Call[]>(calls: T): Promise<T extends Call[] ? Simulated[] : Simulated>;
};

/** Everything that reads X Layer or builds a call for it. It holds no key, stores nothing and sends nothing. */
export function createCountersign({ client, contracts = CONTRACTS }: Options = {}): Countersign {
  const chain = makeChain(client), at = { countersign: getAddress(contracts.countersign), handler: getAddress(contracts.handler) }, reads = makeReads(chain, at), explaining = makeExplain(chain, at, reads);
  const { getSafe, getDecision, getBudget, getToken } = reads, { explain, check } = explaining;
  return {
    contracts: at, getSafe, getDecision, getBudget, getToken, explain, check,
    ...makeApprove(chain, at, reads, explaining), ...makeSetup(chain, at, reads), ...makeWatch(chain, at, reads),
    ownerTypedData: (safe, transaction) => safeTxTypedData(toAddress('The Safe', typeof safe === 'string' ? safe : safe.address), readTransaction(transaction)),
    async simulate<T extends Call | Call[]>(calls: T): Promise<T extends Call[] ? Simulated[] : Simulated> { const r = await chain.simulate(Array.isArray(calls) ? calls : [calls]); return (Array.isArray(calls) ? r : r[0]) as any; },
  };
}
export { CHAIN_ID, abi } from './core.js';
export { NODES } from './chain.js';
export { CountersignError } from './errors.js';
export { approvalKeyFromSeed, paperKeyFromSeed, paperKeyFromWords } from './keys.js';
export { readEvent } from './watch.js';
export type { ErrorCode } from './errors.js';
export type { Key } from './keys.js';
export type { Call, Reader, Simulated } from './chain.js';
export type { OwnerSignature, SafeTransaction } from './core.js';
export type { Approval, ApproveOptions, OwnerSignatures, SignOptions } from './approve.js';
export type { Change, Explanation, Missing, Payment, Readiness, SafeTransactionInput } from './explain.js';
export type { Approver, Budget, Contracts, Decision, Exit, KeySet, Payroll, Period, Rule, SafeInfo, Token } from './safe.js';
export type { Membership, NewSafe, PaymentInput, Waiting } from './setup.js';
export type { CountersignEvent, EventRange, WatchOptions } from './watch.js';
