import { type Address, type Hex } from 'viem';
import { inOrder, type Call, type Chain } from './chain.js';
import { decisionDigest, encode, makeProof, mlDsaVerify, transactionsSubject, vetoSubject, type DecisionName } from './core.js';
import { fail } from './errors.js';
import { hashOf, readTransaction, type Explain, type SafeTransactionInput } from './explain.js';
import type { Key } from './keys.js';
import { toPolicy, type Contracts, type KeySet, type Reads, type SafeInfo } from './safe.js';

/**
 * One post-quantum signature over one decision. It holds no secret and is plain JSON, so it can travel to another approver or to whoever
 * sends the call. Whoever uses it works everything out again from the chain: only `validUntil`, `publicKey` and `signature` are taken from here.
 */
export interface Approval {
  action: 'transaction' | 'transactions' | 'refuse' | 'veto';
  safe: Address;
  keySet: Address;
  generation: number;
  /** What was signed for: a transaction hash, the joined hash of several, or the moment an objection starts from. */
  subject: Hex;
  /** Unix seconds. */
  validUntil: number;
  by: 'approver' | 'paper';
  publicKey: Hex;
  signature: Hex;
}
export interface SignOptions {
  /** How many seconds the signature counts from now. 7 days if you say nothing, 1 day for an objection. */
  validFor?: number;
  /** Or the exact moment, in Unix seconds. */
  validUntil?: number;
}
export interface ApproveOptions extends SignOptions {
  /** The approval of another approver, when more than one is needed. All of them must end at the same moment, so that moment is taken over. */
  joins?: Approval;
  /** Sign even though part of the transaction is not understood. Whoever sets this has to know what it does from somewhere else. */
  evenIfNotUnderstood?: boolean;
}
type Protected = SafeInfo & { keySet: KeySet };
export type OwnerSignatures = (Hex | { signature: Hex })[];

const DAY = 86400;

export function makeApprove(chain: Chain, at: Contracts, reads: Reads, explaining: Explain) {
  const core = at.countersign;
  const digestOf = (info: Protected, action: DecisionName, subject: Hex, validUntil: number) => decisionDigest(core, { safe: info.address, policy: info.keySet.address, generation: info.generation, action, subject, validUntil });
  const memberOf = (info: Protected, by: Approval['by'], publicKey: string) => (by === 'paper' ? publicKey.toLowerCase() === info.keySet.paperKey.toLowerCase() : info.keySet.approvers.some((x) => x.publicKey === publicKey.toLowerCase()));

  function until(info: SafeInfo, { validFor, validUntil }: SignOptions, days: number): number {
    const end = validUntil ?? info.time + (validFor ?? days * DAY);
    // A moment in milliseconds would be an approval that practically never ends.
    if (!Number.isSafeInteger(end) || end <= info.time || end > info.time + 366 * DAY) fail('bad-input', 'An approval must end in the future and within a year. Times are in seconds, not milliseconds.');
    return end;
  }
  function sign(info: Protected, action: Approval['action'], subject: Hex, validUntil: number, key: Key): Approval {
    if (!memberOf(info, key.kind, key.publicKey)) fail('wrong-key', `This ${key.kind === 'paper' ? 'paper key' : 'approval key'} is not one of the keys of Safe ${info.address}`);
    if (info.keySet.approvers.some((x) => x.okxAccount && x.publicKey === key.publicKey)) fail('not-supported', 'This approver is an OKX account. Its own wallet has to sign, which this package does not do.');
    return { action, safe: info.address, keySet: info.keySet.address, generation: info.generation, subject, validUntil, by: key.kind, publicKey: key.publicKey, signature: key.sign(digestOf(info, action, subject, validUntil)) };
  }
  /** Checks signatures against the keys the Safe has now and puts them into the contract's form. Nothing an approval says about itself is believed. */
  async function proofOf(info: Protected, action: Approval['action'], subject: Hex, list: Approval[], need: number): Promise<Hex> {
    if (!list.length) fail('not-enough-approvals', 'There is no approval');
    const [first] = list as [Approval], end = first.validUntil;
    if (!Number.isSafeInteger(end) || list.some((x) => x.validUntil !== end)) fail('bad-approval', 'These approvals end at different moments. Sign the later ones with `joins` set to the first.');
    if (end <= info.time) fail('expired', 'This approval has run out');
    const digest = digestOf(info, action, subject, end), paper = list.find((x) => x.by === 'paper'), policy = toPolicy(core, info.keySet);
    const wrong = () => fail('bad-approval', 'An approval does not fit: it is for another transaction, Safe or action, for earlier keys, or damaged');
    if (paper) { // alone it is enough, and the contract takes no other signature next to it
      if (!memberOf(info, 'paper', paper.publicKey)) wrong();
      return await chain.paperSigned(info.keySet.paperKey, digest, paper.signature) ? makeProof(policy, end, 'paper', paper.signature) : wrong();
    }
    const signers = [...new Map(list.map((x) => [x.publicKey.toLowerCase(), x])).values()];
    for (const x of signers) if (!memberOf(info, 'approver', x.publicKey) || !mlDsaVerify(x.publicKey, digest, x.signature)) wrong();
    if (signers.length < need) fail('not-enough-approvals', `${need} approvers must approve together, and ${signers.length} did`);
    return makeProof(policy, end, 'phones', signers.map(({ publicKey, signature }) => ({ publicKey: publicKey.toLowerCase() as Hex, signature })));
  }
  const call = (name: string, args: unknown[]): Call => ({ to: core, data: encode(name, args), value: 0n });
  const listOf = <T>(x: T | T[]): T[] => (Array.isArray(x) ? x : [x]);
  const ofMany = (hashes: Hex[]) => [hashes.length === 1 ? 'transaction' : 'transactions', transactionsSubject(hashes)] as const;
  const hashesOf = (info: SafeInfo, what: SafeTransactionInput | SafeTransactionInput[]) => { const all = listOf(what).map((t) => hashOf(info.address, t)); if (!all.length || all.length > 100) fail('bad-input', 'Between 1 and 100 transactions'); return all; };
  async function open(info: Protected, hash: Hex, by: Approval['by']) {
    const d = await reads.getDecision(info, hash);
    if (d.refusedByPaper || (d.refusedByApprover && by !== 'paper')) fail('refused', d.refusedByPaper ? 'The paper key has refused this transaction, for good' : 'An approver has refused this transaction. Only the paper key can still approve it');
  }

  return {
    /**
     * Signs an approval for one exact transaction, or for several at once. It reads the transaction first and refuses to sign what is not
     * fully understood. Whether the payee and the amount are right is for you to decide before you call this: see `explain`.
     */
    async signApproval(safe: Address | SafeInfo, what: SafeTransactionInput | SafeTransactionInput[], key: Key, options: ApproveOptions = {}): Promise<Approval> {
      const info = await reads.protectedSafe(safe), hashes = hashesOf(info, what), [action, subject] = ofMany(hashes);
      await inOrder(listOf(what).map(async (t) => {
        const e = await explaining.explain(info, t);
        if (e.nonce < info.nonce) fail('not-its-turn', `Number ${e.nonce} has been used already, so this transaction can never run`);
        if (!e.understood && !options.evenIfNotUnderstood) fail('not-understood', `Not signed. ${e.problem!.text}`);
        await open(info, e.hash, key.kind);
      }));
      const { joins } = options;
      if (joins) { if (options.validFor !== undefined || options.validUntil !== undefined) fail('bad-input', '`joins` already says when the approval ends'); await proofOf(info, action, subject, [joins], 1); }
      return sign(info, action, subject, until(info, joins ? { validUntil: joins.validUntil } : options, 7), key);
    },
    /** Signs "no" to one transaction, for good. One approver is enough. The paper key can still approve what an approver refused. */
    async signRefusal(safe: Address | SafeInfo, what: Hex | SafeTransactionInput, key: Key, options: SignOptions = {}): Promise<Approval> { const info = await reads.protectedSafe(safe); return sign(info, 'refuse', hashOf(info.address, what), until(info, options, 7), key); },
    /** Signs an objection: it stops an announced exit and freezes budgets and payrolls until the next approved transaction. One key is enough. */
    async signObjection(safe: Address | SafeInfo, key: Key, options: SignOptions = {}): Promise<Approval> {
      const info = await reads.protectedSafe(safe);
      if (!info.canObject) fail('objections-ended', 'Objections no longer count: 30 days have passed since the first one');
      return sign(info, 'veto', vetoSubject(info.state), until(info, options, 1), key);
    },

    /** Approve and pay in one call. It needs the whole owner threshold, and it must be this transaction's turn. Nothing is stored on the chain. */
    async buildExecute(safe: Address | SafeInfo, transaction: SafeTransactionInput, { approvals, signatures }: { approvals: Approval | Approval[]; signatures: OwnerSignatures }): Promise<Call> {
      const info = await reads.protectedSafe(safe), tx = readTransaction(transaction), hash = hashOf(info.address, tx), list = listOf(approvals);
      if (tx.nonce !== info.nonce) fail('not-its-turn', `The Safe is at number ${info.nonce} and this is ${tx.nonce}. buildApprove records an approval for later.`);
      const [proof, , run] = await inOrder<[Hex, void, Call]>([proofOf(info, 'transaction', hash, list, info.approvalsNeeded), open(info, hash, list.some((x) => x.by === 'paper') ? 'paper' : 'approver'), owned(info, tx, hash, signatures)]);
      return call('execute', [info.address, hash, proof, run.data]);
    },
    /** Record approvals ahead of time. The owners can then run the transactions from any wallet or from Safe's own app. */
    async buildApprove(safe: Address | SafeInfo, what: SafeTransactionInput | SafeTransactionInput[], approvals: Approval | Approval[]): Promise<Call> {
      const info = await reads.protectedSafe(safe), hashes = hashesOf(info, what), [action, subject] = ofMany(hashes), list = listOf(approvals);
      const proof = await proofOf(info, action, subject, list, info.approvalsNeeded);
      await inOrder(hashes.map((h) => open(info, h, list.some((x) => x.by === 'paper') ? 'paper' : 'approver')));
      return call('approve', [info.address, hashes, proof]);
    },
    async buildRefuse(safe: Address | SafeInfo, what: Hex | SafeTransactionInput, refusal: Approval): Promise<Call> { const info = await reads.protectedSafe(safe), hash = hashOf(info.address, what); return call('refuse', [info.address, hash, await proofOf(info, 'refuse', hash, [refusal], 1)]); },
    async buildVeto(safe: Address | SafeInfo, objection: Approval): Promise<Call> { const info = await reads.protectedSafe(safe); return call('veto', [info.address, await proofOf(info, 'veto', vetoSubject(info.state), [objection], 1)]); },
    /** The Safe's own call, without an approval in it: for a payment inside a budget, one that was approved earlier, or setting protection up. */
    async buildRun(safe: Address | SafeInfo, transaction: SafeTransactionInput, signatures: OwnerSignatures): Promise<Call> { const info = await reads.fresh(safe), tx = readTransaction(transaction); return owned(info, tx, hashOf(info.address, tx), signatures); },
  };
  async function owned(info: SafeInfo, tx: ReturnType<typeof readTransaction>, hash: Hex, signatures: OwnerSignatures): Promise<Call> {
    const signed = await reads.settleOwners(info, hash, signatures);
    if (signed.length < info.ownerThreshold) fail('not-enough-owners', `${info.ownerThreshold} owners must sign this exact transaction, and ${signed.length} valid signature${signed.length === 1 ? ' is' : 's are'} there`);
    return explaining.runCall(info, tx, signed);
  }
}
