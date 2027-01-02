import { decodeEventLog, encodeAbiParameters, toHex, zeroAddress, type Address, type Hex } from 'viem';
import { toAddress, type Chain } from './chain.js';
import { PERIODS, abi, deployment } from './core.js';
import { fail } from './errors.js';
import { dayText, type Budget, type Contracts, type Payroll, type Period, type Reads, type SafeInfo } from './safe.js';

export interface EventBase {
  safe: Address; block: number; transaction: Hex; logIndex: number;
  /** One line in English. */
  text: string;
  /** True when somebody should look now: protection or its keys changed, or an exit was announced, used or objected to. */
  urgent: boolean;
}
interface By { by: 'paper' | 'approvers' | 'earlier-approval'; /** Places in the key set's list of approvers, from 0. */ approvers: number[] }
export type CountersignEvent = EventBase & (
  | { event: 'Enrolled'; keySet: Address }
  | { event: 'Protected'; keySet: Address }
  | ({ event: 'Countersigned'; hash: Hex } & By)
  | ({ event: 'Decided'; hash: Hex; verdict: 'approved' | 'refused'; validUntil: number | null } & By)
  | { event: 'EscapeQueued'; removesProtection: boolean; newKeySet: Address | null; readyAt: number }
  | ({ event: 'Vetoed'; objectionsUntil: number } & By)
  | { event: 'EscapeUsed'; removesProtection: boolean; newKeySet: Address | null }
  | { event: 'Left' }
  | { event: 'PayeeSet'; token: Address | null; to: Address; limit: bigint; period: Period; until: string }
  | { event: 'OrderSet'; ruleId: Hex; runs: bigint; period: Period; until: string }
  | { event: 'RuleUsed'; ruleId: Hex; amount: bigint }
);
export interface EventRange {
  /** The first block to read. */
  fromBlock: number;
  /** The last one. The newest if you say nothing. */
  toBlock?: number;
  /** Called with the last block that is done, after each part. */
  onProgress?: (block: number) => void;
}
export interface WatchOptions {
  /** Called once for each event, in order. If it throws, the same event comes again at the next round. */
  onEvent: (event: CountersignEvent) => void | Promise<void>;
  /** A node that did not answer, or an error from `onEvent`. Watching goes on in any case. */
  onError?: (error: unknown) => void;
  /** Called with a block up to which everything was handled. Keep it, and give it back plus one as `fromBlock` after a restart. */
  onBlock?: (block: number) => void;
  /** Where to start. The newest block if you say nothing. */
  fromBlock?: number;
  /** Milliseconds between two rounds. 4000 if you say nothing. X Layer makes a block each second. */
  every?: number;
}

/** X Layer's public nodes answer for 100 blocks at a time. */
const STEP = 100, AT_ONCE = 4;
/** A node that is a little behind leaves out events without saying so. So the newest blocks wait a moment, and the last ones are read again. */
const LAG = 3, AGAIN = 20;
const NO_PHONE = 1n << 49n, NO_PAPER = 1n << 50n, EARLIER = 2n ** 256n - 1n;
const time = (s: number) => `${new Date(s * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const signersOf = (n: bigint): By => (n === 0n ? { by: 'paper', approvers: [] } : n === EARLIER ? { by: 'earlier-approval', approvers: [] } : { by: 'approvers', approvers: [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => (n >> BigInt(i)) & 1n) });
const who = (b: By) => (b.by === 'paper' ? 'the paper key' : b.by === 'earlier-approval' ? 'an approval recorded earlier' : `approver ${b.approvers.map((i) => i + 1).join(' and ')}`);

/** One raw log of the Countersign contract as an event, or null when it is something else. */
export function readEvent(log: { topics: readonly Hex[]; data: Hex; blockNumber: Hex | bigint | number | null; transactionHash: Hex | null; logIndex: Hex | bigint | number | null }): CountersignEvent | null {
  let name: string, a: any;
  try { const d: any = decodeEventLog({ abi, topics: log.topics as any, data: log.data }); name = d.eventName; a = d.args; } catch { return null; }
  const base = { safe: a.safe as Address, block: Number(log.blockNumber ?? 0), transaction: log.transactionHash as Hex, logIndex: Number(log.logIndex ?? 0) }, orNull = (x: Address) => (x === zeroAddress ? null : x), exit = { removesProtection: a.newPolicy === zeroAddress, newKeySet: a.newPolicy ? orNull(a.newPolicy) : null };
  const make = (text: string, urgent: boolean, more: object) => ({ event: name, text, urgent, ...base, ...more }) as CountersignEvent, rule = () => ({ period: PERIODS[a.period] as Period, until: dayText(Number(a.lastDay)) });
  switch (name) {
    case 'Enrolled': return make(`Somebody published the approval keys ${a.policy} for this Safe. Anyone can do that, and they have no power yet.`, false, { keySet: a.policy });
    case 'Protected': return make(`The Safe is now protected by the approval keys ${a.policy}`, true, { keySet: a.policy });
    case 'Countersigned': { const by = signersOf(a.signers); return make(`Transaction ${a.safeTxHash} ran, approved by ${who(by)}`, false, { hash: a.safeTxHash, ...by }); }
    case 'Decided': {
      const by = signersOf(BigInt(a.signers)), no = !!(a.decision & (by.by === 'paper' ? NO_PAPER : NO_PHONE)), until = Number(a.decision & 0xffffffffffffn);
      return make(`${who(by)[0]!.toUpperCase()}${who(by).slice(1)} ${no ? 'refused' : 'approved'} transaction ${a.safeTxHash}${no ? '' : `, until ${time(until)}`}`, false, { hash: a.safeTxHash, verdict: no ? 'refused' : 'approved', validUntil: no ? null : until, ...by });
    }
    case 'EscapeQueued': return make(`The owners announced ${exit.newKeySet ? `new approval keys, ${exit.newKeySet}` : 'the end of protection'}. It can be used from ${time(Number(a.readyAt))}. If this was not your team, object now.`, true, { ...exit, readyAt: Number(a.readyAt) });
    case 'Vetoed': { const by = signersOf(BigInt(a.signers)); return make(`${who(by)[0]!.toUpperCase()}${who(by).slice(1)} objected. Budgets and payrolls are frozen until the next approved transaction. Objections count until ${time(Number(a.vetoPowerEndsAt))}.`, true, { objectionsUntil: Number(a.vetoPowerEndsAt), ...by }); }
    case 'EscapeUsed': return make(exit.newKeySet ? `The owners changed the approval keys to ${exit.newKeySet} after the public wait` : 'The owners ended protection after the public wait', true, exit);
    case 'Left': return make('Protection is off', true, {});
    case 'PayeeSet': return make(a.cap ? `A budget was set for ${a.to}: ${a.cap} of the smallest units of ${orNull(a.token) ?? 'OKB'} each ${PERIODS[a.period]}, until ${rule().until}` : `The budget for ${a.to} has ended`, false, { token: orNull(a.token), to: a.to, limit: a.cap, ...rule() });
    case 'OrderSet': return make(a.runs ? `A payroll was set: ${a.runs} time${a.runs === 1n ? '' : 's'} each ${PERIODS[a.period]}, until ${rule().until}` : 'A payroll has ended', false, { ruleId: a.ruleId, runs: a.runs, ...rule() });
    case 'RuleUsed': return make('The owners paid inside a budget or payroll', false, { ruleId: a.ruleId, amount: a.amount });
    default: return null;
  }
}

export function makeWatch(chain: Chain, at: Contracts, reads: Reads) {
  const head = async () => Number(BigInt(await chain.rpc('eth_blockNumber')));
  /** The contract's events for one Safe, in order. X Layer's public nodes take 100 blocks at a time, so a day is 864 questions. */
  async function getEvents(safe: Address | SafeInfo, { fromBlock, toBlock, onProgress }: EventRange): Promise<CountersignEvent[]> {
    const a = toAddress('The Safe', typeof safe === 'string' ? safe : safe.address), last = toBlock ?? await head();
    if (!Number.isSafeInteger(fromBlock) || fromBlock < 0 || !Number.isSafeInteger(last)) fail('bad-input', 'fromBlock and toBlock are whole numbers');
    const topics = [null, encodeAbiParameters([{ type: 'address' }], [a])], out: CountersignEvent[] = [];
    for (let b = Math.max(fromBlock, 0); b <= last; b += STEP * AT_ONCE) {
      const parts = Array.from({ length: AT_ONCE }, (_, i) => b + i * STEP).filter((x) => x <= last);
      for (const logs of await Promise.all(parts.map((x) => chain.rpc('eth_getLogs', [{ address: at.countersign, topics, fromBlock: toHex(x), toBlock: toHex(Math.min(x + STEP - 1, last)) }])))) {
        if (!Array.isArray(logs)) fail('no-answer', 'X Layer gave no list of events');
        for (const l of logs) { const e = readEvent(l); if (e && e.safe === a) out.push(e); }
      }
      onProgress?.(Math.min(b + STEP * AT_ONCE - 1, last));
    }
    return out.sort((x, y) => x.block - y.block || x.logIndex - y.logIndex);
  }
  /** Calls you back for every new event of one Safe. Returns a function that stops it. */
  function watch(safe: Address | SafeInfo, { onEvent, onError = () => {}, onBlock, fromBlock, every = 4000 }: WatchOptions): () => void {
    const a = toAddress('The Safe', typeof safe === 'string' ? safe : safe.address), done = new Map<string, number>();
    let stopped = false, timer: ReturnType<typeof setTimeout> | undefined, start = fromBlock, next = fromBlock;
    const round = async () => {
      try {
        const to = await head() - LAG;
        if (next === undefined) start = next = to + 1;
        const from = Math.max(start!, next - AGAIN);
        if (to >= from) {
          for (const e of await getEvents(a, { fromBlock: from, toBlock: to })) {
            const id = `${e.transaction}/${e.logIndex}`;
            if (stopped) return;
            if (done.has(id)) continue;
            await onEvent(e); done.set(id, e.block);
          }
          if (to >= next) { next = to + 1; onBlock?.(to); }
          for (const [id, block] of done) if (block < next - 2 * AGAIN) done.delete(id);
        }
      } catch (e) { if (!stopped) onError(e); }
      if (!stopped) timer = setTimeout(round, every);
    };
    void round();
    return () => { stopped = true; clearTimeout(timer); };
  }
  /**
   * Every budget and payroll that is set now. The contract keeps no list, so this reads the events since `fromBlock`, or since the contract
   * was deployed, which takes long. Use `getBudget` or `getPayroll` when you know whom you are asking about.
   */
  async function listRules(safe: Address | SafeInfo, { fromBlock = deployment.countersign.block, onProgress }: Partial<Omit<EventRange, 'toBlock'>> = {}): Promise<{ budgets: Budget[]; payrolls: Payroll[] }> {
    const info = await reads.fresh(safe), events = await getEvents(info, { fromBlock, ...(onProgress && { onProgress }) }), payees = new Map<string, { token: Address | null; to: Address }>(), orders = new Set<Hex>();
    // A change of keys ends them all, though the contract keeps the record of each.
    for (const e of events) { if (e.event === 'Protected' || e.event === 'Left') { payees.clear(); orders.clear(); } if (e.event === 'PayeeSet') payees.set(`${e.token}/${e.to}`, e); if (e.event === 'OrderSet') orders.add(e.ruleId); }
    const ids = [...orders], list = await reads.readRules(info, ids);
    const budgets = (await Promise.all([...payees.values()].map(({ token, to }) => reads.getBudget(info, { token: token ?? 'OKB', to }).catch((e) => { if (e.code === 'bad-input') return null; throw e; })))).filter((x): x is Budget => !!x);
    return { budgets, payrolls: ids.flatMap((id, i) => { const r = list[i]; return r ? [reads.asPayroll(id, r)] : []; }) };
  }
  return { getEvents, watch, listRules };
}
