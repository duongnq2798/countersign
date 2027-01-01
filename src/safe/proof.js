// Real transactions of one Safe, each checked against X Layer before a word is said about it. A link can name any transaction, so
// whatever does not check out is null, and the page then leaves it out. Reads only.
import { decodeEventLog, decodeFunctionData, encodeEventTopics, getAddress, pad, parseAbi, toHex } from 'viem';
import * as C from '../../core/countersign.js';
import { MULTISENDS, describe } from '../../core/decode.js';
import { CORE } from '../../core/live.js';
import { checkRecord } from '../../core/safe-service.js';
import { safeTxHash } from '../../core/safe-tx.js';
import { GUARD_SLOT, ask, runsGenuine, together } from '../check.js';
import { REASON } from './verdict.js';

const RAN = '0x442e715f626346e8c54381002da614f62bee8d27386535b2521ec8540898556e'; // the Safe's own ExecutionSuccess(bytes32,uint256)
const timeOf = async (rpc, block) => Number(BigInt((await rpc('eth_getBlockByNumber', [block, false])).timestamp));
/** A contract that is no Safe can copy every answer of one. And a Safe can have run other code at that time, which could have said anything. */
const genuineAt = async (rpc, f, block) => f.tested && runsGenuine(await rpc('eth_getStorageAt', [f.address, '0x0', block]));
const same = (a, b) => !!a && !!b && getAddress(a) === getAddress(b);

/**
 * A transaction of this Safe that X Layer refused. It failed, our contract was the guard at that block, and the same call run again at
 * that block gives our contract's reason. A Safe counts its owners' signatures before it asks the guard, so they were valid. Who sent
 * it, a thief or an owner who forgot the approval, nobody can read from it.
 */
export async function checkTheft(rpc, f, hash, core = CORE) {
  const [t, r] = await Promise.all([rpc('eth_getTransactionByHash', [hash]), rpc('eth_getTransactionReceipt', [hash])]);
  if (!t || r?.status !== '0x0' || !same(t.to, f.address)) return null;
  const x = C.readExec(t.input, 0n);
  if (!x || !(await genuineAt(rpc, f, r.blockNumber)) || !same(`0x${(await rpc('eth_getStorageAt', [f.address, GUARD_SLOT, r.blockNumber])).slice(-40)}`, core)) return null;
  const again = (...over) => rpc('eth_call', [{ from: t.from, to: t.to, data: t.input, value: t.value || '0x0' }, r.blockNumber, ...over]).then(() => '', (e) => { if (e.reason === undefined) throw e; return e.reason; });
  // Safe 1.5.0 passes on the reason of whatever it called, so the same call without our guard must not give it too.
  if ((await again()) !== REASON || (await again({ [f.address]: { stateDiff: { [GUARD_SLOT]: pad('0x') } } })) === REASON) return null;
  return { hash, from: getAddress(t.from), block: Number(BigInt(r.blockNumber)), at: await timeOf(rpc, r.blockNumber), keys: x.signatures.length, took: x.tx.value };
}

const calls = parseAbi(['struct Op {address sender;uint256 nonce;bytes initCode;bytes callData;bytes32 accountGasLimits;uint256 preVerificationGas;bytes32 gasFees;bytes paymasterAndData;bytes signature;}', 'function handleOps(Op[] ops,address beneficiary)',
  'function aggregate3((address target,bool allowFailure,bytes callData)[] calls)', 'function aggregate3Value((address target,bool allowFailure,uint256 value,bytes callData)[] calls)', 'function execute(address safe,bytes32 safeTxHash,bytes proof,bytes call_)']);
/** The Safe transactions inside a call: sent directly, through Countersign, in a batch, or through the path without a fee. */
export function execsIn(data, deep = 0) {
  const own = C.readExec(data, 0n);
  if (own) return [own.tx];
  try {
    const { functionName, args } = decodeFunctionData({ abi: calls, data });
    return deep > 3 ? [] : functionName === 'execute' ? execsIn(args[3], deep + 1) : args[0].flatMap((c) => execsIn(c.callData, deep + 1));
  } catch { return []; }
}
const approvals = (r, f, core) => r.logs.filter((l) => same(l.address, core)).map((l) => { try { return decodeEventLog({ abi: C.abi, data: l.data, topics: l.topics }); } catch { return null; } }).filter((e) => e && e.args.safe === f.address);
/** How a countersignature was made, as the contract reported it. */
const kindOf = (signers) => (signers === 0n ? 'paper' : signers >> 255n ? 'earlier' : 'phone');

/** An approved payment: our contract reported the approval for this Safe, the Safe reported that it ran, and it sent something out. */
export async function checkPaid(rpc, f, hash, core = CORE) {
  const [t, r] = await Promise.all([rpc('eth_getTransactionByHash', [hash]), rpc('eth_getTransactionReceipt', [hash])]);
  if (!t || r?.status !== '0x1' || !(await genuineAt(rpc, f, r.blockNumber))) return null;
  const e = approvals(r, f, core).find((x) => x.eventName === 'Countersigned');
  if (!e || !r.logs.some((l) => same(l.address, f.address) && l.topics[0] === RAN && (l.topics[1] || l.data.slice(0, 66)) === e.args.safeTxHash)) return null;
  // One transaction can carry payments of several Safes, so the payment must be the very one that was approved here. Its number is not
  // in the call, so the newest 300 are tried.
  const ours = (tx) => { for (let i = f.nonce - 1n; i >= 0n && i >= f.nonce - 300n; i--) if (safeTxHash(f.address, { ...tx, nonce: i }) === e.args.safeTxHash) return true; return false; };
  if (!execsIn(t.input).some((tx) => ours(tx) && describe(tx, { safe: f.address }).actions.some((a) => a.kind === 'send' && !same(a.to, f.address)))) return null;
  return { hash, from: getAddress(t.from), block: Number(BigInt(r.blockNumber)), at: await timeOf(rpc, r.blockNumber), by: kindOf(e.args.signers) };
}

/** Was this Safe opened and protected by our own demo wallet? `created`: a transaction that Safe's service names. X Layer confirms it. */
export async function checkOpened(rpc, f, created, payer, core = CORE) {
  if (!/^0x[0-9a-f]{64}$/i.test(created || '') || !payer) return false;
  const [t, r] = await Promise.all([rpc('eth_getTransactionByHash', [created]), rpc('eth_getTransactionReceipt', [created])]);
  return !!t && r?.status === '0x1' && same(t.from, payer) && approvals(r, f, core).some((e) => e.eventName === 'Protected');
}

/**
 * The last time owners and a post-quantum key acted together. The contract keeps its time and X Layer makes about a block a second,
 * so a few questions find the block, and one more the event. Null when it is not found that cheaply.
 */
export async function lastTogether(rpc, f, core = CORE) {
  const { lastJoint } = f.state, [done, on] = ['Countersigned', 'Protected'].map((eventName) => encodeEventTopics({ abi: C.abi, eventName })[0]);
  let b = f.block - (f.now - lastJoint), near = false;
  for (let i = 0; i < 6 && !near; i++) { b = Math.max(1, Math.min(b, f.block)); const off = (await timeOf(rpc, toHex(b))) - lastJoint; if (Math.abs(off) <= 40) near = true; else b -= off; }
  if (!near) return null;
  const logs = await rpc('eth_getLogs', [{ address: core, topics: [[done, on], pad(f.address).toLowerCase()], fromBlock: toHex(Math.max(1, b - 49)), toBlock: toHex(Math.min(b + 50, f.block)) }]);
  const last = logs.at(-1), mine = last && logs.filter((l) => l.transactionHash === last.transactionHash), e = mine?.find((l) => l.topics[0] === done) || last;
  if (!e || (await timeOf(rpc, e.blockNumber)) !== lastJoint) return null;
  return { hash: e.transactionHash, at: lastJoint, ...(e.topics[0] === done ? { by: kindOf(BigInt(e.data)) } : { by: null }) };
}

/**
 * The regular payments this Safe approved, from its own past transactions, each read from the contract.
 * @param records transactions from Safe's service, already checked
 * @returns { list, hidden } `hidden`: one of them may have set a payment that cannot be read here
 */
export async function readRules(rpc, f, records, { core = CORE, handler }) {
  const found = new Map(), inner = (t) => describe({ ...t, gasPrice: 0n }, { safe: f.address }), extra = C.namer(core, handler, inner); let hidden = false;
  // An approval key can approve more than the app offers: a refund for the sender, or a list run by another contract. Such a list is read
  // as if it were an ordinary one. A wrong guess does no harm, because only payments that our contract confirms are shown.
  const acts = (tx) => {
    const usual = tx.operation !== 1 || MULTISENDS.includes(tx.to), d = describe({ ...tx, gasPrice: 0n, ...(!usual && { to: MULTISENDS[0] }) }, { safe: f.address, extra });
    if (!usual || d.blocked === 'delegatecall' || d.blocked === 'batch' || d.actions.some((a) => a.kind === 'unknown' && same(a.to, core))) hidden = true;
    return d.actions;
  };
  for (const tx of records) for (const a of acts(tx)) {
    const id = a.kind === 'budget' ? C.ruleId.payee(f.address, f.state.generation, a.token, a.to) : a.kind === 'order' && a.call ? C.ruleId.order(f.address, f.state.generation, a.call) : null;
    if (id && !found.has(id)) found.set(id, a);
  }
  const ids = [...found.keys()], list = ids.flatMap((id) => [ask(C.abi, core, 'rules', [id]), ask(C.abi, core, 'remaining', [id])]), out = ids.length ? await together(rpc, list) : [];
  return { hidden, list: ids.map((id, i) => { const rule = list[2 * i].read(out[2 * i]), left = list[2 * i + 1].read(out[2 * i + 1]); if (!rule || left === null) throw new Error('incomplete answer'); return { id, a: found.get(id), rule, left }; }) };
}
/**
 * The same from what Safe's service lists. `some`: there may be others, because the list is not complete or not all of it can be read.
 * It is complete when it has every number this Safe has used. Two records with one number count once.
 */
export async function readBudgets(rpc, f, { results, more, behind }, at) {
  const good = [], numbers = new Set(); let some = more || behind || f.quiet;
  for (const raw of results) try { const { tx } = await checkRecord(f.address, raw, []); good.push(tx); if (tx.nonce < f.nonce) numbers.add(tx.nonce); } catch { some = true; }
  const { list, hidden } = await readRules(rpc, f, good, at);
  return { list, some: some || hidden || BigInt(numbers.size) < f.nonce };
}
