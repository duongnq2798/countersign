// What a person can do, each as one function. Screens only collect input and show progress.
import { hashTypedData, zeroAddress, zeroHash } from 'viem';
import * as C from '../../../core/countersign.js';
import { describe } from '../../../core/decode.js';
import { readPayments } from '../../../core/payments.js';
import { toProofPart } from '../../../core/okx.js';
import { approvedSignature, ownerSignatures, packSignatures, plainTx, safeTxHash, safeTxTypedData } from '../../../core/safe-tx.js';
import { Reverted, USDT0, approveOnChain, confirmTx, deliver, freeNumber, loadOne, loadSafe, net, nonceNow, okxCode, preflight, propose, settleAll } from './net.js';
import { remember } from './unlisted.js';
import { job, signWith } from './vault.js';

export { freeNumber, readPayments };

const DAY = 86400;
const inner = (safe) => (t) => describe({ ...t, gasPrice: 0n }, { safe });
/** What a transaction really does, worked out on this device. */
export const explain = (safe, tx) => describe(tx, { safe: safe.address, extra: C.namer(net.core, net.handler, inner(safe.address)) });
export const enough = (safe, item) => item.signatures.length >= safe.threshold;
export const isNext = (safe, item) => item.tx.nonce === safe.nonce;

/** Asks an OKX post-quantum account for its signature over typed data, and checks it here. The wallet shows its own confirmation. */
async function askOkx(wallet, typed) {
  const part = toProofPart(wallet.address, hashTypedData(typed), await wallet.signTyped(typed), await okxCode(wallet.address));
  if (!part) throw new Error('not post-quantum');
  return part;
}
/** The approver in this key set that is the connected OKX account, if any. */
export const okxKeyFor = (policy, wallet) => { const p = wallet && policy?.phones.find((x) => x.account === wallet.address); return p ? { kind: 'okx', publicKey: p.publicKey, wallet } : null; };

/** signer: { by: 'phone', key, phrase } or { by: 'paper', words } */
async function prove(safe, action, subject, signer, days = 7) {
  const validUntil = safe.now + days * DAY, typed = C.decisionTypedData(net.core, { safe: safe.address, policy: safe.policy.address, generation: safe.generation, action, subject, validUntil }), digest = hashTypedData(typed);
  if (signer.by === 'paper') return C.makeProof(safe.policy, validUntil, 'paper', await job('paperSign', { words: signer.words, digest }));
  if (signer.key.kind === 'okx') return C.makeProof(safe.policy, validUntil, 'phones', [await askOkx(signer.key.wallet, typed)]);
  return C.makeProof(safe.policy, validUntil, 'phones', [{ publicKey: signer.key.publicKey, signature: await signWith(safe.address, signer.key, digest, signer.phrase) }]);
}
/** Approves one transaction. It also runs at once when the owners have signed and it is next in line; otherwise the approval is recorded. */
export async function approve(safe, item, signer, wallet, onStage) {
  onStage('signing');
  // The screen may be a moment old, and unlocking takes time. Whether it is this one's turn is asked before and after: a payment that
  // is already gone must not be approved again, and one whose turn it is must be sent and not only recorded.
  const turn = async () => { const n = await nonceNow(safe); if (item.tx.nonce < n) throw new Error('gone'); return item.tx.nonce === n; };
  await turn();
  const proof = await prove(safe, 'transaction', item.hash, signer), next = await turn();
  // The last owner may have signed a moment ago, on another device.
  if (next && !enough(safe, item)) item = { ...item, signatures: (await loadOne(safe, item.hash).catch(() => null))?.signatures || item.signatures };
  const now = next && enough(safe, item);
  const data = now ? C.encode('execute', [safe.address, item.hash, proof, C.execCall(item.tx, packSignatures(item.signatures, safe.threshold))]) : C.encode('approve', [safe.address, [item.hash], proof]);
  return { ...(await deliver(net.core, data, wallet, onStage)), ran: now };
}
/** Blocks approval by phone. It does not stop a payment that fits a rule approved earlier: owners can send that without any approval. */
export async function refuse(safe, hash, signer, wallet, onStage) { onStage('signing'); return deliver(net.core, C.encode('refuse', [safe.address, hash, await prove(safe, 'refuse', hash, signer)]), wallet, onStage); }
export async function veto(safe, signer, wallet, onStage) { onStage('signing'); return deliver(net.core, C.encode('veto', [safe.address, await prove(safe, 'veto', C.vetoSubject(safe.state), signer, 1)]), wallet, onStage); }
/** Runs a transaction that needs no new approval: already approved, inside a rule, or turning protection on. */
export const run = (safe, item, wallet, onStage) => deliver(safe.address, C.execCall(item.tx, packSignatures(item.signatures, safe.threshold)), wallet, onStage);
/** true, false when X Layer would refuse it now, null when that is not known. */
export const canRunNow = async (safe, item) => (enough(safe, item) && isNext(safe, item) ? preflight(safe.address, C.execCall(item.tx, packSignatures(item.signatures, safe.threshold))).then(() => true, (e) => (e instanceof Reverted ? false : null)) : null);
/** Does the Safe hold less than this pays out? Money coming in within the same transaction is not guessed at. */
export function poor(safe, { actions }) {
  if (actions.some((a) => a.kind === 'pull')) return false;
  const sum = (own) => actions.reduce((n, a) => (a.kind === 'send' && own(a.token.address) ? n + a.amount : n), 0n);
  return sum((x) => !x) > (safe.okb ?? 0n) || sum((x) => x === USDT0) > (safe.usdt ?? 0n);
}

/**
 * An owner agrees. Creates the proposal in Safe's service when it is new. An owner whose ordinary key is off approves on-chain;
 * Safe's service may not take that as a first signature, and then `listed` is false and the page's own link carries it.
 */
export async function ownerSign(safe, tx, wallet, isNew, onStage) {
  if (!safe.owners.includes(wallet.address)) throw new Error('not owner');
  const hash = safeTxHash(safe.address, tx);
  if (safe.upgraded.includes(wallet.address)) {
    await approveOnChain(safe, hash, wallet, onStage);
    const signature = approvedSignature(wallet.address), listed = await (isNew ? propose(safe, tx, wallet.address, signature) : confirmTx(hash, signature)).then(() => true, () => false);
    if (isNew && !listed) remember(safe.address, tx);
    return { hash, listed: listed || !isNew };
  }
  const [ok] = await ownerSignatures(hash, [{ signature: await wallet.signTyped(safeTxTypedData(safe.address, tx)) }], [wallet.address]);
  if (!ok) throw new Error('bad owner signature'); // for example an account whose ordinary key was switched off
  await (isNew ? propose(safe, tx, wallet.address, ok.signature) : confirmTx(hash, ok.signature));
  return { hash, listed: true };
}
export const newTx = (safe, calls, nonce) => plainTx({ ...C.batch(calls), nonce });
/** An empty transaction with the same number. Once it has run, nothing else with that number ever can. */
export const cancelCalls = (safe) => [{ to: safe.address, value: 0n, data: '0x' }];
export const cancelHash = (safe, nonce) => safeTxHash(safe.address, newTx(safe, cancelCalls(safe), nonce));

const erc20 = (to, amount) => ({ to: USDT0, data: `0xa9059cbb${to.slice(2).toLowerCase().padStart(64, '0')}${amount.toString(16).padStart(64, '0')}` });
export const paymentCalls = (rows, token) => rows.map((r) => (token === 'OKB' ? { to: r.to, value: r.amount, data: '0x' } : erc20(r.to, r.amount)));
const lastDay = (date) => Math.floor(Date.UTC(...date.split('-').map((x, i) => (i === 1 ? x - 1 : +x))) / 864e5);
/** One payee gets a budget (the amount may vary below it); several get a standing order for exactly this batch. */
export function ruleCall(rows, token, period, until) {
  const p = C.PERIODS.indexOf(period), end = lastDay(until);
  if (rows.length === 1) return { to: net.core, data: C.encode('setPayee', [token === 'OKB' ? '0x0000000000000000000000000000000000000000' : USDT0, rows[0].to, rows[0].amount, p, end]) };
  const b = C.batch(paymentCalls(rows, token));
  return { to: net.core, data: C.encode('setOrder', [b.to, b.value, b.data, b.operation, 1n, p, end]) };
}

/** The same with the connected OKX post-quantum account as approver. It is asked twice: its first answer tells which key it uses. */
export async function publishOkx(safe, words, paperPublic, wallet, onStage) {
  onStage('owner');
  const blank = { safe: safe.address, policy: zeroAddress, action: 'enroll', subject: zeroHash, validUntil: 0 }, { publicKey } = await askOkx(wallet, C.decisionTypedData(net.core, blank));
  const policy = C.makePolicy(net.core, { safe: safe.address, threshold: 1, phones: [{ publicKey, account: wallet.address }], paper: paperPublic }), typed = C.enrollTypedData(net.core, policy), part = await askOkx(wallet, typed);
  if (part.publicKey !== publicKey) throw new Error('not post-quantum');
  onStage('signing');
  await deliver(net.core, C.enrollCall(policy, await job('paperSign', { words, digest: hashTypedData(typed) }), { [publicKey]: part.signature }), wallet, onStage);
  return policy.address;
}
/** Creates the key set on this device and publishes it. `words` never leave the device; only two public keys and two proofs do. */
export async function publishKeys(safe, words, paperPublic, key, phrase, wallet, onStage) {
  const policy = C.makePolicy(net.core, { safe: safe.address, threshold: 1, phones: [{ publicKey: key.publicKey }], paper: paperPublic }), digest = C.enrollDigest(net.core, policy);
  onStage('signing');
  const [paper, phone] = [await job('paperSign', { words, digest }), await signWith(safe.address, key, digest, phrase)];
  await deliver(net.core, C.enrollCall(policy, paper, { [policy.phones[0].publicKey]: phone }), wallet, onStage);
  return policy.address;
}
export const installCalls = (safe, policy) => C.installCalls(net.core, net.handler, safe.address, policy, safe.version);
export const changeKeysCall = (policy) => [{ to: net.core, data: C.encode('configure', [policy]) }];
export const stopCall = (a, rule) => C.stopCall(net.core, a, rule);
export const removeCalls = (safe) => C.removeCalls(safe.address, safe.version);
/** For owners who prefer Safe's own Transaction Builder: a file it can import. */
export const builderFile = (calls, name) => JSON.stringify({ version: '1.0', chainId: '196', createdAt: Date.now(), meta: { name }, transactions: calls.map((c) => ({ to: c.to, value: String(c.value || 0n), data: c.data, contractMethod: null, contractInputsValues: null })) }, null, 1);

const exitTyped = (safe, newPolicy, deadline) => C.escapeTypedData(net.core, { safe: safe.address, newPolicy, since: safe.exit.since, deadline });
/** Keeps only real signatures of current owners from a link that anyone could have written. */
export async function checkExit(safe, newPolicy, deadline, list) { const hash = hashTypedData(exitTyped(safe, newPolicy, deadline)); return (await settleAll(safe, [{ hash, signatures: await ownerSignatures(hash, list, safe.owners) }]))[0].signatures; }
export async function signExit(shown, newPolicy, deadline, wallet, onStage) {
  // A payment approved a moment ago starts the exit's count again, so the signature is made over what the chain says now.
  const safe = (await loadSafe(shown.address)) || shown, { since } = safe.exit;
  if (!safe.owners.includes(wallet.address)) throw new Error('not owner');
  if (safe.upgraded.includes(wallet.address)) { await approveOnChain(safe, hashTypedData(exitTyped(safe, newPolicy, deadline)), wallet, onStage); return { since, signed: { owner: wallet.address, signature: approvedSignature(wallet.address) } }; }
  const [ok] = await ownerSignatures(hashTypedData(exitTyped(safe, newPolicy, deadline)), [{ signature: await wallet.signTyped(exitTyped(safe, newPolicy, deadline)) }], [wallet.address]);
  if (!ok) throw new Error('bad owner signature');
  return { since, signed: ok };
}
export const queueExit = (safe, newPolicy, deadline, signatures, wallet, onStage) => deliver(net.core, C.encode('queueEscape', [safe.address, newPolicy, deadline, packSignatures([...signatures].sort((a, b) => (BigInt(a.owner) < BigInt(b.owner) ? -1 : 1)), safe.threshold)]), wallet, onStage);
