// What a person can do, each as one function. Screens only collect input and show progress.
import { getAddress, hashTypedData, toHex, zeroAddress, zeroHash } from 'viem';
import * as C from '../../core/countersign.js';
import * as N from '../../core/create.js';
import { describe, isStop } from '../../core/decode.js';
import { judgePayee, pastPayees, runId, toConfirm } from '../../core/payees.js';
import { readPayments } from '../../core/payments.js';
import { readAnswer, toOwnerSignature, toProofPart } from '../../core/okx.js';
import { approvedSignature, contractClaims, ownerSignatures, packSignatures, plainTx, readContract, safeTxHash, safeTxTypedData } from '../../core/safe-tx.js';
import { checkRecord } from '../../core/safe-service.js';
import { Reverted, approveOnChain, balanceIn, book, confirmTx, confirmed, deliver, didRun, executed, freeNumber, blockNow, learnFrom, loadOne, loadPending, loadPolicy, loadSafe, mayAdmin, net, nonceNow, okxCode, preflight, propose, ranAt, readMany, rpc, settleAll, settled, tokenAt } from './net.js';
import { NetworkError } from '../chain.js';
import { remember } from './unlisted.js';
import { SHELF, findKept, isPair, keepCall, untilFor } from '../../core/pair.js';
import { canAdd, packKey, readKey, sentBy, withOnly, withSecond } from '../../core/second.js';
import { postFrom, purseAddress, purseBalance, newPurse, sendTo } from './purse.js';
import { job, keyFor, signWith } from './vault.js';

export { balanceIn, freeNumber, readPayments };

const DAY = 86400;
const inner = (safe) => (t) => describe({ ...t, gasPrice: 0n }, { safe, tokens: book });
/** What a transaction really does, worked out on this device. */
export const explain = (safe, tx) => describe(tx, { safe: safe.address, tokens: book, ...mayAdmin(safe), extra: C.namer(net.core, net.handler, inner(safe.address)) });
/** Can this be approved at all? Not when any part of it, or of a standing list inside it, is not understood. */
export const usable = (what) => !what.blocked && !what.actions.some((a) => (a.kind === 'order' && !isStop(a) && (!a.inner || a.inner.blocked)) || (a.kind === 'budget' && !isStop(a) && a.token !== zeroAddress && !tokenAt(a.token)));
export const enough = (safe, item) => item.signatures.length >= safe.threshold;
export const isNext = (safe, item) => item.tx.nonce === safe.nonce;

/** Everyone this transaction would pay, now or by a rule it sets. */
export const paidBy = ({ actions }) => actions.flatMap((a) => (a.kind === 'send' || (a.kind === 'budget' && !isStop(a)) ? [a.to] : a.kind === 'order' && !isStop(a) && a.inner ? paidBy(a.inner) : []));
/** What a receipt said about a payment does not change, so it is read once while the page is open. */
const proved = new Map(), days = new Map();
/**
 * Was this payee paid before? Null when nobody is paid. `unread`: it could not be found out, which is never the same as new.
 * @returns { one, unread } or { one, list: [{ to, kind, times, least, at, checked, alike }] }, see core/payees.js
 */
export async function whoIs(safe, what) {
  const tos = what.blocked ? [] : [...new Set(paidBy(what))], one = tos.length === 1;
  if (!tos.length) return null;
  try {
    const page = safe.nonce ? await executed(safe) : { results: [], more: false }, list = [];
    for (const raw of page.results) { const r = await checkRecord(safe.address, raw, []).catch(() => null); if (r?.chain && r.tx.nonce < safe.nonce) list.push(r); }
    await learnFrom(safe.address, list);
    const past = pastPayees(list.map((r) => { const w = explain(safe, r.tx); return { nonce: r.tx.nonce, chain: r.chain, hash: r.hash, clear: !w.blocked || w.blocked === 'gas', to: w.actions.filter((a) => a.kind === 'send' && a.amount > 0n).map((a) => a.to) }; }), { nonce: safe.nonce, more: page.more, modules: safe.modules.length > 0 });
    const ask = toConfirm(tos, past).filter((x) => !proved.has(runId(x))), of = new Map(list.map((r) => [runId(r), r])), says = new Map(proved);
    // A receipt that is not there is no answer: the payment may well have run, so nothing is set for it.
    for (let k = 0; k < ask.length; k += 3) await Promise.all(ask.slice(k, k + 3).map(async (x) => { const id = runId(x), ok = await didRun(safe, of.get(id), x.chain); if (ok !== undefined) says.set(id, ok); if (ok) proved.set(id, ok); }));
    const out = tos.map((to) => ({ to, ...judgePayee(to, past, says) }));
    if (one && out[0].last) { const { chain } = out[0].last; if (!days.has(chain)) await ranAt(safe, chain).then((at) => days.set(chain, at), () => {}); out[0].at = days.get(chain); }
    return { one, list: out };
  } catch { return { one, unread: true }; }
}
/** Of these waiting payments, those that need the approval of whoever holds this key, and can get it. */
export async function forMe(safe, items, own) {
  if (!safe.on || !items.length) return [];
  const words = await readMany(items.map((i) => [C.abi, net.core, 'decision', [safe.address, i.hash]])), out = [];
  for (const [k, i] of items.entries()) {
    const d = words[k] === null ? null : C.readDecision(words[k], safe.now);
    if (!d || d.approved || d.refusedByPhone || d.refusedByPaper || !usable(explain(safe, i.tx))) continue;
    if (await canRunNow(safe, i) || await fitsLater(safe, i)) continue; // inside a rule that was approved earlier
    if (isPair(safe.policy) && own) { const p = await partsOf(safe, i.hash); if (p.some((x) => x.publicKey === own.publicKey) && p.length < 2) continue; } // it waits for the other approver now
    out.push(i.hash);
  }
  return out;
}
/** For the screen a key holder opens on: the Safe, what waits in it, and what of that is for this device. Null when its key does not count there. */
export async function deskOf(address, fresh) {
  const safe = await loadSafe(address), own = safe?.on && keyFor(safe.address, safe.policy);
  if (!own) return null;
  // Whoever opens the app should not look at an empty page because Safe's service is slow. The next answer fills it in.
  const pend = await Promise.race([loadPending(safe, fresh), new Promise((r) => setTimeout(r, 4000, { items: [], down: true }))]);
  return { safe, down: pend.down, items: pend.items, mine: await forMe(safe, pend.items, own) };
}

/** Asks an OKX post-quantum account for its signature over typed data, and checks it here. The wallet shows its own confirmation. */
async function askOkx(wallet, typed) {
  const part = toProofPart(wallet.address, hashTypedData(typed), await wallet.signTyped(typed), await okxCode(wallet.address));
  if (!part) throw new Error('not post-quantum');
  return part;
}
/** The approver in this key set that is the connected OKX account, if any. */
export const okxKeyFor = (policy, wallet) => { const p = wallet && policy?.phones.find((x) => x.account === wallet.address); return p ? { kind: 'okx', publicKey: p.publicKey, wallet } : null; };

// ------------------------------------------------------------------------------------------------ two approvers together
/** What is kept on X Layer never changes, so it is read once. */
const kept = new Map(), sound = new Map();
const codeAt = async (a) => { if (!kept.has(a)) { const c = await rpc('eth_getCode', [a, 'latest']); if (!c || c === '0x') return '0x'; kept.set(a, c); } return kept.get(a); };
const keptBy = (safe, hash, publicKey) => {
  const of = { policy: safe.policy.address, generation: safe.generation, hash, publicKey };
  return findKept(codeAt, of, safe.now, async ({ until, signature }) => { const digest = yesTo(safe, hash, until), id = publicKey + digest + signature; if (!sound.has(id)) sound.set(id, await job('phoneCheck', { publicKey, signature, digest })); return sound.get(id); });
};
/** What an approver signs for this payment. */
const yesTo = (safe, hash, validUntil) => C.decisionDigest(net.core, { safe: safe.address, policy: safe.policy.address, generation: safe.generation, action: 'transaction', subject: hash, validUntil });
/** The contract is not asked when a first signature is kept, so this asks it: may this payment still be approved, and by these keys? */
async function stillOpen(safe, hash) {
  const [word, state] = await readMany([[C.abi, net.core, 'decision', [safe.address, hash]], [C.abi, net.core, 'state', [safe.address]]]);
  if (word === null || state === null) throw new NetworkError('incomplete answer');
  const d = C.readDecision(word, safe.now);
  if (d.refusedByPhone || d.refusedByPaper) throw new Reverted('Refused');
  if (d.approved || getAddress(state[0]) !== safe.policy.address || Number(state[1]) !== Number(safe.generation)) throw new Error('decided');
}
/** Which of the two approvers have signed this payment so far, each signature checked here: [{ publicKey, until, signature }]. */
export const partsOf = async (safe, hash) => (await Promise.all(safe.policy.phones.map(async ({ publicKey }) => { const { part } = await keptBy(safe, hash, publicKey); return part && { publicKey, ...part }; }))).filter(Boolean);
/** Keeps this device's signature on X Layer for the other approver. */
async function keepPart(safe, hash, publicKey, until, signature, wallet, onStage) {
  for (let i = 0; ; i++) {
    const { free } = await keptBy(safe, hash, publicKey);
    if (free < 0) throw new Error('no place');
    try { return await deliver(SHELF, keepCall({ policy: safe.policy.address, generation: safe.generation, hash, publicKey }, free, until, signature), wallet, onStage); } catch (e) { if (i > 2 || !(e instanceof Reverted)) throw e; } // somebody took the place a moment ago
  }
}

/** signer: { by: 'phone', key, phrase } or { by: 'paper', words }  @param other the signature of the other approver, when both are needed: both sign for the same last moment */
async function prove(safe, action, subject, signer, days = 7, other = null) {
  const validUntil = other?.until || safe.now + days * DAY, typed = C.decisionTypedData(net.core, { safe: safe.address, policy: safe.policy.address, generation: safe.generation, action, subject, validUntil }), digest = hashTypedData(typed);
  if (signer.by === 'paper') return C.makeProof(safe.policy, validUntil, 'paper', await job('paperSign', { words: signer.words, digest }));
  if (signer.key.kind === 'okx') return C.makeProof(safe.policy, validUntil, 'phones', [await askOkx(signer.key.wallet, typed)]);
  return C.makeProof(safe.policy, validUntil, 'phones', [{ publicKey: signer.key.publicKey, signature: await signWith(safe.address, signer.key, digest, signer.phrase) }, ...(other ? [other] : [])]);
}
/** A signature confirmed by an owner's account can expire or be undone, so those are asked about once more just before sending. */
const again = async (safe, item) => (item.claims?.length ? (await settleAll(safe, [item], true))[0] : item);
/**
 * Approves one transaction. It also runs at once when the owners have signed and it is next in line; otherwise the approval is recorded.
 * Where both approvers are needed, the first one's signature is only kept for the other (`half`), and the second one's completes it.
 */
export async function approve(safe, item, signer, wallet, onStage) {
  onStage('signing');
  // The screen may be a moment old, and unlocking takes time. Whether it is this one's turn is asked before and after: a payment that
  // is already gone must not be approved again, and one whose turn it is must be sent and not only recorded.
  const turn = async () => { const n = await nonceNow(safe); if (item.tx.nonce < n) throw new Error('gone'); return item.tx.nonce === n; };
  await turn();
  let other = null;
  if (signer.by === 'phone' && isPair(safe.policy)) {
    const me = signer.key.publicKey, theirs = (list) => list.find((p) => p.publicKey !== me) || null, parts = await partsOf(safe, item.hash), mine = parts.find((p) => p.publicKey === me), half = (part) => ({ ran: false, half: true, part, item });
    other = theirs(parts);
    if (!other) {
      if (mine) return half(mine); // it went out before, and the answer was lost
      const until = untilFor(safe.now), signature = await signWith(safe.address, signer.key, yesTo(safe, item.hash, until), signer.phrase);
      await turn(); await stillOpen(safe, item.hash); other = theirs(await partsOf(safe, item.hash)); // the other one may have signed meanwhile: then this one completes it
      if (!other) return { ...(await keepPart(safe, item.hash, me, until, signature, wallet, onStage)), ...half({ publicKey: me, until, signature }) };
      onStage('signing');
    }
  }
  const proof = await prove(safe, 'transaction', item.hash, signer, 7, other), next = await turn();
  // The last owner may have signed a moment ago, on another device.
  if (next && !enough(safe, item)) item = await loadOne(safe, item.hash, item, true).catch(() => null) || item;
  if (next) item = await again(safe, item);
  const now = next && enough(safe, item);
  const data = now ? C.encode('execute', [safe.address, item.hash, proof, C.execCall(item.tx, packSignatures(item.signatures, safe.threshold))]) : C.encode('approve', [safe.address, [item.hash], proof]);
  return { ...(await deliver(net.core, data, wallet, onStage)), ran: now, both: !!other, item };
}
/** Blocks approval by phone. It does not stop a payment that fits a rule approved earlier: owners can send that without any approval. */
export async function refuse(safe, hash, signer, wallet, onStage) { onStage('signing'); return deliver(net.core, C.encode('refuse', [safe.address, hash, await prove(safe, 'refuse', hash, signer)]), wallet, onStage); }
export async function veto(safe, signer, wallet, onStage) { onStage('signing'); return deliver(net.core, C.encode('veto', [safe.address, await prove(safe, 'veto', C.vetoSubject(safe.state), signer, 1)]), wallet, onStage); }
/** Runs a transaction that needs no new approval: already approved, inside a rule, or turning protection on. */
export async function run(safe, item, wallet, onStage) { onStage('checking'); item = await again(safe, item); if (!enough(safe, item)) throw new Error('signature gone'); return deliver(safe.address, C.execCall(item.tx, packSignatures(item.signatures, safe.threshold)), wallet, onStage); }
/** true, false when X Layer would refuse it now, null when that is not known. */
export const canRunNow = async (safe, item) => (enough(safe, item) && isNext(safe, item) ? preflight(safe.address, C.execCall(item.tx, packSignatures(item.signatures, safe.threshold))).then(() => true, (e) => (e instanceof Reverted ? false : null)) : null);
/** A regular payment for this payee and currency, or this exact order: [amount, run, used, last day, period], null when there is none. */
const ruleOf = async (safe, id) => { const [r] = await readMany([[C.abi, net.core, 'rules', [id]]]); return r && r[0] > 0n && Number(r[3]) >= Math.floor(safe.now / 86400) ? r : null; };
export const payeeRule = (safe, token, to) => ruleOf(safe, C.ruleId.payee(safe.address, safe.generation, token || zeroAddress, to));
/**
 * Another number has to run before this one, so X Layer cannot be asked yet. Does it fit a regular payment as things stand? An approval
 * given now would pay it outside that budget, and the payee could get the money twice.
 */
export async function fitsLater(safe, item) {
  if (isNext(safe, item) || safe.exit.rulesFrozen) return false;
  const { actions, blocked } = explain(safe, item.tx), [a] = actions, one = !blocked && actions.length === 1 && a.kind === 'send';
  const ids = [C.ruleId.order(safe.address, safe.generation, item.tx), ...(one ? [C.ruleId.payee(safe.address, safe.generation, a.token.address || zeroAddress, a.to)] : [])];
  const [order, left] = await readMany(ids.map((id) => [C.abi, net.core, 'remaining', [id]]));
  return !blocked && ((order || 0n) > 0n || (one && (left || 0n) >= a.amount));
}
/** Does the Safe hold less than this pays out? Money coming in within the same transaction is not guessed at. */
export function poor(safe, { actions }) {
  if (actions.some((a) => a.kind === 'pull')) return false;
  const sum = new Map();
  for (const a of actions) if (a.kind === 'send') sum.set(a.token.address, (sum.get(a.token.address) || 0n) + a.amount);
  return [...sum].some(([token, n]) => { const have = token ? safe.holds[token] : safe.okb; return typeof have === 'bigint' && n > have; });
}

/** How this owner agrees: 'sign' with an ordinary key; 'account' signs too, and their account checks it, which only Safe 1.5.0 asks for; 'chain' approves on-chain. */
export const wayOf = (safe, owner) => { const k = safe.kinds[owner]; return !k ? 'sign' : k !== 'contract' && safe.version === '1.5.0' ? 'account' : 'chain'; };
/** One owner signature over typed data, proven before it is used. 'use chain' means: this wallet cannot do it, but the owner can still approve on-chain. */
async function ownerSays(safe, typed, wallet) {
  const hash = hashTypedData(typed), way = wayOf(safe, wallet.address), closed = (e) => e?.code === 4001;
  const answer = await wallet.signTyped(typed).catch((e) => { throw way === 'sign' || closed(e) ? e : new Error('use chain'); });
  const [ok] = way === 'sign' ? await ownerSignatures(hash, [{ signature: answer }], [wallet.address]) : [];
  if (ok) return ok.signature;
  // An account that took the upgrade may answer with its new key while its ordinary one still works.
  const signature = readAnswer(answer) && safe.version === '1.5.0' ? toOwnerSignature(wallet.address, hash, answer, await okxCode(wallet.address)) : null;
  if (signature && (await confirmed(safe, [{ hash, claims: contractClaims([{ signature }], [wallet.address]) }], true))[0].length) return signature;
  throw new Error(way !== 'sign' || readAnswer(answer) ? 'use chain' : 'bad owner signature');
}
/**
 * An owner agrees, by signing or by approving on-chain (see `wayOf`; `chain` asks for the latter). The signature then goes to Safe's service, for the others.
 * The service may not take it: it can be down, not know a new Safe yet, refuse an on-chain approval as a first signature, or find a
 * post-quantum signature too long.
 * Then `listed` is false, this device keeps the signature, and the page's own link carries it.
 * @param isNew does the service still have to hear about this payment?
 * @param known signatures the service may not have, for example those that came with a link. They are handed to it too.
 */
export async function ownerSign(safe, tx, wallet, isNew, onStage, known = [], chain = false) {
  if (!safe.owners.includes(wallet.address)) throw new Error('not owner');
  const hash = safeTxHash(safe.address, tx), onChain = chain || wayOf(safe, wallet.address) === 'chain';
  let signature;
  if (onChain) { await approveOnChain(safe, hash, wallet, onStage); signature = approvedSignature(wallet.address); } else signature = await ownerSays(safe, safeTxTypedData(safe.address, tx), wallet);
  onStage('sharing');
  const did = (job) => job.then(() => true, () => false), listed = await did(isNew ? propose(safe, tx, wallet.address, signature) : confirmTx(hash, signature)), others = known.filter((x) => x.owner !== wallet.address).map((x) => x.signature), left = [];
  if (listed) for (const x of others) if (!await did(confirmTx(hash, x))) left.push(x);
  if (!listed) left.push(...others);
  // An approval made on-chain is read from the chain, so only the payment itself has to be kept.
  // One that an account confirms is kept in any case, until the service is seen to list it: it may take the payment and drop what it cannot use.
  const own = onChain || (listed && !readContract(signature)) ? [] : [signature];
  if (!listed || left.length || own.length) remember(safe.address, tx, [...left, ...own]);
  return { hash, listed: listed || !isNew, signature: onChain ? undefined : signature };
}
export const newTx = (safe, calls, nonce) => plainTx({ ...C.batch(calls), nonce });
/** An empty transaction with the same number. Once it has run, nothing else with that number ever can. */
export const cancelCalls = (safe) => [{ to: safe.address, value: 0n, data: '0x' }];
export const cancelHash = (safe, nonce) => safeTxHash(safe.address, newTx(safe, cancelCalls(safe), nonce));

const erc20 = ({ address }, to, amount) => ({ to: address, data: `0xa9059cbb${to.slice(2).toLowerCase().padStart(64, '0')}${amount.toString(16).padStart(64, '0')}` });
/** What an ordinary account holds of a token, or of OKB. */
export const walletHolds = (token, account) => (token.address ? balanceIn(token.address, account) : rpc('eth_getBalance', [account, 'latest']).then(BigInt));
/** Money from the connected wallet into the Safe. The wallet shows its own confirmation and pays. */
export async function fund(safe, token, amount, wallet, onStage) {
  onStage('checking');
  const call = token.address ? { ...erc20(token, safe.address, amount), value: 0n } : { to: safe.address, data: '0x', value: amount }, ask = { from: wallet.address, to: call.to, data: call.data, value: toHex(call.value) };
  if (await walletHolds(token, wallet.address) < amount) throw new Error('wallet short');
  // OKB also pays the fee. When the fee is not known the wallet decides.
  const [gas, price, okb] = await Promise.all([rpc('eth_estimateGas', [ask]), rpc('eth_gasPrice'), rpc('eth_getBalance', [wallet.address, 'latest'])].map((x) => x.then(BigInt, () => null)));
  if (gas !== null && price !== null && okb !== null && okb < call.value + gas * price) throw new Error('wallet short');
  onStage('wallet');
  return settled(await wallet.send(call.to, call.data, ask.value), onStage);
}
/** @param token { address } of an ERC-20, or null for OKB */
export const paymentCalls = (rows, token) => rows.map((r) => (token ? erc20(token, r.to, r.amount) : { to: r.to, value: r.amount, data: '0x' }));
const lastDay = (date) => Math.floor(Date.UTC(...date.split('-').map((x, i) => (i === 1 ? x - 1 : +x))) / 864e5);
/** One payee gets a budget (the amount may vary below it); several get a standing order for exactly this batch. */
export function ruleCall(rows, token, period, until) {
  const p = C.PERIODS.indexOf(period), end = lastDay(until);
  if (rows.length === 1) return { to: net.core, data: C.encode('setPayee', [token?.address || zeroAddress, rows[0].to, rows[0].amount, p, end]) };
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
export async function publishKeys(safe, keys, wallet, onStage) {
  if (keys.key.kind !== 'passkey') onStage('signing');
  const { policy, enroll } = await proveKeys(safe.address, keys);
  await deliver(net.core, enroll, wallet, onStage);
  return policy;
}
/** The same for keys that were made and proven before. Nothing is paid when they are on X Layer already. */
export async function publishMade({ policy, enroll }, wallet, onStage) {
  onStage('checking');
  if (!await loadPolicy(policy)) await deliver(net.core, enroll, wallet, onStage);
}
/** Both keys sign that they belong to this Safe. What comes back holds no secret, so the words can be forgotten at once. */
export async function proveKeys(safe, { words, paper, key, phrase }) {
  const policy = C.makePolicy(net.core, { safe, threshold: 1, phones: [{ publicKey: key.publicKey }], paper }), digest = C.enrollDigest(net.core, policy);
  return { policy: policy.address, enroll: C.enrollCall(policy, await job('paperSign', { words, digest }), { [policy.phones[0].publicKey]: await signWith(safe, key, digest, phrase) }) };
}

// ------------------------------------------------------------------------------------------------------ a second approver
/** From the device's own small key it is less: enough for the new device to answer and for its first approvals. */
const SHARE = 40_000_000_000_000n, KEEP = 60_000_000_000_000n;
/** Where both must approve, keeping a first signature on X Layer costs about 0.00002 OKB, so the new device gets more. */
const shareOf = (both) => (both ? 2n * SHARE : SHARE);
/** Who can fill the new device's purse: the connected wallet, or else this device's own small key. */
export const whoPays = async (wallet, both) => { const [mine, here] = await Promise.all([wallet ? rpc('eth_getBalance', [wallet.address, 'latest']).then(BigInt) : 0n, purseBalance(rpc)]); return mine > PHONE_FEES + 10n ** 13n ? 'wallet' : here >= shareOf(both) + KEEP ? 'here' : ''; };
/** @param both must both devices approve each payment, or is either one enough? */
export const askSecond = async (both) => ({ key: newPurse().key, from: await blockNow(), paid: false, both: !!both });
/** Puts a little OKB on the key inside the code. The new device needs no wallet then. */
export async function payJoin({ key, both }, wallet, onStage) {
  const to = purseAddress(key);
  onStage('checking');
  if (BigInt(await rpc('eth_getBalance', [to, 'latest'])) >= shareOf(both) / 2n) return true;
  const by = await whoPays(wallet, both);
  if (by === 'here') { const hash = await sendTo(rpc, to, shareOf(both)); if (hash) return settled(hash, onStage); }
  if (!wallet) throw new Error('needs wallet');
  if (by !== 'wallet') throw new Error('wallet short');
  onStage('wallet');
  return settled(await wallet.send(to, '0x', toHex(PHONE_FEES)), onStage);
}
/** On the new device: its key signs for the key set with both. */
export async function joinSafe(safe, rec, phrase, pair) {
  if (!canAdd(safe.policy)) throw new Error('not one key');
  const both = withSecond(net.core, safe.policy, rec.publicKey, pair ? 2 : 1);
  return { policy: both.address, was: safe.policy.address, data: packKey(rec.publicKey, await signWith(safe.address, rec, C.enrollDigest(net.core, both), phrase)), sent: false };
}
export async function postJoin({ data }, key, onStage) {
  onStage('checking');
  const to = purseAddress(key);
  for await (const x of sentBy(rpc, to, (await blockNow()) - 90_000)) if (x.input?.toLowerCase() === data.toLowerCase()) return true; // it went out before, and the answer was lost
  onStage('sending');
  const hash = await postFrom(key, rpc, data);
  if (!hash) throw new Error('code empty');
  return settled(hash, onStage);
}
/** What the new device answered, checked here: the key, its signature, and the key set of both. Null while there is none. */
export async function findJoin(safe, { key, from, both: pair }) {
  for await (const x of sentBy(rpc, purseAddress(key), from)) {
    const k = readKey(x.input);
    if (!k || k.publicKey === safe.policy.phones[0].publicKey) continue;
    const both = withSecond(net.core, safe.policy, k.publicKey, pair ? 2 : 1);
    if (await job('phoneCheck', { ...k, digest: C.enrollDigest(net.core, both) })) return { ...k, policy: both.address, need: both.threshold };
  }
  return null;
}
/** The paper key and this device's key sign for the new key set, and it goes to X Layer. It counts only when the owners have signed the change. */
async function publishSet(safe, set, others, { words, key, phrase }, wallet, onStage) {
  onStage('signing');
  if ((await job('paperPublic', { words })).toLowerCase() !== safe.policy.paper.toLowerCase()) throw new Error('other paper');
  const digest = C.enrollDigest(net.core, set), proofs = { ...others, [key.publicKey]: await signWith(safe.address, key, digest, phrase) };
  await deliver(net.core, C.enrollCall(set, await job('paperSign', { words, digest }), proofs), wallet, onStage);
  return set.address;
}
export const publishBoth = (safe, found, signer, wallet, onStage) => publishSet(safe, withSecond(net.core, safe.policy, found.publicKey, found.need), { [found.publicKey]: found.signature }, signer, wallet, onStage);
export const publishOnly = (safe, signer, wallet, onStage) => publishSet(safe, withOnly(net.core, safe.policy, signer.key.publicKey), {}, signer, wallet, onStage);
/** Its address when it is on X Layer already, as it is when this key was alone before. Then nothing has to be signed or sent for it. */
export const onlyHere = async (safe, key) => { const set = withOnly(net.core, safe.policy, key.publicKey); return await loadPolicy(set.address) ? set.address : ''; };
export { canAdd, isPair };

/** The address a new Safe will have, worked out here. It comes from the first owner and a random number, so nobody can have used it. */
export function planSafe(owners, threshold) {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(32)));
  return { owners, threshold, salt, safe: N.safeAddress(owners[0], salt) };
}
/** What the computer gives a phone that makes the keys: 0.0002 OKB, for publishing them and for about 50 approvals. */
export const PHONE_FEES = 200_000_000_000_000n;
/** A plan whose keys a phone will make. The phone's fee purse is a key with no say over anything: a new one, or that of a plan given up. */
export const planForPhone = async (plan, key = newPurse().key) => ({ ...plan, policy: '', enroll: '0x', phone: { key, from: await blockNow(), paid: false } });
/** It may hold them already: after an answer that was lost, or from a plan given up. Publishing costs far less than half. */
export const phonePaid = async ({ phone }) => BigInt(await rpc('eth_getBalance', [purseAddress(phone.key), 'latest'])) >= PHONE_FEES / 2n;
export async function payPhone(draft, wallet, onStage) {
  const to = purseAddress(draft.phone.key);
  onStage('checking');
  if (await phonePaid(draft)) return true;
  const have = BigInt(await rpc('eth_getBalance', [wallet.address, 'latest']));
  if (have <= PHONE_FEES) throw new Error('wallet short');
  onStage('wallet');
  return settled(await wallet.send(to, '0x', toHex(PHONE_FEES)), onStage);
}
/** The first owner signs, and one transaction creates the Safe, adds the other owners, publishes the keys and turns Countersign on. */
export async function openSafe({ owners, threshold, salt, safe, policy, enroll }, wallet, onStage) {
  // 'done': it exists already, for example after a lost answer, so there is nothing to sign and nothing to pay. 'made': somebody saw the
  // transaction and created the empty Safe first. Only its first owner can do anything with it, so the opening just goes on.
  const look = async () => {
    const s = await loadSafe(safe);
    if (!s) return 'free';
    if (s.on && s.policy.address === policy) return 'done';
    if (!s.on && s.nonce === 0n && s.threshold === 1 && s.owners.join() === owners[0] && s.guard === zeroAddress && !s.modules.length) return 'made';
    throw new Error('taken');
  };
  onStage('checking');
  let now = await look();
  if (now === 'done') return;
  const tx = N.setupTx({ core: net.core, handler: net.handler, safe, policy, owners, threshold });
  onStage('owner');
  const [ok] = await ownerSignatures(safeTxHash(safe, tx), [{ signature: await wallet.signTyped(safeTxTypedData(safe, tx)) }], [owners[0]]);
  if (!ok) throw new Error('bad owner signature');
  const send = () => { const { to, data } = N.openCall({ core: net.core, first: owners[0], salt, safe, enroll, tx, signature: ok.signature, made: now === 'made' }); return deliver(to, data, wallet, onStage); };
  try { await send(); } catch (e) {
    if (!(e instanceof Reverted)) throw e;
    const was = now; now = await look();
    if (now !== 'done') { if (now === was) throw e; await send(); }
  }
  for (let i = 0; i < 8; i++) { if (await look().catch(() => '') === 'done') return; await new Promise((r) => setTimeout(r, 1500)); }
  throw new Error('unconfirmed');
}
export const installCalls = (safe, policy) => C.installCalls(net.core, net.handler, safe.address, policy, safe.version);
export const changeKeysCall = (policy) => [{ to: net.core, data: C.encode('configure', [policy]) }];
export const stopCall = (a, rule) => C.stopCall(net.core, a, rule);
export const removeCalls = (safe) => C.removeCalls(safe.address, safe.version);
/** For owners who prefer Safe's own Transaction Builder: a file it can import. */
export const builderFile = (calls, name) => JSON.stringify({ version: '1.0', chainId: '196', createdAt: Date.now(), meta: { name }, transactions: calls.map((c) => ({ to: c.to, value: String(c.value || 0n), data: c.data, contractMethod: null, contractInputsValues: null })) }, null, 1);

const exitTyped = (safe, newPolicy, deadline) => C.escapeTypedData(net.core, { safe: safe.address, newPolicy, since: safe.exit.since, deadline });
/** Keeps only real signatures of current owners from a link that anyone could have written. */
export async function checkExit(safe, newPolicy, deadline, list) { const hash = hashTypedData(exitTyped(safe, newPolicy, deadline)); return (await settleAll(safe, [{ hash, signatures: await ownerSignatures(hash, list, safe.owners), claims: contractClaims(list, safe.owners) }]))[0].signatures; }
export async function signExit(shown, newPolicy, deadline, wallet, onStage, chain = false) {
  // A payment approved a moment ago starts the exit's count again, so the signature is made over what the chain says now.
  const safe = (await loadSafe(shown.address)) || shown, { since } = safe.exit;
  if (!safe.owners.includes(wallet.address)) throw new Error('not owner');
  const typed = exitTyped(safe, newPolicy, deadline);
  if (!chain && wayOf(safe, wallet.address) !== 'chain') return { since, signed: { owner: wallet.address, signature: await ownerSays(safe, typed, wallet) } };
  await approveOnChain(safe, hashTypedData(typed), wallet, onStage);
  return { since, signed: { owner: wallet.address, signature: approvedSignature(wallet.address) } };
}
export const queueExit = (safe, newPolicy, deadline, signatures, wallet, onStage) => deliver(net.core, C.encode('queueEscape', [safe.address, newPolicy, deadline, packSignatures([...signatures].sort((a, b) => (BigInt(a.owner) < BigInt(b.owner) ? -1 : 1)), safe.threshold)]), wallet, onStage);
