// Countersign alerts: a small Cloudflare Worker that tells a team on Telegram when a payment waits for approval or when
// someone tries to remove protection. It holds no keys and can approve nothing. If it stops, payments still work; people
// just hear about things later. It stores only: which chat follows which Safe, which alerts were sent, and the last block read.
import { decodeEventLog, encodeFunctionData, decodeFunctionResult, getAddress, isAddress, parseAbi, toEventSelector, zeroAddress } from 'viem';
import { abi, namer, readDecision } from '../core/countersign.js';
import { describe } from '../core/decode.js';
import { pending } from '../core/safe-service.js';
import { words } from './words.js';

const STEP = 100, STEPS = 10, LAG = 3, SAFES_PER_RUN = 12, PER_CHAT = 10;
const EVENTS = ['EscapeQueued', 'Vetoed', 'Left', 'Protected'];
const topics = abi.filter((x) => x.type === 'event' && EVENTS.includes(x.name)).map((x) => toEventSelector(x));
const safeAbi = parseAbi(['function nonce() view returns (uint256)', 'function getOwners() view returns (address[])']);

async function rpc(env, method, params) {
  for (let i = 0; ; i++) {
    const r = await fetch(env.RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(10000) }).then((x) => x.json()).catch((e) => ({ error: { message: e.message } }));
    if ('result' in r) return r.result;
    if (i === 2) throw new Error(r.error?.message || 'rpc');
    await new Promise((x) => setTimeout(x, 300 * (i + 1)));
  }
}
const read = async (env, a, to, functionName, args = []) => decodeFunctionResult({ abi: a, functionName, data: await rpc(env, 'eth_call', [{ to, data: encodeFunctionData({ abi: a, functionName, args }) }, 'latest']) });
const q = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);

/** False when Telegram should be asked again later. A chat that blocked the bot is forgotten. */
async function tell(env, chat, text, button) {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true, ...(button && { reply_markup: { inline_keyboard: [[{ text: button[0], url: button[1] }]] } }) }), signal: AbortSignal.timeout(10000) }).catch(() => null);
  if (r?.status === 403) await q(env, 'DELETE FROM subs WHERE chat = ?', chat).run();
  return !!r && (r.ok || r.status === 403 || r.status === 400);
}
/** Sends once per chat. The record is written only after Telegram took the message, so a failure means a retry, not silence. */
async function once(env, safe, id, make) {
  const { results } = await q(env, 'SELECT chat, lang FROM subs WHERE safe = ? AND NOT EXISTS (SELECT 1 FROM sent WHERE sent.chat = subs.chat AND sent.id = ?)', safe, id).all();
  let all = true;
  for (const { chat, lang } of results) { const [text, button] = make(words[lang] || words.en); if (await tell(env, chat, text, button)) await q(env, 'INSERT OR IGNORE INTO sent (chat, id, at) VALUES (?, ?, ?)', chat, id, Math.floor(Date.now() / 1000)).run(); else all = false; }
  return all;
}
const page = (env, safe, rest = '') => `${env.APP}#/${safe}${rest}`;

export async function watchChain(env) {
  const head = Number(await rpc(env, 'eth_blockNumber', [])) - LAG, row = await q(env, 'SELECT block FROM cursor WHERE id = 1').first();
  let from = (row?.block ?? head - 1) + 1;
  for (let i = 0; i < STEPS && from <= head; i++) {
    const to = Math.min(from + STEP - 1, head), logs = await rpc(env, 'eth_getLogs', [{ address: env.CORE, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}`, topics: [topics] }]);
    let all = true;
    for (const l of logs) {
      const { eventName, args } = decodeEventLog({ abi, data: l.data, topics: l.topics }), s = args.safe, id = `${l.transactionHash}:${l.logIndex}`, safety = (w) => [w.safety, page(env, s, '/safety')];
      all = await once(env, s, id, (w) => (eventName === 'EscapeQueued' ? [w.exit(s, Number(args.readyAt), args.newPolicy !== zeroAddress), safety(w)] : eventName === 'Vetoed' ? [w.veto(s, Number(args.vetoPowerEndsAt)), safety(w)] : [eventName === 'Left' ? w.left(s) : w.changed(s), safety(w)])) && all;
    }
    if (!all) return; // read these blocks again next minute; people who were told are not told twice
    await q(env, 'INSERT INTO cursor (id, block) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET block = excluded.block', to).run();
    from = to + 1;
  }
}

/** Safes take turns, the longest unseen first, so that no single team can use up a run. */
export async function watchPayments(env) {
  const { results } = await q(env, 'SELECT safe, MIN(checked) AS c FROM subs GROUP BY safe ORDER BY c LIMIT ?', SAFES_PER_RUN).all(), now = Math.floor(Date.now() / 1000);
  for (const { safe } of results) {
    await q(env, 'UPDATE subs SET checked = ? WHERE safe = ?', now, safe).run();
    try {
      const [nonce, owners] = await Promise.all([read(env, safeAbi, safe, 'nonce'), read(env, safeAbi, safe, 'getOwners')]), { items } = await pending(safe, nonce, owners);
      for (const it of items.slice(0, 5)) {
        // Anyone can be a "delegate" in Safe's service. Only something a real owner signed is worth waking people for.
        if (!it.signatures.length) continue;
        const d = readDecision(await read(env, abi, env.CORE, 'decision', [safe, it.hash]), now);
        if (d.approved || d.refusedByPhone || d.refusedByPaper) continue;
        const what = describe(it.tx, { safe, extra: namer(env.CORE, env.HANDLER, (t) => describe({ ...t, gasPrice: 0n }, { safe })) });
        await once(env, safe, `wait:${it.hash}`, (w) => [w.waiting(safe, what, it.tx.nonce), [w.open, page(env, safe, `/tx/${it.hash}`)]]);
      }
    } catch (e) { console.log(safe, e.message); }
  }
}

export async function onMessage(env, u) {
  const m = u.message, chat = m?.chat?.id, text = m?.text?.trim();
  if (!chat || !text) return;
  const [cmd, arg = ''] = text.split(/\s+/), [addr, asked] = arg.split('_'), lang = words[asked] ? asked : m.from?.language_code?.startsWith('vi') ? 'vi' : 'en', w = words[lang];
  if (/^\/stop/.test(cmd)) { await q(env, 'DELETE FROM subs WHERE chat = ?', chat).run(); return tell(env, chat, w.stopped); }
  if (!/^\/start/.test(cmd) || !isAddress(addr, { strict: false })) return tell(env, chat, w.hello);
  const safe = getAddress(addr), [policy] = await read(env, abi, env.CORE, 'state', [safe]);
  if (policy === zeroAddress) return tell(env, chat, w.notOn(safe));
  const n = await q(env, 'SELECT COUNT(*) AS n FROM subs WHERE chat = ? AND safe <> ?', chat, safe).first();
  if (n.n >= PER_CHAT) return tell(env, chat, w.full);
  await q(env, 'INSERT INTO subs (chat, safe, lang, checked) VALUES (?, ?, ?, 0) ON CONFLICT (chat, safe) DO UPDATE SET lang = excluded.lang', chat, safe, lang).run();
  return tell(env, chat, w.started(safe), [w.open, page(env, safe)]);
}

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (req.method === 'POST' && pathname === '/telegram') {
      if (!env.TELEGRAM_SECRET || req.headers.get('x-telegram-bot-api-secret-token') !== env.TELEGRAM_SECRET) return new Response('no', { status: 403 });
      try { await onMessage(env, await req.json()); } catch (e) { console.log(e.message); return new Response('later', { status: 500 }); } // Telegram sends it again
      return new Response('ok');
    }
    if (pathname === '/health') { const c = await q(env, 'SELECT block FROM cursor WHERE id = 1').first(), head = Number(await rpc(env, 'eth_blockNumber', [])); const behind = head - (c?.block ?? 0); return Response.json({ block: c?.block ?? null, behind }, { status: behind < 600 ? 200 : 503 }); }
    return new Response('Countersign alerts', { status: 404 });
  },
  async scheduled(_e, env) {
    const r = await Promise.allSettled([watchChain(env), watchPayments(env)]);
    await q(env, 'DELETE FROM sent WHERE at < ?', Math.floor(Date.now() / 1000) - 60 * 86400).run();
    for (const x of r) if (x.status === 'rejected') throw x.reason;
  },
};
