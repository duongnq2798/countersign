// The alert service against a real SQLite, with X Layer, Safe's service and Telegram played by this file.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { decodeFunctionData, encodeAbiParameters, encodeEventTopics, encodeFunctionResult, getAddress, pad, parseAbi, toHex, zeroAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import worker, { watchChain, watchPayments } from '../alerts/worker.js';
import { abi } from '../core/countersign.js';
import { plainTx, safeTxHash, safeTxTypedData } from '../core/safe-tx.js';

let bad = 0, n = 0; const is = (l, x) => { n++; if (!x) bad++; console.log(x ? 'pass' : 'FAIL', l); };
const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync(new URL('../alerts/schema.sql', import.meta.url), 'utf8'));
const DB = { prepare: (sql) => ({ bind: (...a) => ({ run: async () => db.prepare(sql).run(...a), all: async () => ({ results: db.prepare(sql).all(...a) }), first: async () => db.prepare(sql).get(...a) ?? null }) }) };
const CORE = getAddress(pad('0xc0de', { size: 20 })), SAFE = getAddress(pad('0x5afe', { size: 20 })), OTHER = getAddress(pad('0x07e4', { size: 20 })), PAYEE = getAddress(pad('0xbeef', { size: 20 })), owner = privateKeyToAccount(generatePrivateKey());
const env = { DB, CORE, HANDLER: pad('0x44', { size: 20 }), RPC: 'http://rpc', APP: 'https://app/app.html', TELEGRAM_TOKEN: 'T', TELEGRAM_SECRET: 'S' };
let head = 1000, logs = [], out = [], telegram = 200, items = [], decision = 0n, seenBlocks = [], rpcDown = false;
const safeAbi = parseAbi(['function nonce() view returns (uint256)', 'function getOwners() view returns (address[])']), json = (x, status = 200) => new Response(JSON.stringify(x), { status });
globalThis.fetch = async (url, o) => {
  if (url.startsWith('https://api.telegram.org')) { const b = JSON.parse(o.body); if (telegram === 200) out.push(b); return json({}, telegram); }
  if (url.startsWith('https://api.safe.global')) return json({ results: url.includes(SAFE) ? items : [], next: null });
  if (rpcDown) return json({ error: { message: 'busy' } });
  const { method, params } = JSON.parse(o.body);
  if (method === 'eth_blockNumber') return json({ result: toHex(head) });
  if (method === 'eth_getLogs') { const a = Number(params[0].fromBlock), b = Number(params[0].toBlock); if (b - a >= 100) return json({ error: { message: 'range' } }); seenBlocks.push([a, b]); return json({ result: logs.filter((l) => l.block >= a && l.block <= b) }); }
  const { to, data } = params[0], a = getAddress(to) === CORE ? abi : safeAbi, d = decodeFunctionData({ abi: a, data });
  const v = { state: () => (d.args[0] === SAFE ? [PAYEE, 0, 1, 0] : [zeroAddress, 0, 0, 0]), decision: () => decision, nonce: () => 7n, getOwners: () => [owner.address] }[d.functionName]();
  return json({ result: encodeFunctionResult({ abi: a, functionName: d.functionName, result: v }) });
};
const event = (eventName, args, block, data) => ({ block, transactionHash: toHex(Math.floor(Math.random() * 1e15), { size: 32 }), logIndex: '0x0', topics: encodeEventTopics({ abi, eventName, args }), data });
const say = (text, chat = 1, secret = 'S', lang = 'en') => worker.fetch(new Request('https://w/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': secret }, body: JSON.stringify({ message: { chat: { id: chat }, from: { language_code: lang }, text } }) }), env);
const propose = async (tx, signed = true) => { const t = plainTx(tx), hash = safeTxHash(SAFE, t); return { ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === 'bigint' ? String(v) : v])), safe: SAFE, safeTxHash: hash, origin: 'PAY ME', confirmations: signed ? [{ signature: await owner.signTypedData(safeTxTypedData(SAFE, t)) }] : [] }; };
const take = () => out.splice(0);

is('a stranger cannot pose as Telegram', (await say(`/start ${SAFE}`, 1, 'x')).status === 403 && !take().length);
await say(`/start ${OTHER}`); is('an unprotected Safe is not followed', /not protected/.test(take()[0].text));
await say(`/start ${SAFE}`); await say(`/start ${SAFE}_vi`, 2); { const [a, b] = take(); is('two chats follow, each in its language', /waiting for approval/.test(a.text) && /chờ duyệt/.test(b.text)); }
await say('hi'); is('anything else gets help', /Safety/.test(take()[0].text));
await watchChain(env); is('starts at the present, not at block zero', seenBlocks.length === 1 && seenBlocks[0][0] === 997);
head = 1250; const ready = 1800000000;
logs = [event('EscapeQueued', { safe: SAFE, newPolicy: zeroAddress }, 1050, encodeAbiParameters([{ type: 'uint256' }], [BigInt(ready)])), event('EscapeQueued', { safe: OTHER, newPolicy: zeroAddress }, 1051, encodeAbiParameters([{ type: 'uint256' }], [1n]))];
telegram = 500; await watchChain(env); is('Telegram down: the blocks are kept for later', !take().length && db.prepare('SELECT block FROM cursor').get().block === 997);
telegram = 200; await watchChain(env); { const m = take(); is('both chats hear about the exit, the other Safe’s does not leak', m.length === 2 && m.every((x) => x.text.includes('⚠️')) && m[0].text.includes('object now') && m[0].reply_markup.inline_keyboard[0][0].url === `https://app/app.html#/${SAFE}/safety`); }
is('never asks for more than 100 blocks, misses none', db.prepare('SELECT block FROM cursor').get().block === 1247);
await watchChain(env); is('not told twice', !take().length);
head = 5000; logs = [event('Vetoed', { safe: SAFE }, 4900, encodeAbiParameters([{ type: 'uint256' }, { type: 'uint8' }], [BigInt(ready), 1])), event('Left', { safe: SAFE }, 4901, '0x')];
for (let i = 0; i < 4; i++) await watchChain(env); is('catches up after a long pause', take().length === 4 && db.prepare('SELECT block FROM cursor').get().block === 4997);
rpcDown = true; let threw = false; await worker.scheduled({}, env).catch(() => { threw = true; }); rpcDown = false; is('a failed run is reported as failed', threw);

items = [await propose({ to: PAYEE, value: 25n * 10n ** 17n, nonce: 7n })]; await watchPayments(env);
{ const m = take(); is('a waiting payment, with its real amount', m.length === 2 && m[0].text.includes('2.5 OKB') && m[1].text.includes('2,5 OKB') && !m[0].text.includes('PAY ME') && m[0].reply_markup.inline_keyboard[0][0].url.includes(`/tx/${items[0].safeTxHash}`)); }
await watchPayments(env); is('once per payment', !take().length);
items = [await propose({ to: PAYEE, value: 1n, nonce: 8n }, false)]; await watchPayments(env); is('nobody signed it: silence', !take().length);
items = [{ ...(await propose({ to: PAYEE, value: 1n, nonce: 9n })), value: '999' }]; await watchPayments(env); is('a record that lies about its hash: silence', !take().length);
items = [await propose({ to: PAYEE, value: 1n, nonce: 10n })]; decision = 0xffffffffffffn; await watchPayments(env); is('already approved: silence', !take().length); decision = 0n;
items = [await propose({ to: PAYEE, value: 0n, data: '0xdeadbeef', nonce: 11n })]; await watchPayments(env); is('unreadable is said to be unreadable', /cannot be fully read/.test(take()[0].text));
telegram = 403; items = [await propose({ to: PAYEE, value: 5n, nonce: 12n })]; await watchPayments(env); telegram = 200; is('a chat that blocked the bot is forgotten', db.prepare('SELECT COUNT(*) AS n FROM subs').get().n === 0);
await say(`/start ${SAFE}`); take(); await say('/stop'); is('stop works', /off/.test(take()[0].text) && db.prepare('SELECT COUNT(*) AS n FROM subs').get().n === 0);
const h = await worker.fetch(new Request('https://w/health'), env); is('health tells how far behind it is', h.status === 200 && (await h.json()).behind === 3);
console.log(`\nalerts ${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
