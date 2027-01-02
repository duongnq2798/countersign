// Robs one real Safe in a simulation: its own contracts, owners and balance, on X Layer's newest block, in one eth_call each.
// Nothing is sent, and no signature is made or needed. The node is told to pretend one thing: that enough owners agreed, which is
// what stolen keys are worth. That is the Safe's own record for approveHash, slot 8 in every version that we test.
import { concat, encodeAbiParameters, encodeFunctionData, getAddress, keccak256, pad, parseAbi, toHex, zeroAddress } from 'viem';
import * as C from '../../core/countersign.js';
import { CORE, HANDLER, policyFor } from '../../core/live.js';
import { approvedSignature, plainTx, safeTxHash } from '../../core/safe-tx.js';
import { GUARD_SLOT, ask, atBlock, holds, together } from '../check.js';

const abi = parseAbi(['function getStorageAt(uint256,uint256) view returns (bytes)', 'function addOwnerWithThreshold(address,uint256)', 'function transfer(address,uint256)', 'function isOwner(address) view returns (bool)', 'function getThreshold() view returns (uint256)']);
const YES = pad('0x1'), inMap = (type, key, slot) => keccak256(encodeAbiParameters([{ type }, { type: 'bytes32' }], [key, slot])), agreed = (owner, hash) => inMap('bytes32', hash, inMap('address', owner, pad('0x8')));
export { agreed };
/** Somebody who has never held anything, so whatever is there afterwards was stolen. */
export const stranger = () => getAddress(toHex(crypto.getRandomValues(new Uint8Array(20))));

/** The calls of the theft: every token and the OKB, or for an empty Safe one more owner who needs nobody else. */
export const theftCalls = (safe, take, thief) => (take.kind === 'owner' ? [{ to: safe, data: encodeFunctionData({ abi, functionName: 'addOwnerWithThreshold', args: [thief, 1n] }) }]
  : take.all.map(({ token, amount }) => (token === zeroAddress ? { to: thief, value: amount } : { to: token, data: encodeFunctionData({ abi, functionName: 'transfer', args: [thief, amount] }) })));

/** The owners whose keys the thief has: as few as the Safe asks for, those with an ordinary key first, in the order a Safe wants. */
export function robbed(f) {
  const rank = (o) => (f.kinds[o] === 'ordinary' ? 0 : 1);
  return [...f.owners].sort((a, b) => rank(a) - rank(b)).slice(0, f.threshold).sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
}

function plan(f, take, thief) {
  const who = robbed(f), signatures = concat(who.map(approvedSignature)), hashes = [];
  return {
    /** One transaction of the Safe, with the owners' agreement. */
    exec: (calls, nonce) => { const tx = plainTx({ ...C.batch(calls), nonce }); hashes.push(safeTxHash(f.address, tx)); return { to: f.address, data: C.execCall(tx, signatures) }; },
    pretend: (more = {}) => ({ [f.address]: { stateDiff: { ...Object.fromEntries(hashes.flatMap((h) => who.map((o) => [agreed(o, h), YES]))), ...more } } }),
    look: [atBlock, ...(take.kind === 'owner' ? [ask(abi, f.address, 'isOwner', [thief]), ask(abi, f.address, 'getThreshold')] : take.all.map((x) => holds(x.token, thief)))],
    after: (seen) => (take.kind === 'owner' ? { owner: seen[0] === true && seen[1] === 1n } : { got: take.all.map((x, i) => ({ token: x.token, amount: seen[i] ?? 0n })) }),
  };
}
async function run(rpc, steps, p, more) {
  const out = await together(rpc, [...steps, ...p.look], p.pretend(more)), seen = p.look.map((q, i) => q.read(out[steps.length + i]));
  return { out, block: Number(seen[0]), theft: { ...out[steps.length - 1], ...p.after(seen.slice(1)) } };
}

/**
 * The theft on the Safe as it is, after asking in the same call which guard it has and whether our contract calls it protected.
 * `bare`: without its guard, to show what the guard is worth. `leave`: an exit is open, so the thief takes the guard off first.
 */
export async function rob(rpc, f, take, thief, { bare = false, leave = false, core = CORE } = {}) {
  const p = plan(f, take, thief), guard = ask(abi, f.address, 'getStorageAt', [BigInt(GUARD_SLOT), 1n]), level = ask(C.abi, core, 'level', [f.address]);
  const steps = [guard, level, ...(leave ? [p.exec([{ to: f.address, data: C.safeCall('setGuard', [zeroAddress]) }], f.nonce)] : []), p.exec(theftCalls(f.address, take, thief), f.nonce + (leave ? 1n : 0n))];
  const { out, block, theft } = await run(rpc, steps, p, bare ? { [GUARD_SLOT]: pad('0x') } : undefined), was = guard.read(out[0]);
  return { ...theft, block, guard: was && getAddress(`0x${was.slice(-40)}`), level: Number(level.read(out[1]) ?? 0n), ...(leave && { left: out[2].ok }) };
}

/** Keys made for this page only, and their proof that they belong together. They are never written anywhere. */
export async function makeKeys(pq, safe, core = CORE) {
  const pub = await pq.create(), policy = policyFor(core, safe, pub.ml, pub.slh), digest = C.enrollDigest(core, policy);
  const ml = await pq.signMl(digest), slh = await pq.signSlh(digest);
  return { key: pub.ml, policy: policy.address, enroll: { to: core, data: C.enrollCall(policy, slh, { [policy.phones[0].publicKey]: ml }) } };
}
/** The same Safe, but its owners turn Countersign on first, with the calls our app really uses. Then the same theft. */
export async function robTurnedOn(rpc, f, take, thief, keys, { core = CORE, handler = HANDLER } = {}) {
  const p = plan(f, take, thief), level = ask(C.abi, core, 'level', [f.address]);
  const steps = [keys.enroll, p.exec(C.installCalls(core, handler, f.address, keys.policy, f.version), f.nonce), level, p.exec(theftCalls(f.address, take, thief), f.nonce + 1n)];
  const { out, block, theft } = await run(rpc, steps, p);
  return { enrolled: out[0].ok, installed: out[1].ok, level: Number(level.read(out[2]) ?? 0n), theft, block };
}
