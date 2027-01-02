import { getAddress, zeroAddress, type Address, type Hex } from 'viem';
import { type Ask, type Chain, isHash, multicallAbi, safeAbi, toAddress, tokenAbi } from './chain.js';
import {
  EOA_POLICY, MULTICALL, PERIODS, TOKENS, WORDS, abi, eoaPolicyAbi, contractClaims, expired, fingerprint, makePolicy, ownerSignatures, readDecision, readExit, readPolicy, ruleId, settle, unlistedToken,
  type OwnerSignature, type Policy, type RawState, type SafeTransaction, type Target, type TokenInfo,
} from './core.js';
import { fail } from './errors.js';

export interface Contracts { countersign: Address; handler: Address }
export type Period = 'day' | 'week' | 'month';
/** A token this package can name. `unlisted`: it is not on Countersign's list, and anybody can make a token with any name. OKB has no address. */
export interface Token { symbol: string; decimals: number; address: Address | null; unlisted: boolean }

export interface Approver {
  publicKey: Hex;
  /** Set when the key belongs to an OKX post-quantum account, whose wallet signs in its own form. */
  okxAccount: Address | null;
}
/** The approval keys of one Safe. The address commits to every key and to `approvalsNeeded`. */
export interface KeySet {
  address: Address;
  safe: Address;
  approvalsNeeded: number;
  /** In the order that the contract's signer numbers refer to. */
  approvers: Approver[];
  paperKey: Hex;
  /** Seven words that two people can compare, the same ones the app shows. */
  checkWords: string[];
}
export interface Exit {
  /** True: protection would end. False: new approval keys would take over. */
  removesProtection: boolean;
  newKeySet: Address | null;
  /** Unix seconds: from when until when the owners can use it, unless somebody objects or something is approved. */
  readyAt: number;
  endsAt: number;
  usableNow: boolean;
}
export interface SafeInfo {
  address: Address;
  version: string;
  owners: Address[];
  ownerThreshold: number;
  /** The number of the next transaction. */
  nonce: bigint;
  modules: Address[];
  guard: Address | null;
  handler: Address | null;
  protected: boolean;
  /** 0: not protected. 1: protected, but a module planted before setup cannot be ruled out (Safe 1.3.0 and 1.4.1). 2: modules are covered too (1.5.0). */
  level: 0 | 1 | 2;
  /** Null when no approval keys are set. */
  keySet: KeySet | null;
  /** How many approvers must approve a payment together. The paper key always approves alone. 0 when not protected. */
  approvalsNeeded: number;
  /** An announced exit that is waiting or usable now. */
  exit: Exit | null;
  /** True after an objection: budgets and payrolls do not work until the next approved transaction. */
  rulesFrozen: boolean;
  /** Unix seconds until when objections count, or null when nobody has objected. */
  objectionsUntil: number | null;
  canObject: boolean;
  /** Rises with every change of keys. Nothing approved earlier survives that. */
  generation: number;
  /** When this was read: block number and its time in Unix seconds. */
  block: number;
  time: number;
  /** The contract's own record. `vetoedAt` and `lastJoint` are what an objection is signed over. */
  state: RawState;
}
export interface Decision {
  approved: boolean;
  /** Unix seconds. Null when nothing is approved. */
  approvedUntil: number | null;
  approvedByPaper: boolean;
  refusedByApprover: boolean;
  refusedByPaper: boolean;
}
export interface Rule {
  id: Hex;
  period: Period;
  /** The last day on which it works, in UTC, as YYYY-MM-DD. */
  until: string;
  /** False when it has ended, or when an objection has frozen all rules. */
  active: boolean;
}
export interface Budget extends Rule { token: Token; to: Address; limit: bigint; used: bigint; left: bigint }
export interface Payroll extends Rule { runs: number; used: number; left: number }

/** As the contract counts it: token units for a budget, runs for a payroll. */
export interface RawRule { cap: bigint; used: bigint; lastDay: number; period: Period; left: bigint; active: boolean }

const DAY = 86400, GUARD_SLOT = 0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8n, HANDLER_SLOT = 0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5n;
export const OKB: Token = { symbol: 'OKB', decimals: 18, address: null, unlisted: false };
export const dayText = (day: number): string => new Date(day * DAY * 1000).toISOString().slice(0, 10);
export const toToken = (t: TokenInfo): Token => ({ symbol: t.symbol, decimals: t.decimals, address: t.address ?? null, unlisted: !!t.unlisted });
const orNull = (a: Address) => (a === zeroAddress ? null : a);

export const toKeySet = (p: Policy): KeySet => ({ address: p.address, safe: p.safe, approvalsNeeded: p.threshold, approvers: p.phones.map((x) => ({ publicKey: x.publicKey, okxAccount: orNull(x.account) })), paperKey: p.paper, checkWords: fingerprint(p.address, WORDS) });
/** Back to the exact bytes of the contract. A key set whose address does not fit its own content is refused. */
export function toPolicy(core: Address, k: KeySet): Policy {
  let p: Policy;
  try { p = makePolicy(core, { safe: k.safe, threshold: k.approvalsNeeded, phones: k.approvers.map((x) => ({ publicKey: x.publicKey, account: x.okxAccount ?? zeroAddress })), paper: k.paperKey }); } catch { return fail('bad-input', 'This is not a key set'); }
  if (p.address !== k.address) fail('bad-input', 'The address of this key set does not fit its content');
  return p;
}

export function makeReads(chain: Chain, at: Contracts) {
  const core = at.countersign, policies = new Map<Address, Policy>(), book = new Map<Address, TokenInfo>();

  async function loadPolicy(address: Address): Promise<Policy | null> {
    const known = policies.get(address) ?? readPolicy(core, address, await chain.code(address));
    if (known) policies.set(address, known); // it is code on the chain and named by its own content, so it never changes
    return known;
  }
  /** How a Safe stands now: its owners, its approval keys, what is announced. All of it is read at one block. */
  async function getSafe(address: Address): Promise<SafeInfo> {
    const safe = toAddress('The Safe', address), s = (fn: string, args?: unknown[]): Ask => [safeAbi, safe, fn, args], c = (fn: string): Ask => [abi, core, fn, [safe]];
    const [version, threshold, owners, nonce, modules, guard, handler, time, block, state, escape, level, vetoed] = await chain.readMany([
      s('VERSION'), s('getThreshold'), s('getOwners'), s('nonce'), s('getModulesPaginated', ['0x0000000000000000000000000000000000000001', 20n]), s('getStorageAt', [GUARD_SLOT, 1n]), s('getStorageAt', [HANDLER_SLOT, 1n]),
      [multicallAbi, MULTICALL, 'getCurrentBlockTimestamp'], [multicallAbi, MULTICALL, 'getBlockNumber'], c('state'), c('escapes'), c('level'), c('vetoedAt')]);
    if ([time, block, state, escape, level, vetoed].includes(null)) fail('no-answer', 'X Layer gave an incomplete answer about Countersign');
    if (version === null || threshold === null || nonce === null || !owners?.length) fail('not-a-safe', `There is no Safe at ${safe}`);
    const raw: RawState = { policy: state[0], generation: Number(state[1]), lastJoint: Number(state[2]), contestedSince: Number(state[3]), vetoedAt: Number(vetoed) }, now = Number(time);
    const policy = raw.policy === zeroAddress ? null : await loadPolicy(raw.policy), word = (w: Hex | null) => (w ? orNull(getAddress(`0x${w.slice(-40)}`)) : null);
    if (!policy && raw.policy !== zeroAddress) fail('no-answer', 'The approval keys of this Safe could not be read yet. Try again in a few seconds.');
    const on = Number(level) > 0, exit = readExit(raw, { newPolicy: escape[0], queuedAt: Number(escape[1]), readyAt: Number(escape[2]) }, now);
    return {
      address: safe, version, owners: [...owners], ownerThreshold: Number(threshold), nonce, modules: [...(modules?.[0] ?? [])], guard: word(guard), handler: word(handler),
      protected: on, level: Number(level) as 0 | 1 | 2, keySet: policy && toKeySet(policy), approvalsNeeded: on && policy ? policy.threshold : 0,
      exit: exit.live ? { removesProtection: exit.newPolicy === zeroAddress, newKeySet: orNull(exit.newPolicy), readyAt: exit.readyAt, endsAt: exit.endsAt, usableNow: exit.usable } : null,
      rulesFrozen: exit.rulesFrozen, objectionsUntil: exit.vetoEndsAt, canObject: on && exit.canVeto, generation: raw.generation, block: Number(block), time: now, state: raw,
    };
  }
  /** Most calls need to know how the Safe stands now, so they read it again even when they are handed an older answer. */
  const fresh = (safe: Address | SafeInfo) => getSafe(typeof safe === 'string' ? safe : safe.address);
  async function protectedSafe(safe: Address | SafeInfo): Promise<SafeInfo & { keySet: KeySet }> {
    const info = await fresh(safe);
    if (!info.protected || !info.keySet) fail('not-protected', `Safe ${info.address} is not protected by Countersign`);
    return info as SafeInfo & { keySet: KeySet };
  }
  /** What the present keys have recorded about a transaction. Once it has run, the contract forgets the approval. */
  async function getDecision(safe: Address | SafeInfo, hash: Hex): Promise<Decision> {
    if (!isHash(hash)) fail('bad-input', 'The transaction hash must be 32 bytes of 0x-hex');
    const a = toAddress('The Safe', typeof safe === 'string' ? safe : safe.address), [word, time] = await chain.readMany([[abi, core, 'decision', [a, hash]], [multicallAbi, MULTICALL, 'getCurrentBlockTimestamp']]);
    if (word === null || time === null) fail('no-answer', 'X Layer gave an incomplete answer');
    const d = readDecision(word, Number(time));
    return { approved: d.approved, approvedUntil: d.approved ? d.until : null, approvedByPaper: d.approved && d.paper, refusedByApprover: d.refusedByPhone, refusedByPaper: d.refusedByPaper };
  }

  // ---------------------------------------------------------------------------------------------------------------- tokens
  /** Asks X Layer about tokens that are not on the list. One that does not answer like a token stays unknown. */
  async function learn(addresses: Address[]): Promise<void> {
    const ask = [...new Set(addresses.map((x) => getAddress(x)))].filter((x) => x !== zeroAddress && !TOKENS[x] && !book.has(x)).slice(0, 40);
    if (!ask.length) return;
    const r = await chain.readAlone(ask.flatMap((x): Ask[] => [[tokenAbi, x, 'decimals'], [tokenAbi, x, 'symbol'], [tokenAbi, x, 'totalSupply'], [tokenAbi, x, 'supportsInterface', ['0x80ac58cd']]]));
    // An NFT collection can have a transfer that looks the same, where the number names a piece and not an amount.
    ask.forEach((x, i) => { const [decimals, symbol, supply, nft] = r.slice(4 * i, 4 * i + 4), t = nft === true ? null : unlistedToken(x, symbol, decimals, supply); if (t) book.set(x, t); });
  }
  const known = (a: Address): Token | null => { const t = a === zeroAddress ? null : TOKENS[getAddress(a)] ?? book.get(getAddress(a)); return a === zeroAddress ? OKB : t ? toToken(t) : null; };
  /** 'OKB', the name of a listed token such as 'USDT0', or any token's address. */
  async function getToken(token: string): Promise<Token> {
    if (token === 'OKB' || token === zeroAddress) return OKB;
    const named = Object.values(TOKENS).find((t) => t.symbol === token);
    if (named) return toToken(named);
    if (!/^0x/i.test(token)) fail('bad-input', `"${token}" is not a token on the list. Use its address. On the list: OKB, ${Object.values(TOKENS).map((t) => t.symbol).join(', ')}`);
    const a = toAddress('The token', token);
    await learn([a]);
    return known(a) ?? fail('bad-input', `${a} does not answer like a token`);
  }

  // ----------------------------------------------------------------------------------------------------------------- rules
  async function readRules(info: SafeInfo, ids: Hex[]): Promise<(RawRule | null)[]> {
    const r = await chain.readMany(ids.flatMap((id): Ask[] => [[abi, core, 'rules', [id]], [abi, core, 'remaining', [id]]]));
    return ids.map((_, i) => {
      const rule = r[2 * i], rest = r[2 * i + 1];
      if (rule === null || rest === null) return fail('no-answer', 'X Layer gave an incomplete answer');
      const [cap, used, , lastDay, period] = rule, live = cap > 0n && Number(lastDay) >= Math.floor(info.time / DAY);
      if (!cap) return null;
      return { cap, used: live && rest === cap ? 0n : used, lastDay: Number(lastDay), period: PERIODS[period]!, left: rest, active: info.protected && live && !info.rulesFrozen };
    });
  }
  const asRule = (id: Hex, r: RawRule): Rule => ({ id, period: r.period, until: dayText(r.lastDay), active: r.active });
  const asPayroll = (id: Hex, r: RawRule): Payroll => ({ ...asRule(id, r), runs: Number(r.cap), used: Number(r.used), left: Number(r.left) });
  /** The budget for one payee and token, or null when there is none. */
  async function getBudget(safe: Address | SafeInfo, what: { token: string; to: Address }): Promise<Budget | null> {
    const info = await fresh(safe), token = await getToken(what.token), to = toAddress('The payee', what.to), id = ruleId.payee(info.address, info.generation, token.address ?? zeroAddress, to), [r] = await readRules(info, [id]);
    return r ? { ...asRule(id, r), token, to, limit: r.cap, used: r.used, left: r.left } : null;
  }
  const ruleOfTarget = async (info: SafeInfo, t: Target): Promise<Payroll | null> => { const id = ruleId.order(info.address, info.generation, t), [r] = await readRules(info, [id]); return r ? asPayroll(id, r) : null; };

  // ------------------------------------------------------------------------------------------------------ owner signatures
  /**
   * Counts owner signatures the way the Safe will. Each one is recovered here over this exact hash. Owners who turned their ordinary key
   * off are left out, and approvals made on-chain are added. A signature that an owner's account has to confirm is asked about there.
   */
  async function settleOwners(info: SafeInfo, hash: Hex, signatures: (Hex | { signature: Hex })[]): Promise<OwnerSignature[]> {
    const list = signatures.map((x) => ({ signature: typeof x === 'string' ? x : x.signature })), own = await ownerSignatures(hash, list, info.owners), proven: { signature: Hex }[] = [];
    const r = await chain.readMany(info.owners.flatMap((o): Ask[] => [[safeAbi, info.address, 'approvedHashes', [o, hash]], [eoaPolicyAbi, EOA_POLICY, 'isEoaSignDisabled', [o]]]));
    if (info.version === '1.5.0') for (const c of contractClaims(list, info.owners)) { // one question each, so that no owner's contract can spoil the answer about another
      if (expired(c, info.time)) continue;
      const [yes] = await chain.readAlone([[SIGNED, c.owner, 'isValidSignature', [hash, c.data]]]).catch(() => [null]);
      if (yes === MAGIC) proven.push(c);
    }
    return settle(own, info.owners, info.owners.filter((_, i) => r[2 * i]), info.owners.filter((_, i) => r[2 * i + 1] === true), proven);
  }
  /** What the Safe holds of these tokens. Null for one that did not answer. */
  const balances = (safe: Address, tokens: (Address | null)[]): Promise<(bigint | null)[]> => Promise.all(tokens.map(async (t) => (t ? (await chain[TOKENS[t] ? 'readMany' : 'readAlone']([[tokenAbi, t, 'balanceOf', [safe]]]))[0] : (await chain.readMany([[multicallAbi, MULTICALL, 'getEthBalance', [safe]]]))[0])));
  return { loadPolicy, getSafe, fresh, protectedSafe, getDecision, learn, known, book, getToken, getBudget, readRules, asPayroll, asRule, ruleOfTarget, settleOwners, balances };
}
export type Reads = ReturnType<typeof makeReads>;
const MAGIC = `0x1626ba7e${'0'.repeat(56)}`, SIGNED = [{ type: 'function', name: 'isValidSignature', stateMutability: 'view', inputs: [{ name: 'hash', type: 'bytes32' }, { name: 'signature', type: 'bytes' }], outputs: [{ name: '', type: 'bytes32' }] }] as const;
export type { SafeTransaction };
