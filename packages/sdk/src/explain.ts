import { formatUnits, maxUint256, parseUnits, zeroAddress, type Address, type Hex } from 'viem';
import { type Chain, isHash, toAddress } from './chain.js';
import { describe, encode, execCall, isStop, namer, packSignatures, parseTx, ruleId, safeTxHash, tokenCalls, type OwnerSignature, type RawAction, type SafeTransaction, type Target } from './core.js';
import { fail } from './errors.js';
import { OKB, dayText, type Contracts, type Decision, type Reads, type SafeInfo, type Token } from './safe.js';

export interface Payment { to: Address; amount: bigint; token: Token; /** For example "12.5 USDT0". Never rounded. */ text: string }
/** Anything in a transaction that is not a payment: owners, keys, budgets, permissions. `kind` is for programs, `text` for people. */
export interface Change { kind: string; text: string; [detail: string]: unknown }
export interface Explanation {
  safe: Address;
  hash: Hex;
  nonce: bigint;
  /** False when any part was not fully understood. Do not approve such a transaction: what is listed may be only half of it. */
  understood: boolean;
  problem: { code: 'refund' | 'delegatecall' | 'batch' | 'unknown' | 'gas'; text: string } | null;
  payments: Payment[];
  /** What is paid in all, for each token. */
  totals: { token: Token; amount: bigint; text: string }[];
  changes: Change[];
  /** All of it in English, one line for each step, in order. */
  lines: string[];
}
export type Missing =
  | { kind: 'number-used'; text: string }
  | { kind: 'earlier-transactions'; text: string; count: bigint }
  | { kind: 'owner-signatures'; text: string; have: number; need: number; waitingFor: Address[] }
  | { kind: 'approval'; text: string; approvers: number }
  | { kind: 'funds'; text: string; token: Token; have: bigint; need: bigint }
  | { kind: 'refused'; text: string; paperKeyCanStillApprove: boolean }
  | { kind: 'refused-by-chain'; text: string; reason: string };
export interface Readiness {
  explanation: Explanation;
  /** True when X Layer would run it now with these owner signatures. This was tried on the chain's present state. */
  ready: boolean;
  /** Why no new approval is needed, or 'new-approval' when one is. */
  allowedBy: 'not-protected' | 'earlier-approval' | 'budget' | 'payroll' | 'exit' | 'new-approval';
  missing: Missing[];
  signedBy: Address[];
  decision: Decision;
}
/** A Safe transaction as it comes from anywhere: numbers may be strings. Every field must be there, a missing one is never guessed. */
export type SafeTransactionInput = { [K in keyof SafeTransaction]: SafeTransaction[K] | (SafeTransaction[K] extends bigint | number ? string | number | bigint : string) };

const PROBLEMS = {
  refund: 'It pays whoever sends it, out of the Safe.', delegatecall: 'It lets foreign code run as the Safe.', batch: 'Its list of steps cannot be read.',
  unknown: 'At least one step is not understood.', gas: 'It sets safeTxGas, so the Safe could report a failed payment as done.',
} as const;
const per = { day: 'each day', week: 'each week', month: 'each month' } as Record<string, string>;
export const amountText = (amount: bigint, t: Token) => `${formatUnits(amount, t.decimals)} ${t.symbol}${t.unlisted ? ` (unlisted token ${t.address})` : ''}`;
/** A string such as "12.5" or a whole number of the smallest units as bigint. Never a JavaScript number, which would round. */
export function toAmount(v: unknown, t: Token, name = 'The amount'): bigint {
  let n: bigint;
  if (typeof v === 'bigint') n = v;
  else if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) && (v.split('.')[1] ?? '').length <= t.decimals) n = parseUnits(v, t.decimals);
  else return fail('bad-input', `${name} must be a bigint in the smallest units, or a string such as "12.5" with at most ${t.decimals} decimals`);
  return n > 0n && n <= maxUint256 ? n : fail('bad-input', `${name} must be more than zero`);
}
export function readTransaction(raw: unknown): SafeTransaction { try { return parseTx(raw); } catch (e) { return fail('bad-input', `This is not a complete Safe transaction: ${(e as Error).message}`, e); } }

export function makeExplain(chain: Chain, at: Contracts, reads: Reads) {
  const read = (safe: Address, tx: Target) => describe(tx, { safe, tokens: reads.book, extra: namer(at.countersign, at.handler, (t) => describe({ ...t, gasPrice: 0n } as Target, { safe, tokens: reads.book })) });
  /** Everything a transaction would do, from its bytes alone. Names that somebody else gave it are never used. */
  async function explain(safe: Address | SafeInfo, transaction: SafeTransactionInput): Promise<Explanation> {
    const a = toAddress('The Safe', typeof safe === 'string' ? safe : safe.address), tx = readTransaction(transaction);
    // Tokens in the payments, in the budgets it sets, and in the payroll lists it allows.
    await reads.learn([...tokenCalls(tx), ...read(a, tx).actions.flatMap((x): Address[] => (x.kind === 'budget' ? [x.token] : x.kind === 'order' ? tokenCalls(x.call) : []))]);
    const { actions, blocked } = read(a, tx), payments: Payment[] = [], changes: Change[] = [], lines: string[] = [];
    // A payroll whose own list is not understood, or a budget in something that is no token, is no better than an unknown call.
    const dark = (x: RawAction) => (x.kind === 'order' && !isStop(x) && (!x.inner || x.inner.blocked)) || (x.kind === 'budget' && !isStop(x) && !reads.known(x.token));
    for (const x of actions) {
      if (x.kind === 'send') { const p = pay(x); payments.push(p); lines.push(`Pay ${p.text} to ${p.to}`); } else { const c = change(x); changes.push(c); lines.push(c.text); }
    }
    const code = (blocked ?? (actions.some(dark) ? 'unknown' : null)) as keyof typeof PROBLEMS | null, sums = new Map<Address | null, { token: Token; amount: bigint }>();
    for (const p of payments) { const s = sums.get(p.token.address); if (s) s.amount += p.amount; else sums.set(p.token.address, { token: p.token, amount: p.amount }); }
    return { safe: a, hash: safeTxHash(a, tx), nonce: tx.nonce, understood: !code, problem: code && { code, text: PROBLEMS[code] }, payments, totals: [...sums.values()].map((s) => ({ ...s, text: amountText(s.amount, s.token) })), changes, lines };
  }
  const pay = (x: RawAction): Payment => { const token: Token = x.token.address ? { symbol: x.token.symbol, decimals: x.token.decimals, address: x.token.address, unlisted: !!x.token.unlisted } : OKB; return { to: x.to, amount: x.amount, token, text: amountText(x.amount, token) }; };
  function change(x: RawAction): Change {
    const { kind, ...rest } = x, as = (k: string, text: string, more: Record<string, unknown> = rest): Change => ({ kind: k, text, ...more });
    switch (kind) {
      case 'cancel': return as('cancel', 'Do nothing. This only uses up the number, so that no other transaction can have it.');
      case 'addOwner': return as(kind, `Add ${x.owner} as an owner, and ask for ${x.threshold} owner signatures from then on`);
      case 'removeOwner': return as(kind, `Remove ${x.owner} as an owner, and ask for ${x.threshold} owner signatures from then on`);
      case 'swapOwner': return as(kind, `Replace the owner ${x.owner} with ${x.newOwner}`);
      case 'threshold': return as(kind, `Ask for ${x.threshold} owner signatures from now on`);
      case 'removeGuard': return as(kind, 'Remove the guard, which ends the protection');
      case 'removeModuleGuard': return as(kind, 'Remove the guard for modules');
      case 'setGuard': return as(kind, `Set another guard: ${x.guard}`);
      case 'setHandler': return as(kind, `Set the fallback handler to ${x.handler}`);
      case 'enableModule': return as(kind, `Let the module ${x.module} move the Safe's money without owner signatures`);
      case 'disableModule': return as(kind, `Remove the module ${x.module}`);
      case 'install': return as(kind, { setFallbackHandler: 'Use the Countersign handler for signed messages', setGuard: 'Use Countersign as the guard', setModuleGuard: 'Use Countersign as the guard for modules' }[x.part as string] ?? 'Set up Countersign');
      case 'keys': return as(kind, `From now on the approval keys are the key set ${x.policy}`, { keySet: x.policy });
      case 'budget': {
        const token = reads.known(x.token), text = isStop(x) ? `End the budget for ${x.to}${token ? ` in ${token.symbol}` : ''}` : `Let the owners alone pay ${x.to} up to ${token ? amountText(x.cap, token) : `${x.cap} of ${x.token}`} ${per[x.period]}, until ${dayText(x.lastDay)}`;
        return as(isStop(x) ? 'endBudget' : 'budget', text, { to: x.to, limit: x.cap, token: token ?? x.token, period: x.period, until: dayText(x.lastDay) });
      }
      case 'order': {
        const payments: Payment[] = (x.inner?.actions ?? []).filter((y: RawAction) => y.kind === 'send').map(pay), other = (x.inner?.actions ?? []).filter((y: RawAction) => y.kind !== 'send').map(change) as Change[], all = [...payments.map((p) => `${p.text} to ${p.to}`), ...other.map((c) => c.text)].join('; ');
        return as(isStop(x) ? 'endPayroll' : 'payroll', isStop(x) ? `End the payroll: ${all}` : `Let the owners alone run this exact list up to ${x.runs} time${x.runs === 1n ? '' : 's'} ${per[x.period]}, until ${dayText(x.lastDay)}: ${x.inner && !x.inner.blocked ? all : 'a list that is not understood'}`, { runs: x.runs, period: x.period, until: dayText(x.lastDay), payments, other });
      }
      case 'pull': return as(kind, `Take ${amountText(x.amount, pay(x).token)} from ${x.from} and give it to ${x.to}`);
      case 'allow': return as(kind, `Let ${x.spender} spend ${x.unlimited ? `any amount of ${pay(x).token.symbol}` : amountText(x.amount, pay(x).token)} from the Safe${x.token.unlisted ? ` (token ${x.token.address})` : ''}`);
      default: return as('unknown', `NOT UNDERSTOOD: a call to ${x.to} with ${x.bytes ?? '?'} bytes of data${x.selector && x.selector !== '0x' ? ` (${x.selector})` : ''}${x.value ? ` and ${formatUnits(x.value, 18)} OKB` : ''}`);
    }
  }

  /** The Safe's own call, which the owner signatures alone can carry. */
  const runCall = (info: SafeInfo, tx: SafeTransaction, signed: OwnerSignature[]) => ({ to: info.address, data: execCall(tx, packSignatures(signed, info.ownerThreshold)), value: 0n });
  /** Does it fit a budget or payroll as things stand, by the contract's own rules? */
  async function fitsRule(info: SafeInfo, tx: SafeTransaction, e: Explanation): Promise<'budget' | 'payroll' | null> {
    if (!info.protected || info.rulesFrozen || tx.gasPrice !== 0n || tx.safeTxGas !== 0n) return null;
    const [p] = e.payments, plain = tx.operation === 0 && e.payments.length === 1 && (tx.data === '0x' || tx.data.startsWith('0xa9059cbb'));
    const [order, budget] = await reads.readRules(info, [ruleId.order(info.address, info.generation, tx), ...(plain ? [ruleId.payee(info.address, info.generation, p!.token.address ?? zeroAddress, p!.to)] : [])]);
    return budget?.active && p!.amount > 0n && budget.left >= p!.amount ? 'budget' : order?.active && order.left > 0n ? 'payroll' : null;
  }
  const isExit = (info: SafeInfo, tx: SafeTransaction) => !!info.exit?.usableNow && tx.operation === 0 && tx.value === 0n && tx.gasPrice === 0n && tx.safeTxGas === 0n
    && (info.exit.newKeySet ? tx.to === at.countersign && tx.data === encode('configure', [info.exit.newKeySet]).toLowerCase() : tx.to === info.address && tx.data === `0xe19a9dd9${'0'.repeat(64)}`);
  /** What has to happen before this transaction can run. `signatures`: the owner signatures you have, in any order. */
  async function check(safe: Address | SafeInfo, transaction: SafeTransactionInput, { signatures = [] }: { signatures?: (Hex | { signature: Hex })[] } = {}): Promise<Readiness> {
    const info = await reads.fresh(safe), tx = readTransaction(transaction), explanation = await explain(info, tx), { hash } = explanation, missing: Missing[] = [];
    const counts = explanation.totals.length > 0 && !explanation.changes.some((c) => c.kind === 'pull'); // money that comes in within the same transaction is not guessed at
    const [decision, signed, rule, holds] = await Promise.all([reads.getDecision(info, hash), reads.settleOwners(info, hash, signatures), fitsRule(info, tx, explanation), counts ? reads.balances(info.address, explanation.totals.map((t) => t.token.address)) : []]), signedBy = signed.map((x) => x.owner), enough = signed.length >= info.ownerThreshold, turn = tx.nonce === info.nonce;
    const allowedBy: Readiness['allowedBy'] = !info.keySet ? 'not-protected' : decision.approved ? 'earlier-approval' : rule ?? (isExit(info, tx) ? 'exit' : 'new-approval');
    if (tx.nonce < info.nonce) missing.push({ kind: 'number-used', text: `Number ${tx.nonce} has been used already, so this can never run` });
    if (tx.nonce > info.nonce) missing.push({ kind: 'earlier-transactions', count: tx.nonce - info.nonce, text: `${tx.nonce - info.nonce} earlier number${tx.nonce - info.nonce === 1n ? '' : 's'} must be used first: the Safe is at ${info.nonce}, this is ${tx.nonce}` });
    if (!enough) missing.push({ kind: 'owner-signatures', have: signed.length, need: info.ownerThreshold, waitingFor: info.owners.filter((o) => !signedBy.includes(o)), text: `${info.ownerThreshold - signed.length} more owner signature${info.ownerThreshold - signed.length === 1 ? '' : 's'}: ${signed.length} of ${info.ownerThreshold} are there` });
    if (allowedBy === 'new-approval') {
      const no = decision.refusedByPaper || decision.refusedByApprover;
      if (no) missing.push({ kind: 'refused', paperKeyCanStillApprove: !decision.refusedByPaper, text: decision.refusedByPaper ? 'The paper key has refused it, for good' : 'An approver has refused it. Only the paper key can still approve it' });
      else missing.push({ kind: 'approval', approvers: info.approvalsNeeded, text: `A post-quantum approval: ${info.approvalsNeeded} approver${info.approvalsNeeded === 1 ? '' : 's together'}, or the paper key` });
    }
    holds.forEach((have, i) => {
      const { token, amount } = explanation.totals[i]!;
      if (have !== null && have < amount) missing.push({ kind: 'funds', token, have, need: amount, text: `The Safe holds ${amountText(have, token)} and this pays ${amountText(amount, token)}` });
    });
    let ready = false;
    if (turn && enough) {
      const [r] = await chain.simulate([runCall(info, tx, signed)]);
      ready = r!.ok;
      if (!ready && !missing.length) missing.push({ kind: 'refused-by-chain', reason: r!.reason!, text: r!.meaning! });
    }
    return { explanation, ready, allowedBy, missing: ready ? [] : missing, signedBy, decision }; // the chain has the last word
  }
  return { explain, check, runCall };
}
export type Explain = ReturnType<typeof makeExplain>;
export const hashOf = (safe: Address, what: Hex | SafeTransactionInput): Hex => (typeof what === 'string' ? (isHash(what) ? (what.toLowerCase() as Hex) : fail('bad-input', 'The transaction hash must be 32 bytes of 0x-hex')) : safeTxHash(safe, readTransaction(what)));
