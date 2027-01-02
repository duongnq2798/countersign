// Types for core.js. The code itself is plain JavaScript in the repository's core/ folder.
import type { Address, Hex, TypedDataDefinition } from 'viem';

export interface SafeTransaction {
  to: Address;
  value: bigint;
  data: Hex;
  /** 0: an ordinary call. 1: a delegatecall, which Countersign's tools accept only for Safe's own batch contract. */
  operation: number;
  safeTxGas: bigint;
  baseGas: bigint;
  gasPrice: bigint;
  gasToken: Address;
  refundReceiver: Address;
  nonce: bigint;
}
export interface Step { to: Address; value?: bigint; data?: Hex; operation?: number }
export interface Target { to: Address; value: bigint; data: Hex; operation: number }
export interface Policy { address: Address; body: Hex; safe: Address; threshold: number; phones: { publicKey: Hex; account: Address; id: Hex }[]; paper: Hex }
export interface RawState { policy: Address; generation: number; lastJoint: number; contestedSince: number; vetoedAt: number }
export interface RawEscape { newPolicy: Address; queuedAt: number; readyAt: number }
export interface RawExit { live: boolean; newPolicy: Address; readyAt: number; endsAt: number; usable: boolean; contested: boolean; rulesFrozen: boolean; vetoEndsAt: number | null; canVeto: boolean; since: bigint; earliest: number }
export interface RawDecision { approved: boolean; until: number; paper: boolean; refusedByPhone: boolean; refusedByPaper: boolean }
export interface Signer { publicKey: Hex; sign(digest: Hex): Hex; wipe(): void }
export interface OwnerSignature { owner: Address; signature: Hex }
export interface Claim { owner: Address; data: Hex; signature: Hex }
export interface TokenInfo { symbol: string; decimals: number; address: Address; unlisted?: boolean }
export type RawAction = { kind: string; [field: string]: any };
export interface RawDescription { actions: RawAction[]; blocked: string | null }
export type DecisionName = 'enroll' | 'transaction' | 'transactions' | 'message' | 'refuse' | 'veto';

export const MULTISEND: Address, MULTICALL: Address, DEFAULT_HANDLER: Address, EOA_POLICY: Address, ML_DSA: Hex, SLH_DSA: Hex, MASTER_COPY: Hex, MAX_OWNERS: number, NEW_SAFE_VERSION: string, CHAIN_ID: number;
export const PERIODS: readonly ['day', 'week', 'month'], WORDS: string[], TOKENS: Record<Address, TokenInfo>;
export const abi: readonly any[], eoaPolicyAbi: readonly any[];
export const deployment: { chainId: number; countersign: { address: Address; block: number }; handler: { address: Address } };

export function batch(calls: Step[]): Target;
export function encode(name: string, args?: unknown[]): Hex;
export function decisionDigest(core: Address, d: { safe: Address; policy: Address; generation?: number; action: DecisionName; subject: Hex; validUntil: number }): Hex;
export function makePolicy(core: Address, x: { safe: Address; threshold: number; phones: { publicKey: Hex; account?: Address }[]; paper: Hex }): Policy;
export function readPolicy(core: Address, address: Address, code: Hex): Policy | null;
export function enrollDigest(core: Address, p: Policy): Hex;
export function enrollCall(p: Policy, paperProof: Hex, phoneProofs: Record<Hex, Hex>): Hex;
export function makeProof(p: Policy, validUntil: number, by: 'paper', signature: Hex): Hex;
export function makeProof(p: Policy, validUntil: number, by: 'phones', signatures: { publicKey: Hex; signature: Hex }[]): Hex;
export function execCall(tx: SafeTransaction, signatures: Hex): Hex;
export function installCalls(core: Address, handler: Address, safe: Address, policy: Address, version: string): Step[];
export function removeCalls(safe: Address, version: string, handler?: Address): Step[];
export function namer(core: Address, handler: Address, describeBatch?: (t: Target) => RawDescription): (call: any) => RawAction | null;
export function readDecision(word: bigint, now: number): RawDecision;
export function readExit(state: RawState, escape: RawEscape, now: number): RawExit;
export function transactionsSubject(hashes: Hex[]): Hex;
export function vetoSubject(state: RawState): Hex;
export function fingerprint(policy: Address, words: string[]): string[];
export const ruleId: { payee(safe: Address, generation: number, token: Address, to: Address): Hex; order(safe: Address, generation: number, call: Target): Hex };

export function ownersProblem(owners: Address[], threshold: number, safe?: Address): '' | 'count' | 'twice' | 'address' | 'threshold';
export function safeAddress(first: Address, salt: bigint | Hex): Address;
export function setupTx(x: { core: Address; handler: Address; safe: Address; policy: Address; owners: Address[]; threshold: number }): SafeTransaction;
export function openCall(x: { core: Address; first: Address; salt: bigint | Hex; safe: Address; enroll: Hex; tx: SafeTransaction; signature: Hex; made?: boolean }): { to: Address; data: Hex };

export function describe(tx: Target, ctx: { safe: Address; extra?: (call: any) => RawAction | null; tokens?: Map<Address, TokenInfo> }): RawDescription;
export function isStop(a: RawAction): boolean;
export function tokenCalls(tx: Target): Address[];
export function unlistedToken(address: Address, symbol: unknown, decimals: unknown, supply: unknown): TokenInfo | null;

export function expired(claim: { data: Hex }, now: number): boolean;
export function fromWords(text: string): Uint8Array;
export function paperKeyFromRoot(root: Uint8Array): Signer;
export function mlDsaKey(seed: Uint8Array): Signer;
export function slhDsaKey(seed: Uint8Array): Signer;
export function mlDsaVerify(publicKey: Hex, digest: Hex, signature: Hex): boolean;
export function slhDsaInput(publicKey: Hex, digest: Hex, signature: Hex): Hex;
export function isProxy(code: Hex): boolean;
export function isSingleton(word: Hex): boolean;

export function parseTx(raw: unknown): SafeTransaction;
export function plainTx(x: Step & { nonce: bigint }): SafeTransaction;
export function safeTxHash(safe: Address, tx: SafeTransaction): Hex;
export function safeTxTypedData(safe: Address, tx: SafeTransaction): TypedDataDefinition;
export function ownerSignatures(hash: Hex, confirmations: { signature: Hex }[], owners: Address[]): Promise<OwnerSignature[]>;
export function contractClaims(confirmations: { signature: Hex }[], owners: Address[]): Claim[];
export function settle(signatures: OwnerSignature[], owners: Address[], approvedBy?: Address[], switchedOff?: Address[], proven?: { signature: Hex }[]): OwnerSignature[];
export function packSignatures(list: OwnerSignature[], threshold: number): Hex;
export interface PendingItem { tx: SafeTransaction; hash: Hex; signatures: OwnerSignature[]; claims: Claim[] }
export function pending(safe: Address, nonce: bigint, owners: Address[], fetcher?: typeof fetch): Promise<{ items: PendingItem[]; rejected: number; more: boolean }>;
export function firstFree(nonce: bigint, items: { tx: { nonce: bigint } }[]): bigint;
