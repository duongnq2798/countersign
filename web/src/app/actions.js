// What a person can do, each as one function. Screens only collect input and show progress.
import { getAddress, isAddress, parseUnits } from 'viem';
import * as C from '../../../core/countersign.js';
import { describe } from '../../../core/decode.js';
import { ownerSignatures, packSignatures, plainTx, safeTxHash, safeTxTypedData } from '../../../core/safe-tx.js';
import { USDT0, confirmTx, deliver, net, preflight, propose } from './net.js';
import { job, signWith } from './vault.js';

const DAY = 86400;
const inner = (safe) => (t) => describe({ ...t, gasPrice: 0n }, { safe });
/** What a transaction really does, worked out on this device. */
export const explain = (safe, tx) => describe(tx, { safe: safe.address, extra: C.namer(net.core, net.handler, inner(safe.address)) });
export const enough = (safe, item) => item.signatures.length >= safe.threshold;
export const isNext = (safe, item) => item.tx.nonce === safe.nonce;

/** signer: { by: 'phone', key, phrase } or { by: 'paper', words } */
async function prove(safe, action, subject, signer, days = 7) {
  const validUntil = safe.now + days * DAY, digest = C.decisionDigest(net.core, { safe: safe.address, policy: safe.policy.address, generation: safe.generation, action, subject, validUntil });
  if (signer.by === 'paper') return C.makeProof(safe.policy, validUntil, 'paper', await job('paperSign', { words: signer.words, digest }));
  return C.makeProof(safe.policy, validUntil, 'phones', [{ publicKey: signer.key.publicKey, signature: await signWith(safe.address, signer.key, digest, signer.phrase) }]);
}
/** Approves one transaction. It also runs at once when the owners have signed and it is next in line; otherwise the approval is recorded. */
export async function approve(safe, item, signer, wallet, onStage) {
  onStage('signing');
  const proof = await prove(safe, 'transaction', item.hash, signer), now = enough(safe, item) && isNext(safe, item);
  const data = now ? C.encode('execute', [safe.address, item.hash, proof, C.execCall(item.tx, packSignatures(item.signatures, safe.threshold))]) : C.encode('approve', [safe.address, [item.hash], proof]);
  return { ...(await deliver(net.core, data, wallet, onStage)), ran: now };
}
export async function refuse(safe, hash, signer, wallet, onStage) { onStage('signing'); return deliver(net.core, C.encode('refuse', [safe.address, hash, await prove(safe, 'refuse', hash, signer)]), wallet, onStage); }
export async function veto(safe, signer, wallet, onStage) { onStage('signing'); return deliver(net.core, C.encode('veto', [safe.address, await prove(safe, 'veto', C.vetoSubject(safe.state), signer, 1)]), wallet, onStage); }
/** Runs a transaction that needs no new approval: already approved, inside a rule, or turning protection on. */
export const run = (safe, item, wallet, onStage) => deliver(safe.address, C.execCall(item.tx, packSignatures(item.signatures, safe.threshold)), wallet, onStage);
export const canRunNow = async (safe, item) => enough(safe, item) && isNext(safe, item) && preflight(safe.address, C.execCall(item.tx, packSignatures(item.signatures, safe.threshold))).then(() => true, () => false);

/** An owner signs. Creates the proposal in Safe's service when it is new. */
export async function ownerSign(safe, tx, wallet, isNew) {
  if (!safe.owners.includes(wallet.address)) throw new Error('not owner');
  const hash = safeTxHash(safe.address, tx), [ok] = await ownerSignatures(hash, [{ signature: await wallet.signTyped(safeTxTypedData(safe.address, tx)) }], [wallet.address]);
  if (!ok) throw new Error('bad owner signature'); // for example an account whose ordinary key was switched off
  await (isNew ? propose(safe, tx, wallet.address, ok.signature) : confirmTx(hash, ok.signature));
  return hash;
}
export const newTx = (safe, calls, nonce) => plainTx({ ...C.batch(calls), nonce });

const erc20 = (to, amount) => ({ to: USDT0, data: `0xa9059cbb${to.slice(2).toLowerCase().padStart(64, '0')}${amount.toString(16).padStart(64, '0')}` });
/** Reads "address, amount" lines (comma, tab, semicolon or space). Every bad line is named, none is skipped. */
export function readPayments(text, token) {
  const rows = [], bad = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const cells = line.split(/[,;\t ]+/).map((x) => x.trim().replace(/^"|"$/g, '')).filter(Boolean), to = cells.find((x) => isAddress(x, { strict: false })), amount = cells.filter((x) => /^\d+(\.\d+)?$/.test(x));
    if (!to && i === 0 && !/0x/i.test(line)) return; // a heading
    // Mixed case carries a checksum: a wrong one means a typing error.
    if (!to || amount.length !== 1 || (/[a-f]/.test(to.slice(2)) && /[A-F]/.test(to.slice(2)) && !isAddress(to))) return bad.push(i + 1);
    let value; try { value = parseUnits(amount[0], token === 'OKB' ? 18 : 6); } catch { return bad.push(i + 1); }
    if (!value || (amount[0].split('.')[1] || '').length > (token === 'OKB' ? 18 : 6)) return bad.push(i + 1);
    rows.push({ to: getAddress(to), amount: value });
  });
  return { rows, bad };
}
export const paymentCalls = (rows, token) => rows.map((r) => (token === 'OKB' ? { to: r.to, value: r.amount, data: '0x' } : erc20(r.to, r.amount)));
const lastDay = (date) => Math.floor(Date.UTC(...date.split('-').map((x, i) => (i === 1 ? x - 1 : +x))) / 864e5);
/** One payee gets a budget (the amount may vary below it); several get a standing order for exactly this batch. */
export function ruleCall(rows, token, period, until) {
  const p = C.PERIODS.indexOf(period), end = lastDay(until);
  if (rows.length === 1) return { to: net.core, data: C.encode('setPayee', [token === 'OKB' ? '0x0000000000000000000000000000000000000000' : USDT0, rows[0].to, rows[0].amount, p, end]) };
  const b = C.batch(paymentCalls(rows, token));
  return { to: net.core, data: C.encode('setOrder', [b.to, b.value, b.data, b.operation, 1n, p, end]) };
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
export const removeCalls = (safe) => C.removeCalls(safe.address, safe.version);
/** For owners who prefer Safe's own Transaction Builder: a file it can import. */
export const builderFile = (calls, name) => JSON.stringify({ version: '1.0', chainId: '196', createdAt: Date.now(), meta: { name }, transactions: calls.map((c) => ({ to: c.to, value: String(c.value || 0n), data: c.data, contractMethod: null, contractInputsValues: null })) }, null, 1);

export const signExit = async (safe, newPolicy, deadline, wallet) => ({ owner: wallet.address, signature: await wallet.signTyped(C.escapeTypedData(net.core, { safe: safe.address, newPolicy, since: safe.exit.since, deadline })) });
export const queueExit = (safe, newPolicy, deadline, signatures, wallet, onStage) => deliver(net.core, C.encode('queueEscape', [safe.address, newPolicy, deadline, packSignatures([...signatures].sort((a, b) => (BigInt(a.owner) < BigInt(b.owner) ? -1 : 1)), safe.threshold)]), wallet, onStage);
