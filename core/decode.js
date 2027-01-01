// Works out what a Safe transaction really does, from its bytes alone. Text supplied by whoever proposed it is never used.
// Anything not fully understood is reported as `blocked`, and the phone then offers no approve button.
import { decodeFunctionData, encodeFunctionData, getAddress, hexToBigInt, hexToNumber, maxUint256, parseAbi, size, slice, zeroAddress } from 'viem';
import { adminAbi, adminAction, contractsIn, supplyAbi } from './admin.js';
import { TOKENS } from './tokens.js';

export { TOKENS };
/** Only these may be called with delegatecall, and only to run a list of ordinary calls. */
export const MULTISENDS = ['0x9641d764fc13c8B624c04430C7356C1C7C8102e2', '0x40A2aCCbd92BCA938b02010E17A5b8929b49130D', '0xA1dabEF33b3B82c7814B6D82A79e50F4AC44102B', '0xA83c336B20401Af773B6219BA5027174338D1836'].map((a) => getAddress(a));
const MAX_ACTIONS = 200;

const token = parseAbi(['function transfer(address to,uint256 amount)', 'function approve(address spender,uint256 amount)', 'function transferFrom(address from,address to,uint256 amount)', 'function increaseAllowance(address spender,uint256 amount)']);
const safeAbi = parseAbi([
  'function addOwnerWithThreshold(address owner,uint256 threshold)', 'function removeOwner(address prev,address owner,uint256 threshold)', 'function swapOwner(address prev,address oldOwner,address newOwner)',
  'function changeThreshold(uint256 threshold)', 'function setGuard(address guard)', 'function setFallbackHandler(address handler)', 'function enableModule(address module)', 'function disableModule(address prev,address module)',
]);
const multi = parseAbi(['function multiSend(bytes transactions)']);

/** Decodes only if re-encoding gives the same bytes back, so nothing can hide in padding or trailing data. */
function exact(abi, data) {
  try {
    const d = decodeFunctionData({ abi, data });
    return encodeFunctionData({ abi, functionName: d.functionName, args: d.args }).toLowerCase() === data.toLowerCase() ? d : null;
  } catch { return null; }
}

function splitMultiSend(bytes) {
  const out = [];
  let i = 0;
  const total = size(bytes);
  while (i < total) {
    if (total - i < 85) throw new Error('short');
    const op = hexToNumber(slice(bytes, i, i + 1)), len = Number(hexToBigInt(slice(bytes, i + 53, i + 85)));
    if (!Number.isSafeInteger(len) || i + 85 + len > total) throw new Error('short');
    out.push({ operation: op, to: getAddress(slice(bytes, i + 1, i + 21)), value: hexToBigInt(slice(bytes, i + 21, i + 53)), data: len ? slice(bytes, i + 85, i + 85 + len) : '0x' });
    if (out.length > MAX_ACTIONS) throw new Error('long');
    i += 85 + len;
  }
  if (!out.length) throw new Error('empty');
  return out;
}

/**
 * @param tx from parseTx  @param ctx { safe, extra?: (call) => action | null, tokens?, contracts?, idle? } `extra` lets the contract adapter name its own calls.
 * `tokens` maps the address of a token that is not on our list to what `unlistedToken` made of the chain's answers. Without it such a call is unknown.
 * `contracts` says whether an address holds code and has no part in this Safe's own control. Without it, as for the list inside a
 * standing order, every administration call is unknown. `idle` says that the Safe lets a token spend nothing of its money, as far as is
 * known: otherwise `mint` may be a purchase, paid for in the same call.
 * @returns { actions, blocked } blocked is null or a reason: 'refund' | 'delegatecall' | 'batch' | 'unknown' | 'gas'
 */
export function describe(tx, ctx) {
  const safe = getAddress(ctx.safe), actions = [];
  // A refund pays whoever submits the transaction out of the Safe. baseGas alone moves nothing while gasPrice is zero.
  if (tx.gasPrice !== 0n) return { actions, blocked: 'refund' };
  let calls = [tx];
  if (tx.operation === 1) {
    if (!MULTISENDS.includes(tx.to) || tx.value !== 0n) return { actions, blocked: 'delegatecall' };
    const d = exact(multi, tx.data);
    if (!d) return { actions, blocked: 'batch' };
    try { calls = splitMultiSend(d.args[0]); } catch { return { actions, blocked: 'batch' }; }
    // The 1.5.0 batch contract reads address zero as the Safe itself.
    if (tx.to === MULTISENDS[3]) calls = calls.map((c) => (c.to === zeroAddress ? { ...c, to: safe } : c));
    if (calls.some((c) => c.operation !== 0)) return { actions, blocked: 'delegatecall' };
  }
  for (const c of calls) actions.push(one(c, safe, ctx));
  // Given spending or control in the same transaction, a contract could use it during the very call that looks like administration.
  const power = new Set(actions.flatMap((a) => (a.kind === 'allow' && a.amount === 0n ? [] : [a.spender, a.module, a.guard, a.handler, a.newOwner, a.kind === 'addOwner' && a.owner])));
  actions.forEach((a, i) => { if (a.kind === 'admin' && contractsIn(a).some((x) => power.has(x))) actions[i] = unknownCall(calls[i]); });
  // With safeTxGas set, a Safe reports a failed payment as done. The actions are still listed, for reading history.
  return { actions, blocked: actions.some((a) => a.kind === 'unknown') ? 'unknown' : (tx.safeTxGas ?? 0n) !== 0n ? 'gas' : null };
}

export const unknownCall = ({ to, value, data }) => ({ kind: 'unknown', to, value, selector: data.slice(0, 10), bytes: size(data) });
function one({ to, value, data }, safe, { extra, tokens, contracts, idle }) {
  const unknown = unknownCall({ to, value, data });
  const own = extra?.({ to, value, data, safe });
  if (own) return own;
  if (data === '0x') return to === safe && value === 0n ? { kind: 'cancel' } : { kind: 'send', to, amount: value, token: { symbol: 'OKB', decimals: 18, address: null } };
  if (value !== 0n) return unknown;
  if (to === safe) {
    const d = exact(safeAbi, data);
    if (!d) return unknown;
    const [a, b, c] = d.args;
    switch (d.functionName) {
      case 'addOwnerWithThreshold': return { kind: 'addOwner', owner: a, threshold: b };
      case 'removeOwner': return { kind: 'removeOwner', owner: b, threshold: c };
      case 'swapOwner': return { kind: 'swapOwner', owner: b, newOwner: c };
      case 'changeThreshold': return { kind: 'threshold', threshold: a };
      case 'setGuard': return a === zeroAddress ? { kind: 'removeGuard' } : { kind: 'setGuard', guard: a };
      case 'setFallbackHandler': return { kind: 'setHandler', handler: a };
      case 'enableModule': return { kind: 'enableModule', module: a };
      default: return { kind: 'disableModule', module: b };
    }
  }
  const known = TOKENS[to] || tokens?.get(to), t = known && { ...known, address: to }, asked = contracts && (exact(adminAbi, data) || (known && exact(supplyAbi, data)));
  if (asked) { const a = adminAction(to, asked, t); return a && contractsIn(a).every((x) => x !== safe && contracts(x) === true) && (a.name !== 'mint' || idle?.(to) === true) ? a : unknown; }
  if (!known) return unknown;
  const d = exact(token, data);
  if (!d) return unknown;
  if (d.functionName === 'transfer') return { kind: 'send', to: d.args[0], amount: d.args[1], token: t };
  // Out of the Safe itself (after it allowed itself to spend) this is an ordinary payment, whatever the function is called.
  if (d.functionName === 'transferFrom') return d.args[0] === safe ? { kind: 'send', to: d.args[1], amount: d.args[2], token: t } : { kind: 'pull', from: d.args[0], to: d.args[1], amount: d.args[2], token: t };
  return { kind: 'allow', spender: d.args[0], amount: d.args[1], unlimited: d.args[1] >= maxUint256 / 2n, token: t };
}

/** Actions that change who controls the Safe, or a contract it runs, rather than pay someone. The phone shows these as a warning, not as a payment. */
export const isControl = (a) => !['send', 'cancel'].includes(a.kind);
function callsOf(tx) {
  if (tx.operation !== 1) return [tx];
  const d = MULTISENDS.includes(tx.to) && exact(multi, tx.data);
  try { return d ? splitMultiSend(d.args[0]) : []; } catch { return []; }
}
/** Addresses in a transaction that are called like a token but are not on the list. The app asks the chain what they are. */
export const tokenCalls = (tx) => [...new Set(callsOf(tx).filter((c) => c.data !== '0x' && c.value === 0n && !TOKENS[c.to] && (exact(token, c.data) || exact(supplyAbi, c.data))).map((c) => c.to))];
/** Addresses that must be contracts before an administration call can be explained. The app asks the chain whether they are. */
export const adminCalls = (tx) => [...new Set(callsOf(tx).filter((c) => c.data !== '0x' && c.value === 0n).flatMap((c) => { const d = exact(adminAbi, c.data) || exact(supplyAbi, c.data), a = d && adminAction(c.to, d); return a ? contractsIn(a) : []; }))];
/** Ends a regular payment: a budget of zero, or a standing list that may run zero times. */
export const isStop = (a) => (a.kind === 'budget' && a.cap === 0n) || (a.kind === 'order' && a.runs === 0n);
