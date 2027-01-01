// The mainnet demo, seen from the visitor's browser. All keys are made and used here. The relay gets public keys and
// signatures, pays the fee and answers with a transaction hash; everything shown afterwards is read from X Layer itself.
// Two ways to run it. makeRun: one page makes every key. makeFar with openLock: the computer shows a code with the two stolen
// owner keys, and the phone that scans it makes the approval key. Those two never talk to each other; each of them watches X Layer.
import { bytesToHex, concat, decodeFunctionResult, encodeEventTopics, getAddress, hexToBytes, keccak256, pad, size, slice, toHex, zeroAddress } from 'viem';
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

/** The contract's own record of a Safe. Null when no keys protect it. */
const standing = async (rpc, core, safe) => {
  const [policy, generation] = decodeFunctionResult({ abi: C.abi, functionName: 'state', data: await rpc('eth_call', [{ to: core, data: C.encode('state', [safe]) }, 'latest']) });
  return policy !== zeroAddress && generation === 0 ? policy : null;
};
const inOrder = (keys) => keys.map((key) => ({ key, account: privateKeyToAccount(key) })).sort((a, b) => (BigInt(a.account.address) < BigInt(b.account.address) ? -1 : 1));
/** What the relay needs to create and protect a Safe. Public keys and signatures only. */
async function openRequest({ pq, core, handler, owners, salt, safe, pub, policy }) {
  const digest = C.enrollDigest(core, policy);
  return {
    do: 'open', safe, owners: owners.map((o) => o.account.address), salt, phone: pub.ml, paper: pub.slh, phoneProof: await pq.signMl(digest), paperProof: await pq.signSlh(digest),
    signatures: await signAll(owners, safeTxHash(safe, L.installTx(core, handler, safe, policy.address))),
  };
}
/** Only this answer is the lock's. A theft can also fail because the payment ran in the same moment and used up its number; that says nothing about the lock. */
export const locked = (x) => x?.ok === false && x.reason === 'PostQuantumApprovalRequired';
/** Why a failed call failed: it is run again at that same block. Empty when X Layer does not say. */
const reasonAt = (rpc, call, block) => rpc('eth_call', [call, block]).then(() => '', (e) => e.reason || '');
/** What both stories share once the Safe is there: robbing it with two real owner keys, and seeing that it has paid. */
const robbery = ({ rpc, ask, core, owners, safe, thief, payer }) => ({
  safe, thief, payer, owners: owners.map((o) => ({ key: o.key, address: o.account.address })),
  /** Sends a real transaction with two real owner signatures. `sent` is told its hash at once, before X Layer has answered. */
  async steal(kind, sent = () => {}) {
    const { tx } = await ask({ do: 'steal', kind, safe, thief, signatures: await signAll(owners, safeTxHash(safe, L.theftTx(kind, { safe, thief }))) });
    sent(tx);
    return this.read(kind, tx);
  },
  /** What a theft that was sent has come to, and why. */
  async read(kind, tx, within) {
    const r = await outcome(rpc, tx, within), call = L.theftTx(kind, { safe, thief });
    const reason = r.ok ? '' : await reasonAt(rpc, { from: payer, to: safe, data: C.execCall(call, await signAll(owners, safeTxHash(safe, call))) }, r.block);
    return { ...r, kind, reason, left: await balance(rpc, safe, r.block) };
  },
  /** Null until the payment has run, whoever approved it. */
  async approved() {
    if ((await count(rpc, safe)) < 2n) return null;
    const hash = await found(rpc, core, 'Countersigned', safe);
    if (hash) { const r = await outcome(rpc, hash); return { ...r, left: await balance(rpc, safe, r.block) }; }
    return { tx: null, ok: true, left: await balance(rpc, safe) };
  },
});

/**
 * @param rpc (method, params) => result; a refused call throws an error with `reason`
 * @param ask (body) => the relay's answer; throws an error whose message is the relay's word for it
 * @param pq { create(seeds), signMl(digest), signSlh(digest) }
 */
export async function makeRun({ rpc, ask, pq, core, handler, payer }) {
  const owners = inOrder([generatePrivateKey(), generatePrivateKey()]);
  const thief = privateKeyToAccount(generatePrivateKey()).address, salt = bytesToHex(random(32)), names = owners.map((o) => o.account.address);
  const [pub, made] = await Promise.all([pq.create({ ml: random(32), slh: random(48) }), rpc('eth_call', [L.createCall(names, salt), 'latest'])]);
  const safe = getAddress(`0x${made.slice(-40)}`), policy = L.policyFor(core, safe, pub.ml, pub.slh), request = await openRequest({ pq, core, handler, owners, salt, safe, pub, policy });
  const payment = L.paymentTx(payer), paymentSignatures = await signAll(owners, safeTxHash(safe, payment));
  return {
    ...robbery({ rpc, ask, core, owners, safe, thief, payer }), key: pub.ml, policy: policy.address,
    /** Creates and protects the Safe, all in one transaction. Asking twice cannot make two. */
    async open() {
      const { tx } = await ask(request), hash = tx || (await found(rpc, core, 'Protected', safe));
      // The relay answers without a transaction only after reading on-chain that this Safe is protected with these keys.
      if (!hash) return { tx: null, ok: true, left: await balance(rpc, safe) };
      const r = await outcome(rpc, hash);
      if (!r.ok) throw new Error('net');
      return { ...r, left: await balance(rpc, safe, r.block) };
    },
    approve: () => approve({ rpc, ask, core, safe, payer, policy, sign: pq.signMl, signatures: paymentSignatures }),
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

const b64 = { to: (h) => btoa(String.fromCharCode(...hexToBytes(h))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''), from: (s) => bytesToHex(Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))) };

// ------------------------------------------------------------------------------- the visitor's own phone makes the approval key
/** The code on the computer's screen: 32 random bytes, and who pays. Both sides make the same owner keys, salt and Safe from it. No approval key is in it, because none exists yet. */
export const newCode = (payer) => b64.to(concat([bytesToHex(random(32)), payer]));
export function readCode(s) {
  try {
    const h = b64.from(s), root = slice(h, 0, 32), make = (i) => keccak256(concat([root, toHex(i, { size: 1 })]));
    if (size(h) !== 52) return null;
    const owners = inOrder([make(1), make(2)]), salt = make(3);
    return { payer: getAddress(slice(h, 32)), owners, salt, safe: L.safeAddress(owners.map((o) => o.account.address), salt), thief: privateKeyToAccount(make(4)).address };
  } catch { return null; }
}

/** The computer's side: it holds the two stolen owner keys and waits for X Layer to say that the Safe is protected. */
export function makeFar({ rpc, ask, core, code }) {
  const it = readCode(code), { safe } = it;
  return {
    ...robbery({ rpc, ask, core, ...it }), code,
    /** Null until the Safe is protected. Then what the page needs to draw it; `key` is the phone's public key, read from X Layer. */
    async ready() {
      const policy = await standing(rpc, core, safe);
      if (!policy) return null;
      const [bytes, left, used] = await Promise.all([rpc('eth_getCode', [policy, 'latest']), balance(rpc, safe), count(rpc, safe)]), keys = C.readPolicy(core, policy, bytes);
      // A machine that is a moment behind may not have the keys yet. Then nothing is said, and the next question tells.
      return keys && { key: keys.phones[0].publicKey, policy, left, paid: used > 1n };
    },
    /** One question, asked often: true once the payment has run. */
    paid: async () => (await count(rpc, safe)) > 1n,
    left: () => balance(rpc, safe),
    /** The transaction that opened the Safe, for the list. Null when it is too long ago to find. */
    async opening() { const hash = await found(rpc, core, 'Protected', safe); return hash && outcome(rpc, hash); },
  };
}

/**
 * The phone's side. It gets the two owner keys from the code, because in this story they are stolen. The approval key it makes itself.
 * @param seeds { ml, slh } as hex, made on this phone. They go to the worker that signs and nowhere else.
 */
export function openLock({ rpc, ask, pq, core, handler, code }) {
  const it = readCode(code), { safe, payer, owners, salt } = it; let made = null, request = null;
  return {
    safe, payer, amount: L.LOAN,
    async use(seeds) { const pub = await pq.create({ ml: hexToBytes(seeds.ml), slh: hexToBytes(seeds.slh) }); made = { pub, policy: L.policyFor(core, safe, pub.ml, pub.slh) }; request = null; },
    /** What X Layer says: 'none' while no key protects the Safe, 'mine', 'other' when another phone was there first, 'paid'. */
    async look() {
      const policy = await standing(rpc, core, safe);
      if (!policy) return 'none';
      if ((await count(rpc, safe)) > 1n) return 'paid';
      return made && policy === made.policy.address ? 'mine' : 'other';
    },
    async open() {
      request ||= await openRequest({ pq, core, handler, owners, salt, safe, ...made });
      const { tx } = await ask(request), r = tx && (await outcome(rpc, tx));
      if (r && !r.ok) throw new Error('net');
      return r || null;
    },
    async approve() { return approve({ rpc, ask, core, safe, payer, policy: made.policy, sign: pq.signMl, signatures: await signAll(owners, safeTxHash(safe, L.paymentTx(payer))) }); },
    thefts: (from) => thefts({ rpc, safe, payer, from }),
  };
}
export const newSeeds = () => ({ ml: bytesToHex(random(32)), slh: bytesToHex(random(48)) });

/**
 * Finds a theft of this Safe that the lock refused. A failed transaction leaves no event, so this watches how many transactions the demo wallet
 * has sent, and looks into every block where that number changed, oldest first. A phone that slept goes on where it stopped, a few blocks at a time.
 * Each question names its block: a machine that is behind gives an error, not an old number. Then nothing counts as searched.
 * @param from the block the Safe was opened in  @returns a function to call again and again; it gives the hash, or null
 */
export function thefts({ rpc, safe, payer, from }) {
  let seen = null, later = []; // `seen`: all is searched up to this block. `later`: blocks asked about already, so that the next search starts closer
  const sent = async (block) => { const n = Number(BigInt(await rpc('eth_getTransactionCount', [payer, toHex(block)]))); later.push({ at: block, n }); return n; };
  const is = (x, y) => x?.toLowerCase() === y.toLowerCase();
  return async () => {
    const head = BigInt(await rpc('eth_blockNumber')); if (!seen) { const at = from ? BigInt(from) : head > 300n ? head - 300n : 0n; seen = { at, n: await sent(at) }; }
    if (head <= seen.at) return null;
    const n = await sent(head);
    for (let i = 0; i < 3 && n > seen.n; i++) {
      let lo = seen.at, hi = head; // the next one was sent after `lo`, and not later than `hi`
      for (const x of later) if (x.n > seen.n) { if (x.at < hi) hi = x.at; } else if (x.at > lo) lo = x.at;
      while (hi - lo > 1n) { const mid = (lo + hi) / 2n; if ((await sent(mid)) > seen.n) hi = mid; else lo = mid; }
      const block = await rpc('eth_getBlockByNumber', [toHex(hi), true]); if (!block?.transactions) throw new Error('no block yet');
      const own = block.transactions.filter((x) => is(x.from, payer)); if (!own.length) { seen = null; later = []; throw new Error('the numbers do not fit together'); } // start over
      for (const x of own) {
        if (!is(x.to, safe)) continue;
        const r = await outcome(rpc, x.hash), reason = r.ok ? '' : await reasonAt(rpc, { from: payer, to: safe, data: x.input }, r.block);
        if (locked({ ...r, reason })) return x.hash;
        if (!r.ok && !reason) throw new Error('no reason yet');
      }
      const all = later.find((x) => x.at === hi)?.n ?? (await sent(hi)); // one block can hold several
      seen = { at: hi, n: all }; later = later.filter((x) => x.at > hi);
    }
    if (n === seen.n) { const back = head - 3n; if (back > seen.at) seen = { at: back, n }; later = []; } // a few blocks of overlap, in case the newest number came from a machine that is behind
    return null;
  };
}

// ------------------------------------------------------------------------------------------------- older codes
// They carried the demo's approval key. Nothing makes them any more; one that is still around opens as before.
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
