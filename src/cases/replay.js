// Runs a transaction that is already on X Layer once more, at the block before it, and compares. It only reads: X Layer plays the call
// through for the visitor's browser, and nothing is sent. Used by the page of use cases and by scripts/verify.mjs.
import { decodeErrorResult, decodeFunctionData, encodeFunctionData, getAddress, parseAbi, toHex, zeroAddress } from 'viem';
import * as C from '../../core/countersign.js';
import { approvedSignature, plainTx, safeTxHash } from '../../core/safe-tx.js';
import { ask, holds, together } from '../check.js';
import { agreed } from '../safe/rob.js';

const NODES = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'], EXECUTE = '0x32488fe6';
/** The name the contract gives its refusal. Empty when nothing was refused, and never a guess. */
const reasonOf = (e) => { if (!e) return ''; try { const d = decodeErrorResult({ abi: C.abi, data: e.data }); return d.errorName === 'Error' ? String(d.args[0]) : d.errorName; } catch { return `unknown: ${e.message}`; } };

/** Several questions at once. An answer is either a result or the error of a call that failed on the chain: both are answers. Anything else is asked again at the other node. */
export async function asked(list, tries = 5) {
  let last = 'no answer';
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(NODES[i % 2], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(list.map(([method, params], id) => ({ jsonrpc: '2.0', id, method, params }))), signal: AbortSignal.timeout(9000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const all = await r.json(), out = Array.isArray(all) ? list.map((_, id) => all.find((x) => x.id === id)) : [];
      if (out.length && out.every((x) => x && (x.result != null || x.error?.code === 3))) return out;
      last = (Array.isArray(all) ? out.find((x) => !x || x.result == null)?.error?.message : all.error?.message) || last;
    } catch (e) { last = e.message; }
    if (i < tries - 1) await new Promise((r) => setTimeout(r, 350 * 2 ** Math.min(i, 3)));
  }
  throw new Error(last);
}

/**
 * @param step { tx, refused? } as saved in deployments/cases-196.json
 * @returns same: the transaction ended as we say, X Layer decides the same again, and where there was an approval it refuses without it. `bare`: what it says without the approval, when there was one
 */
export async function replay(safe, step) {
  const [a, b] = await asked([['eth_getTransactionReceipt', [step.tx]], ['eth_getTransactionByHash', [step.tx]]]), r = a.result, t = b.result, at = toHex(BigInt(r.blockNumber) - 1n);
  const execute = t.input.startsWith(EXECUTE) ? decodeFunctionData({ abi: C.abi, data: t.input }).args : null, ours = getAddress(t.to) === getAddress(safe) || t.input.toLowerCase().includes(safe.slice(2).toLowerCase());
  const call = { from: t.from, to: t.to, data: t.input, value: t.value };
  const [again, without] = await asked([['eth_call', [call, at]], ...(execute && !step.refused ? [['eth_call', [{ from: t.from, to: execute[0], data: execute[3] }, at]]] : [])]);
  const went = r.status === '0x1', reason = reasonOf(again.error), needed = !without || reasonOf(without.error) === 'PostQuantumApprovalRequired';
  return { same: went === !step.refused && reason === (step.refused || '') && needed, ours, went, reason, block: Number(r.blockNumber), ...(without && { bare: reasonOf(without.error) }) };
}

const transfer = parseAbi(['function transfer(address,uint256)', 'function nonce() view returns (uint256)']);
/** One payment as a call of the Safe. */
export const payment = (token, to, amount) => (token === zeroAddress ? { to, value: amount } : { to: token, data: encodeFunctionData({ abi: transfer, functionName: 'transfer', args: [to, amount] }) });
/**
 * The visitor holds the owner keys of one of these Safes and pays from it, in a simulation on the Safe as it is now. The node is told to pretend that
 * two owners agreed, as on the page of every Safe (safe/rob.js), and for a later day that it is this moment.
 * @param pays [[token, to, amount]]  @param time seconds, or nothing for now
 */
export async function tryToPay(rpc, { safe, owners }, pays, time) {
  const [n] = await together(rpc, [ask(transfer, safe, 'nonce')]), nonce = ask(transfer, safe, 'nonce').read(n);
  if (nonce === null) throw new Error('the Safe did not answer');
  const who = owners.slice(0, 2).sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)), tx = plainTx({ ...C.batch(pays.map((p) => payment(...p))), nonce }), hash = safeTxHash(safe, tx);
  const look = pays.map(([token, to]) => holds(token, to)), data = C.execCall(tx, `0x${who.map((o) => approvedSignature(o).slice(2)).join('')}`);
  const over = { [safe]: { stateDiff: Object.fromEntries(who.map((o) => [agreed(o, hash), `0x${'1'.padStart(64, '0')}`])) } };
  const out = await together((m, p) => rpc(m, time ? [...p, { time: toHex(time) }] : p), [...look, { to: safe, data }, ...look], over), k = look.length, seen = (i) => look[i % (k + 1)].read(out[i]);
  const paid = out[k].ok, moved = pays.every(([, , amount], i) => seen(i + k + 1) - seen(i) === amount);
  if (paid !== moved) throw new Error('the answer and the balances do not agree');
  // These Safes pass on what the payment itself answered: nothing at all when the money was not there, or Safe's own GS013.
  return { paid, reason: paid ? '' : out[k].data === '0x' ? 'payment' : reasonOf({ data: out[k].data, message: 'reverted' }).replace('GS013', 'payment') };
}

/** Everything that was run, as one flat list: { key: 'payday/pay', id, step, safe, s }. */
export const stepsOf = (d) => Object.entries(d.cases).flatMap(([id, c]) => Object.entries(c.steps).map(([step, s]) => ({ key: `${id}/${step}`, id, step, safe: c.safe, s })));

const DAY = 86400, midnight = (y, m, d) => Date.UTC(y, m, d) / 1000;
/** When the next week or month of a budget begins, as the contract counts: Monday, or the first, at midnight UTC. */
export function nextPeriod(period, now) { const d = new Date(now * 1000); return period === 'month' ? midnight(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) : (Math.floor(now / DAY) + 1 + ((3 - Math.floor(now / DAY) % 7 + 7) % 7)) * DAY; }
/** X Layer's own clock: a visitor's may be wrong. */
export const chainTime = async (rpc) => Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
/** The first second after its last day. */
export const afterEnd = (lastDay) => (lastDay + 1) * DAY;
