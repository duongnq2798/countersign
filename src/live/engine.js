// The mainnet demo, seen from the visitor's browser. All keys are made and used here. The relay gets public keys and
// signatures, pays the fee and answers with a transaction hash; everything shown afterwards is read from X Layer itself.
import { bytesToHex, concat, encodeEventTopics, getAddress, hexToBytes, pad, size, slice, toHex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import * as C from '../../core/countersign.js';
import * as L from '../../core/live.js';
import { safeTxHash } from '../../core/safe-tx.js';

const pause = (ms) => new Promise((r) => setTimeout(r, ms)), random = (n) => crypto.getRandomValues(new Uint8Array(n));
const signAll = async (owners, hash) => L.joined(await Promise.all(owners.map(async (o) => ({ signature: await o.account.sign({ hash }) }))));
export class Slow extends Error {}

/** Waits for a transaction and reads what it did. X Layer answers from several machines, so one may not know it yet. */
export async function outcome(rpc, tx, within = 90_000) {
  const end = Date.now() + within;
  for (let i = 0; Date.now() < end; i++) {
    const r = await rpc('eth_getTransactionReceipt', [tx]).catch(() => null);
    if (r) return { tx, ok: r.status === '0x1', gas: Number(r.gasUsed), fee: BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice), block: r.blockNumber };
    await pause(i < 10 ? 500 : 1500);
  }
  throw new Slow('no receipt yet');
}
/** The newest transaction in which Countersign reported `event` for this Safe. The node searches 100 blocks at most. */
async function found(rpc, core, event, safe) {
  for (let i = 0; i < 6; i++) {
    const head = BigInt(await rpc('eth_blockNumber')), logs = await rpc('eth_getLogs', [{ address: core, topics: [encodeEventTopics({ abi: C.abi, eventName: event })[0], pad(safe.toLowerCase())], fromBlock: toHex(head > 99n ? head - 99n : 0n), toBlock: 'latest' }]).catch(() => []);
    if (logs.length) return logs.at(-1).transactionHash;
    await pause(1500);
  }
  return null;
}
/** Asked at the block of the receipt: a machine that is a moment behind says so instead of giving the old amount. */
const balance = async (rpc, a, block = 'latest') => BigInt(await rpc('eth_getBalance', [a, block]));
/** Safe's own counter: 1 after setup, 2 once the approved payment has run. */
export const count = async (rpc, safe) => BigInt(await rpc('eth_call', [{ to: safe, data: '0xaffed0e0' }, 'latest']));

/**
 * @param rpc (method, params) => result; a refused call throws an error with `reason`
 * @param ask (body) => the relay's answer; throws an error whose message is the relay's word for it
 * @param pq { create(seeds), signMl(digest), signSlh(digest) }
 */
export async function makeRun({ rpc, ask, pq, core, handler, payer }) {
  const owners = [generatePrivateKey(), generatePrivateKey()].map((key) => ({ key, account: privateKeyToAccount(key) })).sort((a, b) => (BigInt(a.account.address) < BigInt(b.account.address) ? -1 : 1));
  const thief = privateKeyToAccount(generatePrivateKey()).address, seed = random(32), salt = bytesToHex(random(32)), names = owners.map((o) => o.account.address);
  const [pub, made] = await Promise.all([pq.create({ ml: seed, slh: random(48) }), rpc('eth_call', [L.createCall(names, salt), 'latest'])]);
  const safe = getAddress(`0x${made.slice(-40)}`), policy = L.policyFor(core, safe, pub.ml, pub.slh), digest = C.enrollDigest(core, policy);
  const request = {
    do: 'open', safe, owners: names, salt, phone: pub.ml, paper: pub.slh, phoneProof: await pq.signMl(digest), paperProof: await pq.signSlh(digest),
    signatures: await signAll(owners, safeTxHash(safe, L.installTx(core, handler, safe, policy.address))),
  };
  const payment = L.paymentTx(payer), paymentSignatures = await signAll(owners, safeTxHash(safe, payment));
  return {
    safe, thief, payer, key: pub.ml, policy: policy.address, owners: owners.map((o) => ({ key: o.key, address: o.account.address })),
    /** Creates and protects the Safe, all in one transaction. Asking twice cannot make two. */
    async open() {
      const { tx } = await ask(request), hash = tx || (await found(rpc, core, 'Protected', safe));
      // The relay answers without a transaction only after reading on-chain that this Safe is protected with these keys.
      if (!hash) return { tx: null, ok: true, left: await balance(rpc, safe) };
      const r = await outcome(rpc, hash);
      if (!r.ok) throw new Error('net');
      return { ...r, left: await balance(rpc, safe, r.block) };
    },
    /** Sends a real transaction with two real owner signatures. `reason` is read by running it again at that same block. */
    async steal(kind) {
      const tx = L.theftTx(kind, { safe, thief }), signatures = await signAll(owners, safeTxHash(safe, tx)), sent = await ask({ do: 'steal', kind, safe, thief, signatures });
      const r = await outcome(rpc, sent.tx), again = [{ from: payer, to: safe, data: C.execCall(tx, signatures) }, r.block];
      const reason = r.ok ? '' : await rpc('eth_call', again).then(() => '', (e) => e.reason || '');
      return { ...r, kind, reason, left: await balance(rpc, safe, r.block) };
    },
    approve: () => approve({ rpc, ask, core, safe, payer, policy, sign: pq.signMl, signatures: paymentSignatures }),
    /** What a real phone needs to approve this one payment. The demo's approval key goes with it: in the app it never leaves the phone. */
    ticket: () => toTicket({ safe, payer, paper: pub.slh, seed: bytesToHex(seed), signatures: paymentSignatures }),
    /** Null until the payment has run, whoever approved it. */
    async approved() {
      if ((await count(rpc, safe)) < 2n) return null;
      const hash = await found(rpc, core, 'Countersigned', safe);
      if (hash) { const r = await outcome(rpc, hash); return { ...r, left: await balance(rpc, safe, r.block) }; }
      return { tx: null, ok: true, left: await balance(rpc, safe) };
    },
  };
}

async function approve({ rpc, ask, core, safe, payer, policy, sign, signatures }) {
  const now = Number((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp), validUntil = now + 900, hash = safeTxHash(safe, L.paymentTx(payer)), at = performance.now();
  const signature = await sign(C.decisionDigest(core, { safe, policy: policy.address, action: 'transaction', subject: hash, validUntil })), ms = Math.round(performance.now() - at);
  const { tx } = await ask({ do: 'pay', safe, signatures, proof: C.makeProof(policy, validUntil, 'phones', [{ publicKey: policy.phones[0].publicKey, signature }]) });
  const r = await outcome(rpc, tx);
  if (!r.ok) throw new Error('net');
  return { ...r, ms, bytes: size(signature), left: await balance(rpc, safe, r.block) };
}

// ------------------------------------------------------------------------------------------------- the visitor's own phone
const b64 = { to: (h) => btoa(String.fromCharCode(...hexToBytes(h))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''), from: (s) => bytesToHex(Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))) };
const toTicket = (x) => b64.to(concat([x.safe, x.payer, x.paper, x.seed, x.signatures]));
export function readTicket(s) {
  try {
    const h = b64.from(s);
    return size(h) === 234 ? { safe: getAddress(slice(h, 0, 20)), payer: getAddress(slice(h, 20, 40)), paper: slice(h, 40, 72), seed: slice(h, 72, 104), signatures: slice(h, 104) } : null;
  } catch { return null; }
}
/** The phone's side: the key comes from the ticket, and what is shown is what gets signed. */
export async function openTicket({ rpc, ask, pq, core }, ticket) {
  const pub = await pq.create({ ml: hexToBytes(ticket.seed), slh: random(48) }), policy = L.policyFor(core, ticket.safe, pub.ml, ticket.paper);
  return { safe: ticket.safe, payer: ticket.payer, amount: L.LOAN, done: async () => (await count(rpc, ticket.safe)) > 1n, approve: () => approve({ rpc, ask, core, policy, sign: pq.signMl, ...ticket }) };
}
