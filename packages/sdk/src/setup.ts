import { encodeFunctionData, erc20Abi, toHex, zeroAddress, type Address, type Hex } from 'viem';
import { isHash, toAddress, type Call, type Chain } from './chain.js';
import {
  DEFAULT_HANDLER, MASTER_COPY, MAX_OWNERS, PERIODS, TOKENS, batch, encode, enrollCall, enrollDigest, installCalls, isProxy, isSingleton, makePolicy, mlDsaVerify, openCall, ownerSignatures, ownersProblem, pending, firstFree, plainTx, removeCalls,
  safeAddress, safeTxHash, setupTx, type OwnerSignature, type PendingItem, type SafeTransaction, type Step,
} from './core.js';
import { fail } from './errors.js';
import { toAmount } from './explain.js';
import type { Key } from './keys.js';
import { toKeySet, toPolicy, type Contracts, type KeySet, type Period, type Reads, type SafeInfo } from './safe.js';

export interface PaymentInput { to: Address; /** "12.5", or a bigint in the smallest units. */ amount: string | bigint; /** 'OKB', a listed name such as 'USDT0', or an address. */ token: string }
export interface Numbered { /** The Safe's number for this transaction. The next one if you say nothing. See `waiting` for numbers that are taken. */ nonce?: bigint }
/** A key's signature that it belongs to a key set. Holds no secret. */
export interface Membership { keySet: Address; publicKey: Hex; signature: Hex }
/** A Safe that does not exist yet. Its address is known beforehand and depends on the first owner and the salt. */
export interface NewSafe { address: Address; owners: Address[]; ownerThreshold: number; salt: Hex }
export interface Waiting { transaction: SafeTransaction; hash: Hex; signatures: OwnerSignature[] }

const VERSIONS = ['1.3.0', '1.4.1', '1.5.0'], DAY = 86400, MOST = 2n ** 96n;
const OWNERS = { count: `A new Safe has between 1 and ${MAX_OWNERS} owners`, twice: 'An owner is listed twice', address: 'One of these addresses cannot be an owner', threshold: 'The owner threshold must be between 1 and the number of owners' } as const;

export function makeSetup(chain: Chain, at: Contracts, reads: Reads) {
  const core = at.countersign, periodOf = (p: Period) => { const i = PERIODS.indexOf(p); return i < 0 ? fail('bad-input', 'The period is "day", "week" or "month"') : i; };
  function lastDay(info: SafeInfo, until: string): number {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(until) ? Date.parse(`${until}T00:00:00Z`) / (DAY * 1000) : NaN;
    if (!Number.isInteger(day) || new Date(day * DAY * 1000).toISOString().slice(0, 10) !== until) fail('bad-input', '`until` is the last day, written as YYYY-MM-DD');
    if (day < Math.floor(info.time / DAY) || day >= 2 ** 24) fail('bad-input', '`until` is in the past');
    return day;
  }
  /** One plain Safe transaction out of several steps. */
  const numbered = (info: SafeInfo, steps: Step[], nonce = info.nonce): SafeTransaction => (nonce < info.nonce ? fail('bad-input', `Number ${nonce} has been used already`) : plainTx({ ...batch(steps), nonce }));
  async function steps(info: SafeInfo, payments: PaymentInput[]): Promise<Step[]> {
    if (!Array.isArray(payments) || !payments.length || payments.length > 200) fail('bad-input', 'Between 1 and 200 payments');
    return Promise.all(payments.map(async (p, i) => {
      const token = await reads.getToken(p.token), to = toAddress(`Payee ${i + 1}`, p.to), amount = toAmount(p.amount, token, `Amount ${i + 1}`);
      if (to === zeroAddress || to === info.address || to === token.address || to === core || TOKENS[to]) fail('bad-input', `Payee ${i + 1} is ${to}, where money would be lost or go nowhere`);
      return token.address ? { to: token.address, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, amount] }) } : { to, value: amount };
    }));
  }
  const published = async (k: KeySet) => !!(await reads.loadPolicy(toPolicy(core, k).address));
  async function mine(info: SafeInfo, k: KeySet) {
    if (toPolicy(core, k).safe !== info.address) fail('bad-input', 'These approval keys were made for another Safe');
    if (!await published(k)) fail('keys-not-published', 'These approval keys are not on X Layer yet. Send the call from buildEnroll first.');
  }

  function setupOf(plan: NewSafe, keySet: KeySet): SafeTransaction {
    if (toPolicy(core, keySet).safe !== plan.address || safeAddress(plan.owners[0]!, plan.salt) !== plan.address) fail('bad-input', 'These approval keys were made for another Safe');
    return setupTx({ core, handler: at.handler, safe: plan.address, policy: keySet.address, owners: plan.owners, threshold: plan.ownerThreshold });
  }

  return {
    /** Any payments out of the Safe as one transaction. All of them happen, or none does. */
    async buildPayment(safe: Address | SafeInfo, payments: PaymentInput | PaymentInput[], { nonce }: Numbered = {}): Promise<SafeTransaction> { const info = await reads.fresh(safe); return numbered(info, await steps(info, Array.isArray(payments) ? payments : [payments]), nonce); },
    /** An empty transaction that uses up a number, so that whatever was signed for it can never run. */
    async buildCancel(safe: Address | SafeInfo, { nonce }: Numbered = {}): Promise<SafeTransaction> { const info = await reads.fresh(safe); return numbered(info, [{ to: info.address }], nonce); },

    // ------------------------------------------------------------------------------------------------------- budgets and payrolls
    /** From then on the owners alone may pay this payee up to `limit` in each period. The transaction itself needs an approval, like a payment. */
    async buildBudget(safe: Address | SafeInfo, b: { token: string; to: Address; limit: string | bigint; period: Period; until: string } & Numbered): Promise<SafeTransaction> {
      const info = await reads.protectedSafe(safe), token = await reads.getToken(b.token), to = toAddress('The payee', b.to), limit = toAmount(b.limit, token, 'The limit');
      if (to === zeroAddress || to === info.address || limit >= MOST) fail('bad-input', 'The contract does not take this payee or limit');
      return numbered(info, [{ to: core, data: encode('setPayee', [token.address ?? zeroAddress, to, limit, periodOf(b.period), lastDay(info, b.until)]) }], b.nonce);
    },
    async buildEndBudget(safe: Address | SafeInfo, b: { token: string; to: Address } & Numbered): Promise<SafeTransaction> {
      const info = await reads.protectedSafe(safe), token = await reads.getToken(b.token), rule = await reads.getBudget(info, b);
      if (!rule) return fail('no-rule', 'There is no such budget');
      return numbered(info, [{ to: core, data: encode('setPayee', [token.address ?? zeroAddress, rule.to, 0n, periodOf(rule.period), Date.parse(`${rule.until}T00:00:00Z`) / (DAY * 1000)]) }], b.nonce);
    },
    /**
     * From then on the owners alone may run this exact list `runs` times in each period. Each run is `buildPayment` with the same payments
     * in the same order. One that differs in a single digit needs an approval of its own.
     */
    async buildPayroll(safe: Address | SafeInfo, p: { payments: PaymentInput[]; period: Period; until: string; runs?: number } & Numbered): Promise<SafeTransaction> {
      const info = await reads.protectedSafe(safe), t = batch(await steps(info, p.payments)), runs = p.runs ?? 1;
      if (!Number.isSafeInteger(runs) || runs < 1) fail('bad-input', '`runs` is a whole number from 1');
      return numbered(info, [{ to: core, data: encode('setOrder', [t.to, t.value, t.data, t.operation, BigInt(runs), periodOf(p.period), lastDay(info, p.until)]) }], p.nonce);
    },
    async buildEndPayroll(safe: Address | SafeInfo, p: { payments: PaymentInput[] } & Numbered): Promise<SafeTransaction> {
      const info = await reads.protectedSafe(safe), t = batch(await steps(info, p.payments)), rule = await reads.ruleOfTarget(info, t);
      if (!rule) return fail('no-rule', 'There is no payroll with exactly this list');
      return numbered(info, [{ to: core, data: encode('setOrder', [t.to, t.value, t.data, t.operation, 0n, periodOf(rule.period), Date.parse(`${rule.until}T00:00:00Z`) / (DAY * 1000)]) }], p.nonce);
    },
    /** What is left of the payroll for exactly this list, or null when there is none. */
    async getPayroll(safe: Address | SafeInfo, payments: PaymentInput[]) { const info = await reads.fresh(safe); return reads.ruleOfTarget(info, batch(await steps(info, payments))); },

    // ----------------------------------------------------------------------------------------------------------------- approval keys
    /** Works out the key set of a Safe. Nothing is sent, and only public keys are needed. */
    createKeySet(k: { safe: Address; approvers: (Hex | { publicKey: Hex; okxAccount?: Address | null })[]; paperKey: Hex; approvalsNeeded: number }): KeySet {
      const phones = k.approvers.map((x) => (typeof x === 'string' ? { publicKey: x } : { publicKey: x.publicKey, ...(x.okxAccount && { account: toAddress('The OKX account', x.okxAccount) }) }));
      try { return toKeySet(makePolicy(core, { safe: toAddress('The Safe', k.safe), threshold: k.approvalsNeeded, phones, paper: k.paperKey })); } catch (e) { return fail('bad-input', 'A key set has 1 to 8 different ML-DSA-65 public keys, one SLH-DSA-SHA2-128s paper key, and needs between 1 and all of the approvers', e); }
    },
    /** Every key signs once that it belongs to the set. Compare the seven check words first when the other keys are on other devices. */
    signKeySet(keySet: KeySet, key: Key): Membership {
      const p = toPolicy(core, keySet);
      if (key.kind === 'paper' ? key.publicKey !== p.paper.toLowerCase() : !p.phones.some((x) => x.publicKey === key.publicKey)) fail('wrong-key', 'This key is not in the key set');
      return { keySet: p.address, publicKey: key.publicKey, signature: key.sign(enrollDigest(core, p)) };
    },
    /** Publishes a key set on X Layer. It gives the keys no power yet: that needs the Safe's own transaction. */
    async buildEnroll(keySet: KeySet, signatures: Membership[]): Promise<Call> { return { to: core, data: await enrollData(keySet, signatures), value: 0n }; },

    // ------------------------------------------------------------------------------------------------------------------- protection
    /** The Safe transaction that turns protection on. Its owners sign it and `buildRun` carries it. It replaces the Safe's fallback handler. */
    async buildProtect(safe: Address | SafeInfo, keySet: KeySet, { nonce }: Numbered = {}): Promise<SafeTransaction> {
      const info = await reads.fresh(safe);
      if (info.protected) fail('already-protected', 'This Safe is protected already. buildChangeKeys changes its keys.');
      if (!VERSIONS.includes(info.version)) fail('not-supported', `Countersign works with Safe ${VERSIONS.join(', ')}. This is ${info.version}.`);
      const [code, master] = await Promise.all([chain.code(info.address), chain.rpc('eth_call', [{ to: info.address, data: MASTER_COPY }, 'latest'])]);
      if (!isProxy(code) || !isSingleton(master)) fail('not-supported', "This Safe does not run Safe's own unchanged code, so Countersign cannot protect it");
      if (info.guard && info.guard !== core) fail('other-guard', `This Safe has another guard, ${info.guard}. Remove it first if you no longer want it.`);
      if (info.modules.length && info.version !== '1.5.0') fail('modules', `This Safe has modules that could move its money past any guard: ${info.modules.join(', ')}. Remove them first.`);
      await mine(info, keySet);
      return numbered(info, installCalls(core, at.handler, info.address, keySet.address, info.version), nonce);
    },
    /** New approval keys. It needs an approval by the present keys. Budgets, payrolls and approvals given so far end with it. */
    async buildChangeKeys(safe: Address | SafeInfo, keySet: KeySet, { nonce }: Numbered = {}): Promise<SafeTransaction> { const info = await reads.protectedSafe(safe); await mine(info, keySet); return numbered(info, [{ to: core, data: encode('configure', [keySet.address]) }], nonce); },
    /** Turns protection off. It needs an approval by the present keys. */
    async buildUnprotect(safe: Address | SafeInfo, { nonce, handler = DEFAULT_HANDLER }: Numbered & { /** The fallback handler the Safe gets back. Safe's own one if you say nothing. */ handler?: Address } = {}): Promise<SafeTransaction> { const info = await reads.protectedSafe(safe); return numbered(info, removeCalls(info.address, info.version, toAddress('The handler', handler)), nonce); },

    // ----------------------------------------------------------------------------------------------------------- a new protected Safe
    /** Plans a new Safe 1.5.0. Keep the result until it is created: the keys are made for exactly this address. */
    planSafe({ owners, ownerThreshold, salt = toHex(crypto.getRandomValues(new Uint8Array(32))) }: { owners: Address[]; ownerThreshold: number; salt?: Hex }): NewSafe {
      const list = owners.map((o, i) => toAddress(`Owner ${i + 1}`, o));
      if (!isHash(salt)) fail('bad-input', 'The salt must be 32 bytes of 0x-hex');
      const wrong = ownersProblem(list, ownerThreshold, list[0] && safeAddress(list[0], salt));
      if (wrong) fail('bad-input', OWNERS[wrong]);
      return { address: safeAddress(list[0]!, salt), owners: list, ownerThreshold, salt };
    },
    /** The one transaction that the first owner signs. It adds the other owners and turns protection on. */
    buildNewSafeSetup: setupOf,
    /** One call that creates the Safe, publishes its keys and turns protection on. All of it happens, or nothing does. */
    async buildCreateSafe(plan: NewSafe, keySet: KeySet, { memberships, signature }: { memberships: Membership[]; /** The first owner's, over buildNewSafeSetup. */ signature: Hex }): Promise<Call> {
      const tx = setupOf(plan, keySet), [first] = plan.owners as [Address], [ok] = await ownerSignatures(safeTxHash(plan.address, tx), [{ signature }], [first]);
      if (!ok) return fail('not-enough-owners', `The first owner, ${first}, must sign the setup transaction`);
      const made = (await chain.code(plan.address)) !== '0x';
      if (made && (await reads.getSafe(plan.address)).nonce !== 0n) fail('exists', 'This Safe exists already and has been set up');
      const enroll = (await published(keySet)) ? '0x' : await enrollData(keySet, memberships);
      return { ...openCall({ core, first, salt: plan.salt, safe: plan.address, enroll, tx, signature: ok.signature, made }), value: 0n };
    },

    // -------------------------------------------------------------------------------------------------------------- Safe's own service
    /**
     * Transactions that wait for signatures or an approval, as Safe's own service lists them. That service is not trusted: every hash and
     * owner signature is worked out again here, and a record that lies is left out and counted. It can still hide or delay one.
     */
    async waiting(safe: Address | SafeInfo): Promise<{ transactions: Waiting[]; rejected: number; more: boolean; /** The first number that nothing waits on. */ freeNonce: bigint }> {
      const info = await reads.fresh(safe);
      let p: { items: PendingItem[]; rejected: number; more: boolean };
      try { p = await pending(info.address, info.nonce, info.owners); } catch (e) { return fail('no-answer', `Safe's service did not answer: ${(e as Error).message}`, e); }
      return { transactions: p.items.map((i) => ({ transaction: i.tx, hash: i.hash, signatures: [...i.signatures, ...i.claims.map(({ owner, signature }) => ({ owner, signature }))] })), rejected: p.rejected, more: p.more, freeNonce: firstFree(info.nonce, p.items) };
    },
  };
  async function enrollData(keySet: KeySet, list: Membership[]): Promise<Hex> {
    const p = toPolicy(core, keySet), digest = enrollDigest(core, p), by = new Map(list.map((x) => [x.publicKey.toLowerCase(), x.signature])), paper = by.get(p.paper.toLowerCase());
    if (!paper || p.phones.some((x) => !by.has(x.publicKey))) return fail('not-enough-approvals', 'Every key in the set must sign it once, the paper key too');
    for (const x of p.phones) if (x.account === zeroAddress && !mlDsaVerify(x.publicKey, digest, by.get(x.publicKey)!)) fail('bad-approval', 'The signature of an approver does not fit this key set');
    if (!await chain.paperSigned(p.paper, digest, paper)) fail('bad-approval', 'The signature of the paper key does not fit this key set');
    return enrollCall(p, paper, Object.fromEntries(p.phones.map((x) => [x.publicKey, by.get(x.publicKey)!])));
  }
}
