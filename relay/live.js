// Pays X Layer's fee for the mainnet demo, so that a visitor needs no wallet. It holds a little OKB and nothing else.
// - It sends three kinds of transaction only, all built here (core/live.js): open a demo Safe, try to rob it, pay from it.
//   An approved payment can only go back to the wallet that lent the money.
// - It never sees a private key. Owner and approval keys stay in the visitor's browser; signatures arrive.
// - It keeps no record of anyone. Limits are read from the chain (how many transactions this wallet sent in the last hour
//   and day), so they hold however many copies of this program run. The per-visitor limit is only a courtesy in memory.
// - A theft is sent whether or not it is about to succeed. Only one with bad owner signatures is turned away.
import { decodeErrorResult, decodeFunctionResult, encodeFunctionData, getAddress, isHex, keccak256, parseAbi, size, toHex, zeroAddress } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import * as C from '../core/countersign.js';
import * as L from '../core/live.js';
import { safeTxHash } from '../core/safe-tx.js';

/** Two public nodes run by OKX, asked in turn when one is silent or overloaded. The same signed transaction may reach both: it has one number, so it runs once. */
const NODES = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'], pause = (ms) => new Promise((r) => setTimeout(r, ms));
export const LIMITS = { hour: 240, day: 600, visitor: 6, visitorAll: 40, gasPrice: 500_000_000n, reserve: 300_000_000_000_000n };
const GAS = { open: 2_500_000n, steal: 250_000n, pay: 500_000n };
/** A refusal the visitor should see. `why` is a word the page translates. */
class No extends Error { constructor(why, status = 400) { super(why); this.why = why; this.status = status; } }
class Reverted extends Error { constructor(data) { super('reverted'); this.data = data; } }

const chainRpc = (...urls) => async (method, params = []) => {
  let last;
  for (let i = 0; i < 4; i++) {
    let d;
    try {
      const r = await fetch(urls[i % urls.length], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(6000) });
      if (r.ok) d = await r.json(); else last = `HTTP ${r.status}`;
    } catch (e) { last = e.message; }
    if (d && 'result' in d) return d.result;
    if (d?.error) {
      last = String(d.error.message);
      if (d.error.data || d.error.code === 3 || /revert/i.test(last)) throw new Reverted(d.error.data);
      if (method === 'eth_sendRawTransaction') throw new Error(last);
    }
    await pause(300 * 2 ** i);
  }
  throw new No('net', 503);
};
const reason = (data) => { try { return decodeErrorResult({ abi: C.abi, data }).errorName; } catch { return ''; } };
const hex = (v, bytes) => { if (!isHex(v) || size(v) !== bytes || v.length !== 2 + bytes * 2) throw new No('bad'); return v.toLowerCase(); };
const address = (v) => { const a = getAddress(hex(v, 20)); if (BigInt(a) < 0x10000n) throw new No('bad'); return a; };
const safeAbi = parseAbi(['function nonce() view returns (uint256)']);

/** @returns a function from Request to Response. Without a key it only says that the demo is off. */
export function makeLive({ key, rpc = chainRpc(...NODES), core = L.CORE, handler = L.HANDLER, limits = LIMITS, now = () => Date.now() }) {
  const me = isHex(key) && size(key) === 32 ? privateKeyToAccount(key) : null, seen = new Map();
  const read = async (to, abi, functionName, args = []) => decodeFunctionResult({ abi, functionName, data: await rpc('eth_call', [{ to, data: encodeFunctionData({ abi, functionName, args }) }, 'latest']) });

  function visit(ip, kind) {
    const t = now(), hour = 3600e3;
    if (seen.size > 5000) for (const [k, v] of seen) if (t - v.at > hour) seen.delete(k);
    if (seen.size > 20000) seen.clear();
    const v = seen.get(ip), mine = v && t - v.at < hour ? v : { at: t, all: 0, open: 0 };
    mine.all++; if (kind === 'open') mine.open++;
    seen.set(ip, mine);
    if (mine.all > limits.visitorAll || mine.open > limits.visitor) throw new No('visitor', 429);
  }
  /** What the wallet can still do, from the chain alone. X Layer makes about one block a second. */
  async function budget() {
    const head = BigInt(await rpc('eth_blockNumber')), sent = async (tag) => Number(BigInt(await rpc('eth_getTransactionCount', [me.address, tag])));
    const back = (n) => toHex(head > n ? head - n : 0n);
    const [all, hour, day, balance, price] = await Promise.all([sent('pending'), sent(back(3600n)), sent(back(86400n)), rpc('eth_getBalance', [me.address, 'latest']).then(BigInt), rpc('eth_gasPrice').then(BigInt)]);
    const why = balance < limits.reserve ? 'empty' : price > limits.gasPrice ? 'price' : all - hour >= limits.hour || all - day >= limits.day ? 'busy' : '';
    return { why, price: (price * 5n) / 4n, hour, day };
  }

  let line = Promise.resolve();
  /** One at a time from this program; other copies share the wallet, so a taken number is simply tried again with the next. */
  const send = (call, gas, { price: gasPrice, hour, day }) => {
    const job = line.then(async () => {
      for (let i = 0; ; i++) {
        const nonce = Number(BigInt(await rpc('eth_getTransactionCount', [me.address, 'pending'])));
        // Checked again here, where the number is taken: many requests at once all saw the same old count, but no two
        // transactions can share a number, whichever copy of this program sends them.
        if (nonce - hour >= limits.hour || nonce - day >= limits.day) throw new No('busy', 503);
        const raw = await me.signTransaction({ chainId: 196, type: 'legacy', nonce, to: call.to, data: call.data, value: call.value || 0n, gas, gasPrice }), hash = keccak256(raw);
        try { return (await rpc('eth_sendRawTransaction', [raw])) || hash; } catch (e) {
          if (/already known/i.test(e.message) || (await rpc('eth_getTransactionByHash', [hash]).catch(() => null))) return hash;
          if (i > 5 || !/nonce|underpriced|replacement/i.test(e.message)) throw new No('net', 503);
          await pause(500 + Math.floor(Math.random() * 500));
        }
      }
    });
    line = job.catch(() => {});
    return job;
  };
  const estimate = async (call, cap) => {
    let est;
    try { est = BigInt(await rpc('eth_estimateGas', [{ from: me.address, to: call.to, data: call.data, value: toHex(call.value || 0n) }])); } catch (e) { if (e instanceof Reverted) throw new No('bad'); throw e; }
    const gas = (est * 6n) / 5n;
    if (gas > cap) throw new No('bad');
    return gas;
  };
  /** The contract's own record of a Safe. Only a genuine Safe can have one. */
  const standing = async (safe) => {
    const [[policy, generation, since], nonce, block] = await Promise.all([read(core, C.abi, 'state', [safe]), read(safe, safeAbi, 'nonce').catch((e) => { if (e instanceof No) throw e; return null; }), rpc('eth_getBlockByNumber', ['latest', false])]);
    return { policy, on: policy !== zeroAddress && generation === 0, nonce, fresh: Number(BigInt(block.timestamp)) - since <= L.SESSION };
  };
  const session = async (safe) => {
    const s = await standing(safe);
    if (!s.on || s.nonce === null) throw new No('bad');
    if (s.nonce > 1n) throw new No('done', 409);
    if (!s.fresh) throw new No('late', 410);
    return s;
  };

  const actions = {
    async open(b) {
      const owners = (Array.isArray(b.owners) && b.owners.length === 2 ? b.owners : []).map(address);
      if (new Set(owners).size !== 2) throw new No('bad');
      const x = { core, handler, owners, salt: hex(b.salt, 32), phone: hex(b.phone, 1952), paper: hex(b.paper, 32), phoneProof: hex(b.phoneProof, 3309), paperProof: hex(b.paperProof, 7856), signatures: hex(b.signatures, 130) };
      const safe = address(b.safe), made = L.createCall(owners, x.salt);
      // A repeated request after a lost answer: the Safe is there already, so there is nothing to pay for.
      const before = await standing(safe);
      if (before.on && before.policy === L.policyFor(core, safe, x.phone, x.paper).address) return { tx: null };
      const planned = await rpc('eth_call', [made, 'latest']).catch((e) => { if (e instanceof Reverted) throw new No('bad'); throw e; });
      if (getAddress(`0x${planned.slice(-40)}`) !== safe) throw new No('bad');
      return { call: L.openCall({ ...x, safe }), cap: GAS.open };
    },
    async steal(b) {
      const safe = address(b.safe), thief = address(b.thief), signatures = hex(b.signatures, 130);
      if (!L.THEFTS.includes(b.kind)) throw new No('bad');
      await session(safe);
      const call = { to: safe, data: C.execCall(L.theftTx(b.kind, { safe, thief }), signatures) };
      const answer = await rpc('eth_call', [{ from: me.address, ...call }, 'latest']).then(() => 'accepted', (e) => { if (e instanceof Reverted) return reason(e.data); throw e; });
      if (answer !== 'accepted' && answer !== 'PostQuantumApprovalRequired') throw new No('bad');
      return { call, gas: GAS.steal };
    },
    async pay(b) {
      const safe = address(b.safe), signatures = hex(b.signatures, 130), proof = hex(b.proof, 7 + 3309), tx = L.paymentTx(me.address);
      await session(safe);
      return { call: { to: core, data: C.encode('execute', [safe, safeTxHash(safe, tx), proof, C.execCall(tx, signatures)]) }, cap: GAS.pay };
    },
  };

  const say = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  return async (request) => {
    try {
      if (!me) return say(200, { ready: false, why: 'off' });
      if (request.method === 'GET') { const { why } = await budget(); return say(200, { ready: !why, why, payer: me.address }); }
      if (request.method !== 'POST' || !/^application\/json/i.test(request.headers.get('content-type') || '')) throw new No('bad', 405);
      const raw = await request.text();
      if (raw.length > 40000) throw new No('bad', 413);
      let b; try { b = JSON.parse(raw); } catch { throw new No('bad'); }
      if (!b || typeof b !== 'object' || typeof b.do !== 'string' || !Object.hasOwn(actions, b.do)) throw new No('bad');
      visit(request.headers.get('x-real-ip') || 'unknown', b.do);
      const left = await budget();
      if (left.why) throw new No(left.why, 503);
      const plan = await actions[b.do](b);
      if (!plan.call) return say(200, plan);
      return say(200, { tx: await send(plan.call, plan.gas || (await estimate(plan.call, plan.cap)), left) });
    } catch (e) {
      if (!(e instanceof No)) console.error('demo relay:', e?.name); // never the request, never an address
      return say(e instanceof No ? e.status : 500, { error: e instanceof No ? e.why : 'net' });
    }
  };
}
export { chainRpc };
