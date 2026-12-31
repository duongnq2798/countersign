// Countersign alerts: a small Cloudflare Worker that tells a team on Telegram when a payment waits for approval or when
// someone tries to remove protection. It holds no keys and can approve nothing. If it stops, payments still work; people
// just hear about things later. It stores only: which chat follows which Safe, what was sent, how far it got, and how many
// changes each Telegram user made today.
//
// Exits come first. They are read from each Safe's state, not from events: an exit stays visible for at least 7 days, and
// no flood of events can hide it. All work per run is capped. A third of the places go to the Safes followed longest, the
// rest to whoever was alerted longest ago, so neither new crowds nor noisy Safes can fill them all.
import { getAddress, hashMessage, isAddress, zeroAddress } from 'viem';
import { namer, readDecision, readExit, ruleId } from '../core/countersign.js';
import { describe } from '../core/decode.js';
import { SERVICE } from '../core/safe-service.js';
import { parseTx, safeTxHash } from '../core/safe-tx.js';
import { MULTICALL, RECOVER, ask, call, many, post, word } from './chain.js';
import { words } from './words.js';

export const CRON = { exits: '* * * * *', payments: '*/2 * * * *', clean: '17 3 * * *' };
const REQUESTS = 45; // the platform allows 50
const SAFES = 100, CHANGES = 6, SENDS = 20, RETRIES = 8, PAGE = 20, AT_ONCE = 5;
const PAY_SAFES = 5, PAY_SENDS = 20, PAY_OLD = 5, PAY_NEXT = 5, PAY_PER_MESSAGE = 5, REMEMBER = 100, MAX_BODY = 256000, FAST_BODY = 96000, SLOW_TURN = 4, LONG = 8000, HUGE = 60000;
// The clock stands still while a Worker computes, so CPU is counted from measured costs, in microseconds. One Safe can go a
// little over a limit, then the rest waits for the next run.
const WORK = { byte: 0.008, nextSafe: 2500, rules: 4500, messages: 6000 };
const PER_CHAT = 10, PER_USER_DAY = 20, ALL_DAY = 1000, ZERO = word(zeroAddress);

const sec = () => Math.floor(Date.now() / 1000);
const start = (seconds) => ({ left: REQUESTS, work: 0, until: Date.now() + seconds * 1000 });
const late = (run) => Date.now() > run.until;
const q = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);
const all = async (s) => (await s.all()).results;
const wordsFor = (lang) => (Object.hasOwn(words, lang) ? words[lang] : words.en);
const page = (env, safe, rest = '') => `${env.APP}#/${safe}${rest}`;
const ready = (env) => { if (!isAddress(env.CORE || '') || !isAddress(env.HANDLER || '') || !env.APP) throw new Error('CORE, HANDLER and APP must be set in wrangler.toml'); };

// ------------------------------------------------------------------------------------------------------------- Telegram
const telegram = (env, run, method, body) => post(run, `https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/${method}`, body);
const move = (env, from, to) => env.DB.batch(['subs', 'retry'].map((t) => q(env, `UPDATE OR REPLACE ${t} SET chat = ? WHERE chat = ?`, to, from)));
const forget = (env, chat) => env.DB.batch(['subs', 'retry'].map((t) => q(env, `DELETE FROM ${t} WHERE chat = ?`, chat)));
/** @returns { chat, done, wait } done: nothing more to do for this message. chat changes when a group became a supergroup. */
async function tell(env, run, chat, text, buttons = [], moved = false) {
  const r = await telegram(env, run, 'sendMessage', { chat_id: chat, text, disable_web_page_preview: true, ...(buttons.length && { reply_markup: { inline_keyboard: buttons.map(([label, url]) => [{ text: label, url }]) } }) }).catch(() => null);
  if (r?.ok) return { chat, done: true };
  const b = await r?.json().catch(() => null), to = b?.parameters?.migrate_to_chat_id, why = String(b?.description || '');
  if (r?.status === 400 && to && !moved) { await move(env, chat, to); return tell(env, run, to, text, buttons, true); }
  if (r?.status === 403 || (r?.status === 400 && /chat not found/i.test(why))) { await forget(env, chat); return { chat, done: true }; }
  console.log('telegram', r?.status ?? 'no answer', why);
  return { chat, done: r?.status === 400 && !to, wait: Number(b?.parameters?.retry_after) || 0 };
}
/** Building or sending one message never stops the others. A message that cannot be built is dropped and logged. */
async function deliver(env, run, chat, make) {
  let m;
  try { m = make(); } catch (e) { console.log('message', e.message); return { chat, done: true }; }
  return tell(env, run, chat, ...m);
}

// ---------------------------------------------------------------------------------------------------------------- exits
const STATE = ['state', 'vetoedAt', 'escapes'], num = (w) => parseInt(w, 16);
async function readSafes(env, run, safes) {
  const [head, ...r] = await many(env, run, [call(MULTICALL, 'getBlockNumber'), ...safes.flatMap((s) => STATE.map((f) => call(env.CORE, f, s)))]);
  if (!head) throw new Error('chain: no block');
  return { block: num(head[0]), safes: safes.map((_, i) => {
    const [s, v, e] = r.slice(i * 3, i * 3 + 3);
    if (s?.length !== 4 || v?.length !== 1 || e?.length !== 3) return null;
    return { snap: `${s[0].slice(24)}:${num(s[1])}:${num(v[0])}:${num(e[1])}:${e[0].slice(24)}`, state: { policy: `0x${s[0].slice(24)}`, generation: num(s[1]), lastJoint: num(s[2]), contestedSince: num(s[3]), vetoedAt: num(v[0]) }, escape: { newPolicy: `0x${e[0].slice(24)}`, queuedAt: num(e[1]), readyAt: num(e[2]) } };
  }) };
}
const guarded = (snap) => !snap.startsWith('0'.repeat(40));
const exitNews = ({ state, escape }, now) => (readExit(state, escape, now).live ? [{ k: 'exit', at: escape.readyAt, keys: escape.newPolicy !== zeroAddress }] : []);
/** What happened between two looks at a Safe. */
function news(old, s, now) {
  const [policy, gen, veto, queued, target] = old.split(':'), out = [], is = s.snap.split(':');
  if (guarded(old) && !guarded(s.snap)) out.push({ k: 'left' });
  else if (guarded(s.snap) && (policy !== is[0] || gen !== is[1])) out.push({ k: 'changed' });
  if (veto !== is[2] && s.state.vetoedAt > s.state.lastJoint && guarded(s.snap)) out.push({ k: 'veto', at: s.state.contestedSince + 30 * 86400 });
  if (queued !== is[3] || target !== is[4]) out.push(...exitNews(s, now));
  return out;
}
const exitText = (w, safe, list) => list.map((x) => (x.k === 'exit' ? w.exit(safe, x.at, x.keys) : x.k === 'veto' ? w.veto(safe, x.at) : x.k === 'left' ? w.left(safe) : w.changed(safe))).join('\n\n');
const exitMessage = (env, safe, lang, alert) => { const w = wordsFor(lang); return [exitText(w, safe, JSON.parse(alert)), [[w.safety, page(env, safe, '/safety')]]]; };

/** Both lists hold the same kind of rows: a third of the places by id, the rest by last alert. */
const share = (byId, byLast, places) => [...new Map([...byId.slice(0, Math.floor(places / 3)), ...byLast].map((x) => [x.id, x])).values()].slice(0, places);

async function lookForExits(env, run) {
  const now = sec(), was = await q(env, `SELECT pos, ok, block, round FROM runs WHERE name = 'exits'`).first() ?? { pos: 0, ok: 0, block: 0, round: now };
  const rows = await all(q(env, 'SELECT id, safe, snap, open, last FROM safes WHERE id > ? ORDER BY id LIMIT ?', was.pos, SAFES)), last = rows.length < SAFES;
  const seen = rows.length ? await readSafes(env, run, rows.map((r) => r.safe)) : { block: was.block, safes: [] };
  // A node far behind the others would bring old news back.
  if (seen.block < was.block && now - was.ok < 600) throw new Error('chain: this node is behind');
  const unread = seen.safes.filter((s) => !s).length;
  if (unread) console.log('unread Safes', unread);
  // A change that is no news takes no place and is not stored: comparing with the older picture later gives the same answer.
  // A Safe whose last alert is still being sent waits: every follower gets it before the next one starts.
  const moved = rows.map((r, i) => ({ ...r, now: seen.safes[i] })).filter((r) => r.now && !r.open && r.now.snap !== r.snap).map((r) => ({ ...r, news: news(r.snap, r.now, now) })).filter((r) => r.news.length), changed = share(moved, [...moved].sort((a, b) => a.last - b.last), CHANGES);
  await env.DB.batch([
    ...changed.map((r) => q(env, 'UPDATE safes SET snap = ?, alert = ?, open = 1, sub_at = 0 WHERE id = ?', r.now.snap, JSON.stringify(r.news), r.id)),
    q(env, `INSERT INTO runs (name, pos, ok, block, round) VALUES ('exits', ?, ?, ?, ?) ON CONFLICT (name) DO UPDATE SET pos = excluded.pos, ok = excluded.ok, block = excluded.block, round = excluded.round`, last ? 0 : rows.at(-1).id, unread && unread === rows.length ? was.ok : now, seen.block, last ? now : was.round),
  ]);
  if (unread && unread === rows.length) throw new Error('chain: no Safe could be read');
}

async function sendExits(env, run) {
  const now = sec(), open = share(...(await env.DB.batch(['id', 'last, id'].map((by) => q(env, `SELECT id, safe, alert FROM safes INDEXED BY safes_open WHERE open = 1 ORDER BY ${by} LIMIT ?`, SENDS)))).map((r) => r.results), SENDS);
  const lists = open.length ? (await env.DB.batch(open.map((s) => q(env, 'SELECT id, chat, lang FROM subs WHERE safe = ? AND id > (SELECT sub_at FROM safes WHERE id = ?) ORDER BY id LIMIT ?', s.safe, s.id, PAGE)))).map((r) => r.results) : [];
  const take = lists.map(() => 0), close = (id) => q(env, 'UPDATE safes SET open = 0, last = ? WHERE id = ?', now, id);
  for (let n = 0, more = true; more && n < SENDS;) { more = false; for (let i = 0; i < lists.length && n < SENDS; i++) if (take[i] < lists[i].length) { take[i]++; n++; more = true; } }
  const empty = open.filter((_, i) => !lists[i].length);
  if (empty.length) await env.DB.batch(empty.map((s) => close(s.id)));
  const jobs = lists.flatMap((l, i) => l.slice(0, take[i]).map((f, k) => ({ ...f, safe: open[i].safe, alert: open[i].alert, tries: 0, born: now, row: open[i].id, end: l.length < PAGE && k === l.length - 1 })));
  jobs.push(...(await all(q(env, 'SELECT r.chat, r.safe, r.alert, r.tries, r.born, s.lang FROM retry r JOIN subs s ON s.chat = r.chat AND s.safe = r.safe WHERE r.due <= ? ORDER BY r.due LIMIT ?', now, RETRIES))));
  let sent = 0, failed = 0;
  for (let i = 0; i < jobs.length && run.left >= 2 * AT_ONCE && !late(run); i += AT_ONCE) {
    const group = jobs.slice(i, i + AT_ONCE), results = await Promise.all(group.map((j) => deliver(env, run, j.chat, () => exitMessage(env, j.safe, j.lang, j.alert)))), writes = [], reached = new Map();
    group.forEach((j, k) => {
      const { chat, done, wait } = results[k];
      if (done) { sent++; writes.push(q(env, 'DELETE FROM retry WHERE chat = ? AND safe = ?', chat, j.safe)); } else {
        failed++;
        writes.push(q(env, 'INSERT OR REPLACE INTO retry (chat, safe, alert, tries, due, born) VALUES (?, ?, ?, ?, ?, ?)', chat, j.safe, j.alert, j.tries + 1, now + Math.max(wait, 60 * 2 ** Math.min(j.tries, 5)), j.born));
      }
      if (j.row) reached.set(j.row, j);
    });
    // After each part of its followers a Safe goes to the back, so a crowd on one Safe does not hold up the others.
    for (const [id, j] of reached) writes.push(j.end ? close(id) : q(env, 'UPDATE safes SET sub_at = ?, last = ? WHERE id = ?', j.id, now, id));
    await env.DB.batch(writes);
  }
  // Remembers since when nothing gets through, for /health.
  if (failed && !sent) { await q(env, `UPDATE runs SET mute = ? WHERE name = 'exits' AND mute = 0`, now).run(); throw new Error('Telegram takes no messages'); }
  if (sent || !jobs.length) await q(env, `UPDATE runs SET mute = 0 WHERE name = 'exits' AND mute <> 0 AND (? OR NOT EXISTS (SELECT 1 FROM retry))`, sent).run();
}
export async function watchChain(env) {
  ready(env);
  const run = start(45), r = [];
  // Alerts already found go out even when the chain cannot be read.
  for (const f of [lookForExits, sendExits]) r.push(await f(env, run).then(() => null, (e) => e));
  for (const e of r) if (e) throw e;
}

// ------------------------------------------------------------------------------------------------------------- payments
class TooBig extends Error {}
async function servicePage(run, safe, nonce, offset, max) {
  const r = await ask(run, `${SERVICE}/v2/safes/${safe}/multisig-transactions/?executed=false&nonce__gte=${nonce}&ordering=nonce&limit=${PAGE}&offset=${offset}`, { headers: { accept: 'application/json' } }, 15000);
  if (!r.ok) throw new Error(`service: HTTP ${r.status}`);
  const chunks = [], reader = r.body.getReader();
  let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; run.work += value.length * WORK.byte; if ((n += value.length) > max) { await reader.cancel(); throw new TooBig('service: page too large'); } chunks.push(value); }
  const b = JSON.parse(await new Blob(chunks).text());
  if (!Array.isArray(b?.results)) throw new Error('service: unreadable answer');
  return { list: b.results, more: !!b.next, size: n };
}
/** The cheap part of a record. The hash is still only the service's claim: it is recomputed before anyone is told. */
function candidate(raw, nonce, owners) {
  const hash = String(raw?.safeTxHash).toLowerCase(), n = String(raw?.nonce);
  if (!/^0x[0-9a-f]{64}$/.test(hash) || !/^\d{1,15}$/.test(n) || Number(n) < nonce) return null;
  const sigs = (Array.isArray(raw.confirmations) ? raw.confirmations : []).filter((c) => owners.has(String(c?.owner).toLowerCase()) && /^0x[0-9a-f]{128}(1b|1c|1f|20)$/i.test(c.signature)).slice(0, 2).map((c) => c.signature.slice(2));
  return sigs.length ? { raw, hash, sigs, nonce: Number(n), key: `${n}:${hash.slice(2, 14)}` } : null;
}
/** The chain recovers the signer, which costs this Worker nothing. */
const recover = (hash, s) => { const v = parseInt(s.slice(128), 16); return [RECOVER, `0x${word(v > 30 ? hashMessage({ raw: hash }) : hash)}${word(v > 30 ? v - 4 : v)}${s.slice(0, 128)}`]; };
/** Which standing permissions could pay this, with the amount each must still allow. Mirrors _useRule in the contract. */
function rulesFor(run, safe, generation, raw) {
  try {
    const cost = 50 + raw.data?.length / 40 || 50;
    if (run.work + cost > WORK.rules) return []; // told once too often rather than not at all
    run.work += cost;
    if (String(raw.gasPrice) !== '0' || String(raw.safeTxGas) !== '0') return [];
    const to = raw.to.toLowerCase(), data = (raw.data || '0x').toLowerCase(), value = BigInt(raw.value), operation = Number(raw.operation), out = [];
    if (operation === 0 && data === '0x' && value > 0n) out.push([ruleId.payee(safe, generation, zeroAddress, to), value]);
    if (operation === 0 && value === 0n && data.length === 138 && data.startsWith(`0xa9059cbb${'0'.repeat(24)}`)) { const n = BigInt(`0x${data.slice(74)}`); if (n) out.push([ruleId.payee(safe, generation, to, `0x${data.slice(34, 74)}`), n]); }
    return [...out, [ruleId.order(safe, generation, { to, value, data, operation }), 1n]];
  } catch { return []; }
}
const note = (key) => /:(heavy|more)$/.test(key); // said once per nonce, and not counted in REMEMBER
const order = (a, b) => { const [x, i] = a.split(':'), [y, j] = b.split(':'); return Number(x) - Number(y) || (i < j ? -1 : i > j ? 1 : 0); };

async function paymentsOf(env, run, row) {
  const { safe } = row, now = sec();
  const [s, n, o] = await many(env, run, [call(env.CORE, 'state', safe), call(safe, 'nonce'), call(safe, 'getOwners')]);
  if (s?.length !== 4 || n?.length !== 1 || !(o?.length > 2)) throw new Error('chain: unreadable Safe');
  if (s[0] === ZERO) { run.idle++; return; } // protection is off: nothing needs approval. The chat keeps following.
  const nonce = num(n[0]), generation = num(s[1]), frozen = num(s[3]) > num(s[2]), owners = new Set(o.slice(2).map((x) => `0x${x.slice(24)}`));
  const [a, b] = await env.DB.batch([q(env, 'SELECT id, chat, lang, paid FROM subs WHERE safe = ?1 ORDER BY id LIMIT ?2', safe, PAY_OLD), q(env, 'SELECT id, chat, lang, paid FROM subs WHERE safe = ?1 AND id > max(?2, (SELECT max(id) FROM (SELECT id FROM subs WHERE safe = ?1 ORDER BY id LIMIT ?3))) ORDER BY id LIMIT ?4', safe, row.pay_at, PAY_OLD, PAY_NEXT + 1)]);
  // The oldest followers are looked at every time, so a crowd that joins later cannot push the team back. The others take turns.
  const next = b.results.slice(0, PAY_NEXT), followers = [...a.results, ...next], turn = b.results.length > PAY_NEXT ? next.at(-1).id : 0;
  if (!followers.length) { run.idle++; return; }

  // The first page, and one deeper page that moves on each time, so that no amount of junk hides what is behind it.
  let raws = [], heavy = false, deeper = false, size = 0;
  const slow = !!row.slow, lane = (x) => q(env, 'UPDATE safes SET slow = ? WHERE id = ?', x, row.id).run(), tooBig = (e) => { if (!(e instanceof TooBig)) throw e; run.service++; return lane(1).then(() => null); };
  const pageAt = row.page >= PAGE ? row.page : PAGE, load = async (offset) => { try { const p = await servicePage(run, safe, nonce, offset, slow ? MAX_BODY : FAST_BODY); size = Math.max(size, p.size); raws.push(...p.list); return p.more; } catch (e) { if (!(e instanceof TooBig) || !slow) throw e; size = MAX_BODY; heavy = true; return true; } };
  // Safes with large pages have a lane of their own, so they cannot set the pace for everyone else.
  const first = await load(0).catch(tooBig);
  if (first === null) return;
  run.service++;
  if (first) deeper = await load(pageAt).catch((e) => { if (e instanceof TooBig) return tooBig(e); console.log(safe, e.message); return false; });
  if (deeper === null) return;
  if (slow && size <= FAST_BODY) await lane(0);
  const nextPage = deeper ? pageAt + PAGE : 0;
  if (nextPage !== row.page) await q(env, 'UPDATE safes SET page = ? WHERE id = ?', nextPage, row.id).run();

  let items = [...new Map(raws.map((r) => candidate(r, nonce, owners)).filter((c) => c && followers.some((f) => !f.paid.includes(c.key))).map((c) => [c.key, c])).values()];
  if (items.length) {
    const calls = [], put = (c) => calls.push(c) - 1;
    for (const c of items) { c.d = put(call(env.CORE, 'decision', safe, c.hash)); c.s = c.sigs.map((x) => put(recover(c.hash, x))); c.r = (frozen ? [] : rulesFor(run, safe, generation, c.raw)).map(([id, need]) => [put(call(env.CORE, 'remaining', id)), need]); }
    const got = await many(env, run, calls);
    items = items.filter((c) => {
      if (!c.s.some((i) => got[i]?.[0] && owners.has(`0x${got[i][0].slice(24)}`))) return false; // Anyone can propose. Only an owner's signature is worth waking people for.
      if (!got[c.d]) throw new Error('chain: no decision');
      const d = readDecision(`0x${got[c.d][0]}`, now);
      if (d.approved || d.refusedByPhone || d.refusedByPaper || c.r.some(([i, need]) => got[i]?.[0] && BigInt(`0x${got[i][0]}`) >= need)) return false;
      if (c.raw.data?.length > HUGE) { heavy = true; return false; } // hashing it alone could end the run
      return true;
    }).sort((x, y) => order(x.key, y.key));
  }
  if (turn !== row.pay_at) await q(env, 'UPDATE safes SET pay_at = ? WHERE id = ?', turn, row.id).run();
  if (!items.length && !heavy) return;

  /** Recomputes the hash and reads the bytes, only for what is about to be shown. */
  const open = (c) => {
    if (c.make !== undefined) return c.make;
    try {
      const tx = parseTx(c.raw); run.work += 200 + tx.data.length / 30;
      if (safeTxHash(safe, tx) !== c.hash) return (c.make = null);
      if (tx.data.length > LONG) return (c.make = (w) => [w.long(safe, tx.nonce), `/tx/${c.hash}`, tx.nonce]);
      const what = describe(tx, { safe, extra: namer(env.CORE, env.HANDLER, (t) => describe({ ...t, gasPrice: 0n }, { safe })) });
      return (c.make = (w) => [w.waiting(safe, what, tx.nonce), `/tx/${c.hash}`, tx.nonce]);
    } catch (e) { console.log(safe, e.message); return (c.make = null); }
  };
  const jobs = [];
  for (const f of followers) {
    // paid keeps the lowest numbers only, so it stays small and nothing in it is ever announced again. What does not fit
    // is not announced one by one: a single note says that there is more.
    const paid = f.paid ? f.paid.split(',').filter((k) => Number(k.split(':')[0]) >= nonce) : [], known = paid.filter((k) => !note(k)), show = [];
    let more = false;
    for (const c of items) { if (known.includes(c.key)) continue; if (known.length >= REMEMBER && order(c.key, known.at(-1)) > 0) { more = true; break; } if (show.length === PAY_PER_MESSAGE || (run.work > WORK.messages && show.length)) break; if (open(c)) show.push(c); }
    const keep = [...known, ...show.map((c) => c.key)].sort(order).slice(0, REMEMBER), fit = show.filter((c) => keep.includes(c.key));
    for (const k of [heavy && 'heavy', more && 'more']) if (k && !paid.includes(`${nonce}:${k}`)) fit.push({ key: `${nonce}:${k}`, make: (w) => [w[k](safe), '/'] });
    if (fit.length) jobs.push({ ...f, fit, keep: [...keep, ...[...paid, ...fit.map((c) => c.key)].filter(note)].join(',') });
  }
  for (let i = 0; i < jobs.length && run.left >= 2 * AT_ONCE && !late(run); i += AT_ONCE) {
    const group = jobs.slice(i, i + AT_ONCE);
    run.sends -= group.length;
    const results = await Promise.all(group.map((j) => deliver(env, run, j.chat, () => { const w = wordsFor(j.lang), m = j.fit.map((c) => ((c.said ??= new Map()).get(w) ?? c.said.set(w, c.make(w)).get(w))); return [m.map((x) => x[0]).join('\n\n'), m.map(([, path, no]) => [m.length > 1 && no !== undefined ? `${w.open} · ${no}` : w.open, page(env, safe, path === '/' ? '' : path)])]; })));
    const writes = group.flatMap((j, k) => (results[k].done ? [q(env, 'UPDATE subs SET paid = ? WHERE id = ?', j.keep, j.id)] : []));
    if (writes.length) await env.DB.batch(writes);
  }
}

/** Safes take turns. The turn is written before the work, so a Safe that breaks a run cannot break the next one. */
export async function watchPayments(env) {
  ready(env);
  const run = { ...start(80), sends: PAY_SENDS, service: 0, idle: 0 }, now = sec(), runs = await all(q(env, `SELECT name, pos, block, round FROM runs WHERE name IN ('payments', 'slow')`)), at = (name) => runs.find((x) => x.name === name) ?? { pos: 0, block: 0, round: now };
  const list = (slow, pos) => all(q(env, 'SELECT id, safe, snap, page, pay_at, slow FROM safes WHERE slow = ? AND id > ? ORDER BY id LIMIT 40', slow, pos)), count = at('payments').block + 1;
  let name = 'payments', was = at(name), rows = [];
  if (count % SLOW_TURN === 0) { rows = await list(1, at('slow').pos); if (!rows.length && at('slow').pos) rows = await list(1, 0); if (rows.length) { name = 'slow'; was = at(name); } }
  if (name === 'payments') rows = await list(0, was.pos);
  if (name === 'slow') await q(env, `UPDATE runs SET block = ? WHERE name = 'payments'`, count).run();
  const save = (pos, ok, round = was.round) => q(env, 'INSERT INTO runs (name, pos, ok, block, round) VALUES (?, ?, ?, ?, ?) ON CONFLICT (name) DO UPDATE SET pos = excluded.pos, ok = max(ok, excluded.ok), block = excluded.block, round = excluded.round', name, pos, ok, count, round).run();
  let pos = was.pos, tried = 0, stopped = false;
  for (const row of rows) {
    if (guarded(row.snap)) {
      if (tried === PAY_SAFES || run.sends < PAY_OLD + PAY_NEXT || run.left < 20 || run.work > WORK.nextSafe || late(run)) { stopped = true; break; }
      await save(row.id, 0); tried++;
      await paymentsOf(env, run, row).catch((e) => console.log(row.safe, e.message));
    }
    pos = row.id;
  }
  const done = !stopped && rows.length < 40, nothing = tried === run.idle && done && !was.pos;
  await save(done ? 0 : pos, run.service || nothing ? sec() : 0, done ? now : was.round);
  if (tried > run.idle && !run.service) throw new Error(`payments: none of ${tried} Safes could be checked`);
}

// ------------------------------------------------------------------------------------------------------------ messages
/** Counts one change and returns how many that makes today. 0 at the limit, and then nothing is written, so a flood of messages cannot use up the database. */
const mayChange = async (env, who, max) => { const day = Math.floor(sec() / 86400); return (await q(env, 'INSERT INTO rate (who, day, n) VALUES (?, ?, 1) ON CONFLICT (who) DO UPDATE SET n = CASE WHEN day = excluded.day THEN n + 1 ELSE 1 END, day = excluded.day WHERE day <> excluded.day OR n < ? RETURNING n', who, day, max).first())?.n ?? 0; };

export async function onMessage(env, u) {
  const m = u?.message, chat = m?.chat?.id, group = m?.chat?.type !== 'private', run = { ...start(25), left: 10 };
  if (!chat) return;
  if (m.migrate_to_chat_id) return move(env, chat, m.migrate_to_chat_id);
  const text = typeof m.text === 'string' ? m.text.trim() : '', [cmd, arg = ''] = text.split(/\s+/), [addr, asked] = arg.split('_'), name = /^\/(start|stop)(@\w+)?$/.exec(cmd)?.[1];
  if (!text || (group && !name)) return;
  const lang = Object.hasOwn(words, asked ?? '') ? asked : m.from?.language_code?.startsWith?.('vi') ? 'vi' : 'en', w = words[lang], say = (...x) => tell(env, run, chat, ...x);
  if (group) {
    // Otherwise any member could switch a team's alerts off.
    if (m.sender_chat || !m.from?.id) return say(w.anonymous);
    const r = await telegram(env, run, 'getChatAdministrators', { chat_id: chat });
    if (r.status === 429 || r.status >= 500) throw new Error(`telegram: HTTP ${r.status}`);
    const b = r.ok ? await r.json() : null;
    if (!b?.result?.some?.((x) => x.user?.id === m.from.id)) return say(w.admins);
  }
  if (name === 'stop') { await forget(env, chat); return say(w.stopped); }
  if (name !== 'start' || !isAddress(addr, { strict: false })) return say(w.hello);
  const safe = getAddress(addr.toLowerCase()), [s] = (await readSafes(env, run, [safe])).safes, now = sec();
  if (!s) throw new Error('chain: unreadable Safe');
  if (!guarded(s.snap)) return say(w.notOn(safe));
  const mine = await all(q(env, 'SELECT safe, lang FROM subs WHERE chat = ?', chat)), same = mine.find((x) => x.safe === safe);
  if (!same && mine.length >= PER_CHAT) return say(w.full);
  if (same?.lang !== lang) {
    // Language changes have a count of their own, and half of the other one is kept for people with few changes
    // today. A few accounts that keep changing things cannot use up everyone's places.
    const n = await mayChange(env, `user:${m.from?.id ?? chat}`, PER_USER_DAY);
    if (!n || !(await mayChange(env, same ? 'lang' : 'all', same || n <= 3 ? ALL_DAY : ALL_DAY / 2))) return say(w.tomorrow);
    await env.DB.batch([q(env, 'INSERT OR IGNORE INTO safes (safe, snap) VALUES (?, ?)', safe, s.snap), q(env, 'INSERT INTO subs (chat, safe, lang) VALUES (?, ?, ?) ON CONFLICT (chat, safe) DO UPDATE SET lang = excluded.lang', chat, safe, lang)]);
  }
  // Someone who joins while an exit is already running must hear about it now.
  const exit = exitNews(s, now);
  if (exit.length) {
    const r = await say(`${w.started(safe)}\n\n${exitText(w, safe, exit)}`, [[w.safety, page(env, safe, '/safety')]]);
    if (!r.done) await q(env, 'INSERT OR IGNORE INTO retry (chat, safe, alert, tries, due, born) VALUES (?, ?, ?, 1, ?, ?)', r.chat, safe, JSON.stringify(exit), now + Math.max(r.wait, 60), now).run();
    return;
  }
  return say(w.started(safe), [[w.open, page(env, safe)]]);
}

export async function clean(env) {
  const now = sec();
  await env.DB.batch([
    q(env, 'DELETE FROM rate WHERE day < ?', Math.floor(now / 86400)),
    q(env, 'DELETE FROM retry WHERE born < ? OR NOT EXISTS (SELECT 1 FROM subs WHERE subs.chat = retry.chat AND subs.safe = retry.safe)', now - 8 * 86400),
    q(env, 'DELETE FROM safes WHERE NOT EXISTS (SELECT 1 FROM subs WHERE subs.safe = safes.safe)'),
  ]);
}

async function health(env) {
  const now = sec(), [r, f] = await env.DB.batch([q(env, 'SELECT * FROM runs'), q(env, 'SELECT EXISTS (SELECT 1 FROM subs) AS n')]), get = (n) => r.results.find((x) => x.name === n), e = get('exits'), p = get('payments'), age = (t) => (t ? now - t : null), followed = !!f.results[0].n;
  const problems = [];
  if (!e || now - e.ok > 300) problems.push('exits are not being checked');
  else if (now - e.round > 7200) problems.push('a full look at every Safe takes more than two hours');
  if (e?.mute && now - e.mute > 300) problems.push('Telegram takes no messages');
  if (followed && (!p || now - p.ok > 900)) problems.push('waiting payments are not being checked');
  else if (followed && now - p.round > 7200) problems.push('a full look at waiting payments takes more than two hours');
  return Response.json({ problems, exitsCheckedSecondsAgo: age(e?.ok), paymentsCheckedSecondsAgo: age(p?.ok) }, { status: problems.length ? 503 : 200 });
}

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (req.method === 'POST' && pathname === '/telegram') {
      if (!env.TELEGRAM_SECRET || req.headers.get('x-telegram-bot-api-secret-token') !== env.TELEGRAM_SECRET) return new Response('no', { status: 403 });
      try { ready(env); await onMessage(env, await req.json()); } catch (e) { console.log(e.message); return new Response('later', { status: 500 }); } // Telegram sends it again
      return new Response('ok');
    }
    if (pathname === '/health') return health(env).catch(() => Response.json({ problems: ['the database does not answer'] }, { status: 503 }));
    return new Response('Countersign alerts', { status: 404 });
  },
  async scheduled(event, env) {
    const job = { [CRON.exits]: watchChain, [CRON.payments]: watchPayments, [CRON.clean]: clean }[event?.cron];
    if (!job) throw new Error(`unknown cron ${event?.cron}`);
    return job(env);
  },
};
