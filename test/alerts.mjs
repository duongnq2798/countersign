// The alert service against a real SQLite, with X Layer, Safe's service and Telegram played by this file.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { decodeFunctionData, encodeAbiParameters, encodeFunctionData, encodeFunctionResult, getAddress, hashMessage, maxUint256, pad, parseAbi, recoverAddress, toHex, zeroAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import worker, { CRON } from '../alerts/worker.js';
import { MULTICALL, RECOVER, ask } from '../alerts/chain.js';
import { words } from '../alerts/words.js';
import { abi, batch, encode, ruleId } from '../core/countersign.js';
import { plainTx, safeTxHash, safeTxTypedData } from '../core/safe-tx.js';

let bad = 0, n = 0; const is = (l, x) => { n++; if (!x) bad++; console.log(x ? 'pass' : 'FAIL', l); };
const quiet = console.log; const mute = async (f) => { const l = []; console.log = (...a) => l.push(a.join(' ')); try { return [await f(), l]; } finally { console.log = quiet; } };
const A = (x) => getAddress(pad(toHex(x), { size: 20 })), CORE = A(0xc0de), HANDLER = A(0x44), PAYEE = A(0xbeef), OTHER = A(0x07e4), SAFE = A(0x5afe), USDT0 = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736', DAY = 86400;
let clock = 0; const wall = Date.now.bind(Date); Date.now = () => wall() + clock;
const now = () => Math.floor(Date.now() / 1000), owner = privateKeyToAccount(generatePrivateKey()), stranger = privateKeyToAccount(generatePrivateKey());
const schema = fs.readFileSync(new URL('../alerts/schema.sql', import.meta.url), 'utf8');

// ---------------------------------------------------------------------------------------------------------- the outside
let db, chain, out, items, telegram, service, rpcDown, dbDown, block, used, admins, rules, decisions;
const st = (safe) => chain.get(safe) ?? { policy: zeroAddress, generation: 0, lastJoint: 0, contestedSince: 0, vetoedAt: 0, target: zeroAddress, queuedAt: 0, readyAt: 0 };
const set = (safe, x) => chain.set(safe, { ...st(safe), ...x });
const protect = (safe) => set(safe, { policy: PAYEE, lastJoint: 1000 });
const exit = (safe, at = now() + 10 * DAY, target = zeroAddress) => set(safe, { queuedAt: Math.max(now(), st(safe).queuedAt + 1), readyAt: at, target });
const fresh = () => {
  db = new DatabaseSync(':memory:'); db.exec(schema); chain = new Map(); out = []; items = new Map(); telegram = () => [200, {}]; service = () => null; rpcDown = dbDown = false; block = 100000; admins = [7]; rules = new Map(); decisions = new Map(); reset();
  protect(SAFE);
};
const reset = () => { used = { out: 0, db: 0, rows: 0, telegram: 0, service: 0, rpc: 0 }; };
const real = (sql, a) => { if (dbDown) throw new Error('D1 limit'); if (a.length > 100) throw new Error('too many parameters'); const s = db.prepare(sql); if (s.columns().length) { const before = db.prepare('SELECT total_changes() AS n').get().n, results = s.all(...a); used.rows += db.prepare('SELECT total_changes() AS n').get().n - before; return { results }; } used.rows += Number(s.run(...a).changes); return { results: [] }; };
const DB = {
  prepare: (sql) => ({ bind: (...a) => ({ sql, a, run: async () => { used.db++; return real(sql, a); }, all: async () => { used.db++; return real(sql, a); }, first: async () => { used.db++; return real(sql, a).results[0] ?? null; } }) }),
  batch: async (list) => { used.db++; db.exec('BEGIN'); try { const r = list.map((s) => real(s.sql, s.a)); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } },
};
const env = { DB, CORE, HANDLER, RPC: 'http://rpc', APP: 'https://app/app.html', TELEGRAM_TOKEN: 'T', TELEGRAM_SECRET: 'S' };
const m3 = parseAbi(['function aggregate3((address target,bool allowFailure,bytes callData)[] c) payable returns ((bool success,bytes returnData)[])', 'function getBlockNumber() view returns (uint256)']), safeAbi = parseAbi(['function nonce() view returns (uint256)', 'function getOwners() view returns (address[])']);
const json = (x, status = 200) => new Response(JSON.stringify(x), { status });
async function answer({ target, callData }) {
  if (target === RECOVER || target === getAddress(RECOVER)) { try { const v = Number(`0x${callData.slice(66, 130)}`); return { success: true, returnData: pad((await recoverAddress({ hash: callData.slice(0, 66), signature: `0x${callData.slice(130)}${v.toString(16)}` })).toLowerCase(), { size: 32 }) }; } catch { return { success: true, returnData: '0x' }; } }
  const a = target === MULTICALL ? m3 : target === CORE ? abi : safeAbi, d = decodeFunctionData({ abi: a, data: callData }), s = st(d.args?.[0]);
  const v = { getBlockNumber: () => BigInt(block), nonce: () => 7n, getOwners: () => [owner.address], state: () => [s.policy, s.generation, s.lastJoint, s.contestedSince], vetoedAt: () => BigInt(s.vetoedAt), escapes: () => [s.target, s.queuedAt, s.readyAt], decision: () => decisions.get(d.args[1]) ?? 0n, remaining: () => rules.get(d.args[0]) ?? 0n }[d.functionName]();
  return { success: true, returnData: encodeFunctionResult({ abi: a, functionName: d.functionName, result: v }) };
}
globalThis.fetch = async (url, o) => {
  used.out++; if (used.out > 50) throw new Error('Too many subrequests');
  if (url.startsWith('https://api.telegram.org')) {
    used.telegram++; const b = JSON.parse(o.body);
    if (url.endsWith('/getChatAdministrators')) return json({ ok: true, result: admins.map((id) => ({ user: { id } })) });
    const [status, body] = telegram(b); if (status === 200) out.push(b); return json(body ?? {}, status);
  }
  if (url.startsWith('https://api.safe.global')) {
    used.service++; const special = service(url); if (special) return special;
    const u = new URL(url), at = Number(u.searchParams.get('offset') || 0), size = Number(u.searchParams.get('limit')), l = items.get(url.match(/safes\/(0x\w+)/)[1]) ?? [];
    return json({ results: l.slice(at, at + size), next: l.length > at + size ? 'more' : null });
  }
  used.rpc++; if (rpcDown) return json({ error: { message: 'busy' } });
  const { method, params } = JSON.parse(o.body); if (method !== 'eth_call' || getAddress(params[0].to) !== MULTICALL) throw new Error('only Multicall3 is expected');
  const { args } = decodeFunctionData({ abi: m3, data: params[0].data });
  return json({ result: encodeFunctionResult({ abi: m3, functionName: 'aggregate3', result: await Promise.all(args[0].map(answer)) }) });
};

// -------------------------------------------------------------------------------------------------------------- helpers
const cron = async (which) => { reset(); block += 60; let error = null; const [, log] = await mute(() => worker.scheduled({ cron: CRON[which] }, env).catch((e) => { error = e; })); return { ...used, error, log }; };
const post = (message, secret = 'S') => { reset(); return mute(() => worker.fetch(new Request('https://w/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': secret }, body: JSON.stringify({ message }) }), env)).then((x) => x[0]); };
const say = (text, chat = 1, { from = {}, secret, ...rest } = {}) => post({ chat: { id: chat, type: chat < 0 ? 'group' : 'private' }, from: { id: chat < 0 ? 7 : chat, language_code: 'en', ...from }, text, ...rest }, secret);
const propose = async (tx, by = owner, safe = SAFE, ethSign = false) => {
  const t = plainTx(tx), hash = safeTxHash(safe, t); let signature = by && (ethSign ? await by.signMessage({ message: { raw: hash } }) : await by.signTypedData(safeTxTypedData(safe, t)));
  if (ethSign) signature = signature.slice(0, -2) + (parseInt(signature.slice(-2), 16) + 4).toString(16);
  return { ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === 'bigint' ? String(v) : v])), safe, safeTxHash: hash, origin: 'PAY ME', confirmations: by ? [{ owner: owner.address, signature }] : [] };
};
const turns = async (k) => { for (let i = 0; i < k; i++) await cron('payments'); };
const queue = (...l) => items.set(SAFE, l), take = () => out.splice(0), rows = (sql) => db.prepare(sql).all(), health = async () => { const r = await worker.fetch(new Request('https://w/health'), env); return { status: r.status, ...(await r.json()) }; };
/** Followers straight into the database, for large crowds. */
const crowd = (safe, chats) => { protect(safe); db.prepare('INSERT OR IGNORE INTO safes (safe, snap) VALUES (?, ?)').run(safe, `${PAYEE.slice(2).toLowerCase()}:0:0:0:${'0'.repeat(40)}`); for (const c of chats) db.prepare("INSERT INTO subs (chat, safe, lang) VALUES (?, ?, 'en')").run(c, safe); };

// ----------------------------------------------------------------------------------------------------------- following
fresh();
is('a stranger cannot pose as Telegram', (await say(`/start ${SAFE}`, 1, { secret: 'x' })).status === 403 && !out.length);
await say(`/start ${OTHER}`); is('an unprotected Safe is not followed', /not protected/.test(take()[0].text));
await say(`/start ${SAFE}`); await say(`/start ${SAFE}_vi`, 2); { const [a, b] = take(); is('two chats follow, each in its language', /waiting for approval/.test(a.text) && /chờ duyệt/.test(b.text)); }
await say('hi'); is('anything else gets help', /Safety/.test(take()[0].text));

// --------------------------------------------------------------------------------------------------------------- exits
await cron('exits'); is('nothing new, nothing said', !take().length);
exit(SAFE); telegram = () => [500];
{ const r = await cron('exits'); is('Telegram down: nothing is lost and the run is reported as failed', !take().length && /Telegram/.test(r.error?.message) && rows('SELECT * FROM retry').length === 2); }
telegram = () => [200]; await cron('exits'); is('a retry waits a minute', !take().length); db.exec('UPDATE retry SET due = 0'); await cron('exits');
{ const m = take(); is('both chats hear about the exit', m.length === 2 && m.every((x) => x.text.includes('⚠️')) && m[0].text.includes('object now') && m[0].reply_markup.inline_keyboard[0][0].url === `https://app/app.html#/${SAFE}/safety` && !rows('SELECT * FROM retry').length); }
await cron('exits'); is('not told twice', !take().length);
await say(`/start ${SAFE}`, 3); is('whoever joins during an exit hears about it at once', /⚠️/.test(take()[0].text)); await cron('exits'); is('and only once', !take().length);
set(SAFE, { vetoedAt: now() + 5, contestedSince: now() + 5 }); await cron('exits'); is('an objection is told', take().filter((x) => /to object on Safe|phản đối/.test(x.text)).length === 3);
set(SAFE, { generation: 1, lastJoint: now() + 9, contestedSince: 0 }); await cron('exits'); is('new keys are told', take().filter((x) => /new approval keys|bộ khóa duyệt mới/.test(x.text)).length === 3);
set(SAFE, { policy: zeroAddress, generation: 2 }); await cron('exits'); is('protection off is told', take().filter((x) => /OFF|KHÔNG còn/.test(x.text)).length === 3);
protect(SAFE); set(SAFE, { vetoedAt: 0 }); await cron('exits'); take();
{ rpcDown = true; exit(SAFE, undefined, OTHER); const r = await cron('exits'); rpcDown = false; is('chain down: reported as failed', /chain/.test(r.error?.message)); }
{ dbDown = true; const r = await cron('exits'); dbDown = false; is('database down: reported as failed', !!r.error); await cron('exits'); is('after both failures the alert still arrives', take().filter((x) => /new approval keys for|thay bộ khóa/.test(x.text)).length === 3); }
{ const keep = chain; block -= 5000; chain = new Map([[SAFE, { ...st(SAFE), queuedAt: 1 }]]); const r = await cron('exits'); chain = keep; block += 5000; is('a node that is behind is not believed', /behind/.test(r.error?.message)); await cron('exits'); is('and old news does not come back', !take().length); }

fresh(); await say(`/start ${SAFE}`); take();
set(SAFE, { generation: 1 }); await cron('exits'); take(); telegram = () => [429, { parameters: { retry_after: 900 } }]; exit(SAFE); await cron('exits');
is('Telegram’s own waiting time is kept', rows('SELECT due FROM retry')[0].due >= now() + 890);

fresh(); await say(`/start ${SAFE}`); exit(SAFE); await cron('exits'); take(); telegram = () => [500]; await say(`/start ${SAFE}_vi`, 2); telegram = () => [200]; clock += 61000; await cron('exits');
{ const m = take(); await cron('exits'); is('whoever joins during an exit hears about it even if the first reply is lost, once', m.length === 1 && m[0].chat_id === 2 && /⚠️ Có người/.test(m[0].text) && !take().length); }

// 1: a language that is not one
fresh(); await say(`/start ${SAFE}_constructor`, 66); await say(`/start ${SAFE}`, 1); is('1: an invented language is not stored', rows('SELECT lang FROM subs').every((x) => x.lang === 'en'));
db.exec("UPDATE subs SET lang = 'constructor' WHERE chat = 66"); take(); exit(SAFE); await cron('exits'); is('1: a bad stored language falls back to English', take().length === 2);
{ words.xx = { ...words.en, exit: () => { throw new Error('broken words'); } }; db.exec("UPDATE subs SET lang = 'xx' WHERE chat = 66"); set(SAFE, { queuedAt: st(SAFE).queuedAt + 60 }); const r = await cron('exits'); delete words.xx; is('1: one message that cannot be built does not stop the others', take().length === 1 && !r.error && r.log.some((x) => /broken words/.test(x)) && !rows('SELECT * FROM safes WHERE open = 1').length); }

// 2: drowning
fresh();
const evil = Array.from({ length: 60 }, (_, i) => A(0x10000 + i)); evil.forEach((s, i) => crowd(s, Array.from({ length: 5 }, (_, k) => 1000 + i * 5 + k)));
crowd(SAFE, [1]); let worst = { out: 0, db: 0, rows: 0 }, heard = [], gen = 0;
const flood = () => { gen++; evil.forEach((s) => set(s, { generation: gen })); }, minute = async () => { clock += 60000; flood(); const r = await cron('exits'); for (const k of Object.keys(worst)) worst[k] = Math.max(worst[k], r[k]); if (r.error) heard.push(r.error); return take(); };
let first = 0; exit(SAFE); for (let i = 1; i <= 40 && !first; i++) if ((await minute()).some((m) => m.chat_id === 1)) first = i;
is(`2: 60 hostile Safes that change every minute: the first alert came in minute ${first}`, first && first <= 20 && !heard.length);
for (let i = 0; i < 30; i++) await minute();
exit(SAFE); let second = 0; for (let i = 1; i <= 30 && !second; i++) if ((await minute()).some((m) => m.chat_id === 1)) second = i;
is(`2: a flood that has gone on for a while delays nobody else (minute ${second})`, second === 1 || second === 2);
is(`2: a flooded run stays small (${worst.out} requests, ${worst.db} database calls, ${worst.rows} rows)`, worst.out <= 45 && worst.db <= 40 && worst.rows <= 40);
// 12: index rows for opening and closing 6 alerts. 36: the most a payment run can write. 15000: a full day of changes by strangers.
is('2: a whole day of flood stays inside the free limit of 100,000 written rows', (worst.rows + 12) * 1440 + 36 * 720 + 15000 < 100000);
fresh(); crowd(SAFE, Array.from({ length: 95 }, (_, i) => i + 1)); exit(SAFE); { const got = []; for (let i = 0; i < 7; i++) { const r = await cron('exits'); got.push(...take()); if (i === 1) set(SAFE, { generation: 1 }); if (r.error) got.push(null); } const ex = got.filter((m) => m && /⚠️/.test(m.text)).map((m) => m.chat_id); is('2: a large crowd is told in turns, everyone once, even if more happens meanwhile', ex.length === 95 && new Set(ex).size === 95); }
fresh(); crowd(SAFE, Array.from({ length: 40 }, (_, i) => i + 1)); exit(SAFE); telegram = (b) => (b.chat_id <= 20 ? [429, {}] : [200]); await cron('exits'); await cron('exits'); is('2: chats that fail do not hold back the others', take().length === 20);
fresh(); for (let i = 0; i < 250; i++) crowd(A(0x20000 + i), [5000 + i]); crowd(SAFE, [1]); exit(SAFE); { let when = 0; for (let i = 1; i <= 4 && !when; i++) { await cron('exits'); if (take().some((m) => m.chat_id === 1)) when = i; } is('2: with more Safes than fit in one run, all get their turn', when === 3); }

fresh(); crowd(SAFE, [1, 2, 3]); set(SAFE, { generation: 1 }); await cron('exits'); take(); clock += DAY * 1000;
{ for (let i = 0; i < 20; i++) { const s = A(0x70000 + i); crowd(s, Array.from({ length: 50 }, (_, k) => 10000 + i * 50 + k)); exit(s); } exit(SAFE); const told = new Set(); let when = 0; for (let i = 1; i <= 60 && !when; i++) { clock += 60000; await cron('exits'); take().forEach((m) => m.chat_id < 9 && told.add(m.chat_id)); if (told.size === 3) when = i; } is(`2: 20 new Safes with crowds do not delay a team that was alerted before (minute ${when})`, when && when <= 5); }

fresh(); { const quietOnes = Array.from({ length: 6 }, (_, i) => A(0x80000 + i)); quietOnes.forEach((s, i) => crowd(s, [900 + i])); crowd(SAFE, [1]); exit(SAFE); let when = 0; for (let i = 1; i <= 10 && !when; i++) { clock += 60000; quietOnes.forEach((s) => set(s, { queuedAt: now(), lastJoint: now(), readyAt: now() + 9 * DAY })); await cron('exits'); if (take().some((m) => m.chat_id === 1)) when = i; } is(`2: Safes that change without news take nobody's place (minute ${when})`, when === 1); }
fresh(); { for (let i = 0; i < 20; i++) { const s = A(0x90000 + i); crowd(s, Array.from({ length: 200 }, (_, k) => 20000 + i * 200 + k)); exit(s); } crowd(SAFE, [1]); exit(SAFE); let when = 0; for (let i = 1; i <= 60 && !when; i++) { clock += 60000; await cron('exits'); if (take().some((m) => m.chat_id === 1)) when = i; } is(`2: older Safes with large crowds do not hold up a new team (minute ${when})`, when && when <= 10); }

// 3, 15: daily database limits
fresh(); for (let i = 0; i < 12; i++) crowd(A(0x30000 + i), Array.from({ length: 35 }, (_, k) => 100 * i + k + 1));
{ const a = await cron('exits'), b = await cron('payments'); is(`3: 420 followers cost ${a.rows} + ${b.rows} rows when nothing happens`, a.rows <= 2 && b.rows <= 11); }
db.exec(`INSERT INTO rate VALUES ('old', 1, 1)`); db.prepare('INSERT INTO retry VALUES (1, ?, ?, 9, 0, 1)').run(SAFE, '[]');
{ const seen = []; const p = DB.prepare; DB.prepare = (s) => { seen.push(s); return p(s); }; await cron('exits'); await cron('payments'); DB.prepare = p; is('15: ordinary runs clean nothing up and never read a whole table', !seen.some((s) => /DELETE FROM (rate|safes)|born </.test(s)) && !seen.some((s) => /^\s*(SELECT|UPDATE|DELETE)/.test(s) && !/FROM runs|FROM retry/.test(s) && rows(`EXPLAIN QUERY PLAN ${s}`).some((x) => /^SCAN (safes|subs)(?! USING)/.test(x.detail)))); }
crowd(OTHER, []); await cron('clean'); is('15: the daily run cleans up', !rows('SELECT * FROM rate').length && !rows('SELECT * FROM retry').length && !rows(`SELECT * FROM safes WHERE safe = '${OTHER}'`).length && rows('SELECT * FROM safes').length === 12);
{ const r = await cron('none'); is('an unknown timer is an error, not silence', /unknown cron/.test(r.error?.message)); }
{ const toml = fs.readFileSync(new URL('../alerts/wrangler.toml', import.meta.url), 'utf8'), l = [...toml.matchAll(/^\s+"([^"]+)",/gm)].map((x) => x[1]); is('5: exits and payments have timers of their own', l.length === 3 && Object.values(CRON).every((c) => l.includes(c)) && new Set(l).size === 3); }

// 5: isolation
fresh(); crowd(SAFE, [1]); queue(await propose({ to: PAYEE, value: 1n, nonce: 7n }));
{ const r = await cron('exits'); is('5: the exit run never touches payments', r.service === 0 && r.out === 1); service = () => { throw new Error('gone'); }; exit(SAFE); await cron('payments'); await cron('exits'); is('5: payments failing leaves exits alone', take().length === 1); }

// ------------------------------------------------------------------------------------------------------------ payments
fresh(); await say(`/start ${SAFE}`); await say(`/start ${SAFE}_vi`, 2); take();
queue(await propose({ to: PAYEE, value: 25n * 10n ** 17n, nonce: 7n })); await cron('payments');
{ const m = take(); is('a waiting payment, with its real amount', m.length === 2 && m[0].text.includes('2.5 OKB') && m[1].text.includes('2,5 OKB') && !m[0].text.includes('PAY ME') && m[0].reply_markup.inline_keyboard[0][0].url.includes(`/tx/${items.get(SAFE)[0].safeTxHash}`)); }
await cron('payments'); is('once per payment', !take().length);
await say(`/start ${SAFE}`, 3); take(); await cron('payments'); { const m = take(); is('a new follower still hears about a payment others know', m.length === 1 && m[0].chat_id === 3); }
queue(await propose({ to: PAYEE, value: 1n, nonce: 8n }, null)); await cron('payments'); is('nobody signed it: silence', !take().length);
queue(await propose({ to: PAYEE, value: 1n, nonce: 8n }, stranger)); await cron('payments'); is('a signature that is not the owner’s: silence', !take().length);
queue({ ...(await propose({ to: PAYEE, value: 1n, nonce: 9n })), value: '999' }); await cron('payments'); is('a record that lies about its hash: silence', !take().length);
queue(await propose({ to: PAYEE, value: 1n, nonce: 9n }, owner, SAFE, true)); await cron('payments'); is('an eth_sign signature counts', take().length === 3);
{ const it = await propose({ to: PAYEE, value: 1n, nonce: 10n }); queue(it); decisions.set(it.safeTxHash, 0xffffffffffffn); await cron('payments'); is('already approved: silence', !take().length); decisions.set(it.safeTxHash, 1n << 49n); await cron('payments'); is('already refused: silence', !take().length); }
queue(await propose({ to: PAYEE, value: 0n, data: '0xdeadbeef', nonce: 11n })); await cron('payments'); is('unreadable is said to be unreadable', /cannot be fully read/.test(take()[0].text));
queue(await propose({ to: PAYEE, value: 0n, data: `0x${'ab'.repeat(5000)}`, nonce: 11n })); await cron('payments'); is('a very long one is announced without reading it here', /long list/.test(take()[0].text));

// 6: junk in front
fresh(); crowd(SAFE, [1]);
{ const junk = await Promise.all(Array.from({ length: 24 }, (_, i) => propose({ to: PAYEE, value: BigInt(i + 1), nonce: 7n }, null))), refused = await Promise.all(Array.from({ length: 20 }, (_, i) => propose({ to: PAYEE, value: BigInt(i + 99), nonce: 7n }))); refused.forEach((x) => decisions.set(x.safeTxHash, 1n << 50n)); queue(...junk, ...refused, await propose({ to: PAYEE, value: 5n * 10n ** 18n, nonce: 8n })); let got = []; for (let i = 0; i < 3; i++) { await cron('payments'); got.push(...take()); } is('6: 44 unsigned or refused items do not hide the payment behind them', got.length === 1 && got[0].text.includes('5 OKB')); }
{ queue(...(await Promise.all(Array.from({ length: 7 }, (_, i) => propose({ to: PAYEE, value: BigInt(i + 1), nonce: 9n + BigInt(i) }))))); await cron('payments'); const [a] = take(); await cron('payments'); const [b] = take(); is('6: many at once: five in one message, the rest next time', a.reply_markup.inline_keyboard.length === 5 && b.reply_markup.inline_keyboard.length === 2 && a.text.includes('No. 9') && b.text.includes('No. 15')); }
{ queue(...(await Promise.all(Array.from({ length: 160 }, (_, i) => propose({ to: PAYEE, value: BigInt(i + 1), nonce: 20n }))))); const seen = []; for (let i = 0; i < 60; i++) { await cron('payments'); for (const m of take()) seen.push(...m.reply_markup.inline_keyboard.map((k) => k[0].url)); } is(`6: 160 junk payments: ${seen.length} links, none twice, and what is remembered stays small`, seen.length === new Set(seen).size && seen.length >= 90 && rows('SELECT paid FROM subs')[0].paid.split(',').length <= 102); }
fresh(); crowd(SAFE, [1]); db.exec("INSERT INTO subs (chat, safe, lang) SELECT 2, safe, 'vi' FROM safes");
{ const junk = [], hash = (v, nonce = 7n) => safeTxHash(SAFE, plainTx({ to: PAYEE, value: v, nonce })); let v = 1n;
  for (; junk.length < 100; v++) if (hash(v).startsWith('0x0')) junk.push(await propose({ to: PAYEE, value: v, nonce: 7n }));
  queue(...junk); for (let i = 0; i < 40; i++) await cron('payments'); const before = take().filter((m) => m.chat_id === 1);
  while (hash(v).startsWith('0x0')) v++;
  const real = await propose({ to: PAYEE, value: v, nonce: 7n }), next = await propose({ to: PAYEE, value: 5n, nonce: 8n });
  queue(...junk, real, next); for (let i = 0; i < 12; i++) await cron('payments'); const m = take();
  is('6: 100 junk payments with low hashes cannot silence a real one: one message says the list is incomplete', before.flatMap((x) => x.reply_markup.inline_keyboard).length === 100 && m.length === 2 && /more waiting payments than/.test(m[0].text) && /quá nhiều khoản/.test(m[1].text) && m[0].reply_markup.inline_keyboard[0][0].url === `https://app/app.html#/${SAFE}`);
  service = () => new Response(`{"results":[],"x":"${'a'.repeat(700000)}"}`); await turns(8); is('6: a full list does not hide the note about a page that is too large', take().filter((x) => /too large/.test(x.text)).length === 1); }
service = (u) => new Response(`{"results":[],"x":"${'a'.repeat(700000)}"}`); fresh(); crowd(SAFE, [1]); service = () => new Response(`{"results":[],"x":"${'a'.repeat(700000)}"}`); await turns(8); { const m = take(); is('6: a page made too large to read is announced, once', m.length === 1 && /too large/.test(m[0].text)); }

// CPU
fresh(); const large = Array.from({ length: 5 }, (_, i) => A(0x60000 + i)); large.forEach((s, i) => crowd(s, [i + 1]));
{ const asked = []; service = (u) => { asked.push(u.match(/safes\/(0x\w+)/)[1]); return new Response(`{"results":[],"next":"more","x":"${'a'.repeat(240000)}"}`); }; await turns(3); asked.splice(0); await turns(1); const one = new Set(asked).size; await turns(20); is(`5: Safes with large pages do not share a run (${one} in the first), and each gets a turn`, one === 1 && new Set(asked).size === 5); }
fresh(); crowd(SAFE, [1]); queue(await propose({ to: PAYEE, value: 0n, data: `0x${'ab'.repeat(50000)}`, nonce: 7n }), await propose({ to: PAYEE, value: 9n * 10n ** 18n, nonce: 8n })); await turns(4); { const [m] = take(); await turns(4); is('5: a payment too large to check is mentioned, not hashed, and hides nothing', /too large/.test(m.text) && m.text.includes('9 OKB') && !/long list/.test(m.text) && !take().length); }

// 7
fresh(); crowd(SAFE, [1]);
{ const mix = batch([{ to: USDT0, data: encodeFunctionData({ abi: parseAbi(['function transfer(address,uint256)']), args: [PAYEE, 1000000n] }) }, { to: USDT0, data: encodeFunctionData({ abi: parseAbi(['function approve(address,uint256)']), args: [OTHER, maxUint256] }) }, { to: CORE, data: encode('setPayee', [USDT0, PAYEE, 5n, 2, 30000]) }]); queue(await propose({ ...mix, nonce: 7n })); await cron('payments'); const [m] = take(); is('7: a payment mixed with permissions says so', m.text.includes('1 USDT0') && /changes settings or permissions/.test(m.text)); }
queue(await propose({ to: PAYEE, value: 3n, nonce: 8n })); await cron('payments'); is('7: a plain payment does not', !/changes settings/.test(take()[0].text));

// 8
fresh(); await say(`/start ${SAFE}`, -5); await say(`/start ${SAFE}`, 2); take(); exit(SAFE); telegram = (b) => (b.chat_id === -5 ? [400, { description: 'Bad Request: group chat was upgraded to a supergroup chat', parameters: { migrate_to_chat_id: -1005 } }] : [200]);
await cron('exits'); is('8: a group that became a supergroup still hears the alert', take().map((m) => m.chat_id).sort().join() === '-1005,2' && rows('SELECT chat FROM subs').some((x) => x.chat === -1005) && !rows('SELECT * FROM subs WHERE chat = -5').length);
fresh(); await say(`/start ${SAFE}`, -5); await say(`/start ${SAFE}`, -1005); take(); await post({ chat: { id: -5, type: 'group' }, from: { id: 7 }, migrate_to_chat_id: -1005 }); is('8: Telegram’s own notice of the move is followed, without doubles', rows('SELECT chat FROM subs').map((x) => x.chat).join() === '-1005');
telegram = () => [400, { description: 'Bad Request: chat not found' }]; exit(SAFE); await cron('exits'); is('8: a chat that no longer exists is forgotten', !rows('SELECT * FROM subs').length);
fresh(); crowd(SAFE, [1, 2]); exit(SAFE); telegram = (b) => (b.chat_id === 1 ? [400, { description: 'Bad Request: odd' }] : [200]); { const r = await cron('exits'); is('8: any other refusal is logged and holds nobody back', take().length === 1 && r.log.some((x) => /odd/.test(x)) && !rows('SELECT * FROM retry').length); }
fresh(); crowd(SAFE, [1]); telegram = () => [403]; exit(SAFE); await cron('exits'); is('a chat that blocked the bot is forgotten', !rows('SELECT * FROM subs').length);

// 9
fresh(); await cron('exits'); await cron('payments'); is('9: healthy with nobody following', (await health()).status === 200);
crowd(SAFE, [1]); await cron('payments'); is('9: healthy after a good read', (await health()).status === 200);
for (const [what, f] of [['429', () => json({}, 429)], ['404', () => json({}, 404)], ['a new format', () => json({ rows: [] })], ['a web page', () => new Response('<html>')]]) { service = f; const r = await cron('payments'); is(`9: Safe’s service answers with ${what}: the run fails`, /payments/.test(r.error?.message)); }
crowd(OTHER, []); db.exec(`UPDATE runs SET ok = ok - 1000 WHERE name = 'payments'`); await cron('payments'); { const h = await health(); is('9: and health says so, even next to a Safe without followers', h.status === 503 && /payments/.test(h.problems.join())); }
service = () => null; await cron('payments'); is('9: health recovers', (await health()).status === 200);
db.exec(`UPDATE runs SET ok = ok - 1000 WHERE name = 'exits'`); is('9: health notices that exits are not checked', /exits/.test((await health()).problems.join())); await cron('exits');
telegram = () => [500]; exit(SAFE); await cron('exits'); db.exec(`UPDATE runs SET mute = mute - 1000`); is('9: health notices that Telegram takes nothing', (await health()).status === 503); telegram = () => [200]; db.exec('UPDATE retry SET due = 0'); await cron('exits'); is('9: and that it works again', (await health()).status === 200);
fresh(); await say(`/start ${SAFE}`); telegram = () => [500]; exit(SAFE); await cron('exits'); db.exec('UPDATE runs SET mute = mute - 1000'); await cron('exits'); is('9: while an alert still waits, health keeps saying so', (await health()).status === 503); telegram = () => [200]; await say('/stop'); await say(`/start ${SAFE}`); await cron('exits'); await cron('payments'); is('9: nothing waits any more: health recovers without a new alert', (await health()).status === 200);
dbDown = true; is('9: health without a database is 503', (await health()).status === 503); dbDown = false;

// 14
fresh(); crowd(SAFE, [1]); const pay = 5n * 10n ** 18n; queue(await propose({ to: PAYEE, value: pay, nonce: 7n }));
const budget = ruleId.payee(SAFE, 0, zeroAddress, PAYEE); rules.set(budget, pay); await cron('payments'); is('14: covered by a regular payment: silence', !take().length);
rules.set(budget, pay - 1n); await cron('payments'); is('14: one unit over the budget: told', take().length === 1);
{ const t = await propose({ to: USDT0, data: encodeFunctionData({ abi: parseAbi(['function transfer(address,uint256)']), args: [PAYEE, 9n] }), nonce: 8n }); queue(t); rules.set(ruleId.payee(SAFE, 0, USDT0, PAYEE), 9n); await cron('payments'); is('14: a token budget covers a token payment', !take().length); }
{ const roll = batch([{ to: PAYEE, value: 1n }, { to: OTHER, value: 2n }]), t = await propose({ ...roll, nonce: 9n }); queue(t); rules.set(ruleId.order(SAFE, 0, roll), 1n); await cron('payments'); is('14: an approved list covers itself', !take().length); { const big = batch(Array.from({ length: 60 }, (_, i) => ({ to: PAYEE, value: BigInt(i + 1) }))); const x = await propose({ ...big, nonce: 9n }); queue(x); rules.set(ruleId.order(SAFE, 0, big), 1n); await cron('payments'); is('14: so does a long one', !take().length); queue(t); } set(SAFE, { contestedSince: 2000 }); await cron('payments'); is('14: not while rules are frozen', take().length === 1); set(SAFE, { contestedSince: 0 }); }
queue(await propose({ to: OTHER, value: 77n, nonce: 10n })); set(SAFE, { policy: zeroAddress }); { const r = await cron('payments'); is('14: protection is off: silence, and no request to Safe’s service', !take().length && r.service === 0); } protect(SAFE); await cron('payments'); is('14: on again: told, the chat was kept', take().length === 1);

// 4: the worst case, and turns
fresh(); const busy = Array.from({ length: 14 }, (_, i) => A(0x40000 + i)); let id = 1; for (const s of busy) { crowd(s, Array.from({ length: 4 }, () => id++)); items.set(s, await Promise.all(Array.from({ length: 25 }, (_, i) => propose({ to: PAYEE, value: BigInt(i + 1), nonce: 7n }, owner, s)))); }
{ let most = 0, dbMost = 0, rowMost = 0, failed = 0; const told = new Set(); for (let i = 0; i < 8; i++) { const r = await cron('payments'); most = Math.max(most, r.out); dbMost = Math.max(dbMost, r.db); rowMost = Math.max(rowMost, r.rows); failed += r.log.length + !!r.error; for (const m of take()) told.add(m.chat_id); } is(`4: 14 busy Safes: every follower is told within eight runs, at most ${most} requests, ${dbMost} database calls, ${rowMost} rows`, told.size === 56 && most <= 45 && dbMost <= 60 && rowMost <= 36 && !failed); }
{ let most = 0, calls = 0; const f = globalThis.fetch; globalThis.fetch = (u, o) => (u === env.RPC && ++calls % 3 ? (used.out++, Promise.resolve(json({ error: { message: 'busy' } }))) : f(u, o)); telegram = (b) => [400, { parameters: { migrate_to_chat_id: b.chat_id + 100000 } }]; for (let i = 0; i < 2; i++) most = Math.max(most, (await cron('payments')).out); busy.forEach((s) => exit(s)); for (let i = 0; i < 2; i++) most = Math.max(most, (await cron('exits')).out); globalThis.fetch = f; is(`4: with every read retried and every chat moved, still ${most} requests at most`, most <= 45 && most > 20); }
reset(); is('4: a run that has used its requests cannot make another', await ask({ left: 0 }, env.RPC, {}).then(() => false, () => used.out === 0));
fresh(); crowd(OTHER, [9]); crowd(SAFE, [1]); { const f = DB.batch; let hit = 0; DB.batch = async (l) => { if (l[0].a[0] === OTHER && /paid FROM subs/.test(l[0].sql)) { hit++; await new Promise(() => {}); } return f(l); }; queue(await propose({ to: PAYEE, value: 1n, nonce: 7n })); void worker.scheduled({ cron: CRON.payments }, env); await new Promise((r) => setTimeout(r, 200)); await Promise.race([cron('payments'), new Promise((r) => setTimeout(r, 1000))]); DB.batch = f; is('4: a Safe that kills a run does not hold the next run', hit === 1 && take().some((m) => m.chat_id === 1)); }
fresh(); crowd(SAFE, [1, ...Array.from({ length: 60 }, (_, i) => i + 100)]); { queue(await propose({ to: PAYEE, value: 1n, nonce: 7n })); await cron('payments'); const one = take().some((m) => m.chat_id === 1); const all = new Set(); for (let i = 0; i < 12; i++) { await cron('payments'); take().forEach((m) => all.add(m.chat_id)); } queue(await propose({ to: PAYEE, value: 2n, nonce: 8n })); await cron('payments'); is('a crowd on one Safe: the oldest follower first, the crowd in turns', one && take().some((m) => m.chat_id === 1) && all.size === 51 && !all.has(1)); }

// -------------------------------------------------------------------------------------------------------------- limits
fresh(); { for (let i = 0; i < 40; i++) { await say(`/start ${SAFE}`); await say('/stop'); } is('one person can make only so many changes a day', rows(`SELECT n FROM rate WHERE who = 'user:1'`)[0].n === 20 && take().some((m) => /tomorrow/.test(m.text))); await say(`/start ${SAFE}`); is('and past the limit a message writes nothing', used.rows === 0); await say(`/start ${SAFE}`, 2); is('others are not affected', rows('SELECT chat FROM subs').map((x) => x.chat).join() === '2'); await say(`/start ${SAFE}`, 2); is('asking again for the same costs nothing', used.rows === 0); }
fresh(); for (let i = 0; i < 20; i++) for (let k = 100; k < 155; k++) await say(`/start ${SAFE}${i % 2 ? '_vi' : ''}`, k); take(); await say(`/start ${SAFE}`, 1); is('strangers who keep switching language lock nobody out', /You will hear/.test(take()[0].text));
fresh(); for (let i = 0; i < 20; i++) for (let k = 100; k < 155; k++) { await say(`/start ${SAFE}`, k); await say('/stop', k); } take(); await say(`/start ${SAFE}`, 1); is('nor do strangers who keep joining and leaving', /You will hear/.test(take()[0].text));
fresh(); crowd(SAFE, Array.from({ length: 300 }, (_, i) => i + 1000)); take(); await say(`/start ${SAFE}`, 3); is('strangers cannot fill up a Safe', /You will hear/.test(take()[0].text));
fresh(); for (let i = 0; i < 11; i++) { protect(A(0x50000 + i)); await say(`/start ${A(0x50000 + i)}`); } is('ten Safes in one chat', /already follow 10/.test(take().at(-1).text) && rows('SELECT * FROM subs').length === 10);
fresh(); await say(`/start ${SAFE}`, -5); take(); await say('/stop', -5, { from: { id: 8 } }); is('in a group only admins can stop alerts', /Only group admins/.test(take()[0].text) && rows('SELECT * FROM subs').length === 1); await say('/stop', -5, { sender_chat: { id: -5 } }); is('an anonymous admin is asked to use their name', /anonymous/.test(take()[0].text)); await say('hello', -5); is('talk in a group is ignored', !take().length && used.out === 0); await say('/stop@some_bot', -5); is('an admin can', !rows('SELECT * FROM subs').length);
fresh(); await say(`/start ${SAFE}`); take(); await say('/stop'); is('stop works', /off/.test(take()[0].text) && !rows('SELECT * FROM subs').length);
fresh(); { for (let i = 0; i < 100; i++) crowd(A(0xa0000 + i), [3000 + i]); crowd(SAFE, [1]); queue(await propose({ to: PAYEE, value: 10n ** 18n, nonce: 7n })); service = (u) => (u.includes(SAFE) ? null : new Response(new ReadableStream({ start(c) { const b = new TextEncoder().encode(`{"results":[],"next":"more","x":"${'a'.repeat(240000)}"}`); for (let i = 0; i < b.length; i += 16384) c.enqueue(b.slice(i, i + 16384)); c.close(); } }))); let first = 0, second = 0; for (let i = 1; i <= 60 && !first; i++) { await turns(1); if (take().some((m) => m.chat_id === 1)) first = i; } queue(await propose({ to: PAYEE, value: 2n * 10n ** 18n, nonce: 8n })); for (let i = 1; i <= 60 && !second; i++) { await turns(1); if (take().some((m) => m.chat_id === 1)) second = i; } is(`5: 100 Safes with large pages do not set the pace (run ${first}, later run ${second})`, first && first <= 45 && second && second <= 2); }
fresh(); for (let i = 0; i < 26; i++) for (let k = 0; k < 10; k++) { await say(`/start ${SAFE}`, 7000 + i); await say('/stop', 7000 + i); } await say(`/start ${SAFE}`, 7); await say(`/start ${SAFE}`, -9); is('6: someone who tries it privately and then adds the group is let in', rows('SELECT chat FROM subs').length === 2);
is('both languages say the same things', Object.keys(words.en).sort().join() === Object.keys(words.vi).sort().join());
console.log(`\nalerts ${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
