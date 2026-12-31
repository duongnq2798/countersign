// The mainnet demo: the visitor's code against the relay's code, on a private copy of X Layer and on live state (read-only).
// Three independent parts, run at the same time. `node test/live.mjs refuse` runs one of them.
import { spawn } from 'node:child_process';
import { decodeErrorResult, decodeFunctionResult, encodeFunctionData, getAddress, parseAbi, parseTransaction, toHex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import fs from 'node:fs';
import * as C from '../core/countersign.js';
import * as L from '../core/live.js';
import { safeTxHash } from '../core/safe-tx.js';
import { LIMITS, chainRpc, makeLive } from '../relay/live.js';
import { makeRun, openTicket, readTicket } from '../web/src/live/engine.js';
import { pq } from '../web/src/pq.js';

const PARTS = ['visit', 'refuse', 'limits'], part = process.argv[2];
if (!part) {
  const codes = await Promise.all(PARTS.map((p) => new Promise((ok) => { let out = ''; const c = spawn(process.execPath, [process.argv[1], p]); c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('close', (code) => { console.log(`== ${p}\n${out}`); ok(code); }); })));
  process.exit(codes.some(Boolean) ? 1 : 0);
}
let bad = 0, n = 0;
const is = (label, cond, extra = '') => { n++; if (!cond) bad++; console.log(`${cond ? 'pass' : 'FAIL'}  ${label} ${cond ? '' : extra}`); };
const live = JSON.parse(fs.readFileSync(new URL('../web/src/app/addresses.json', import.meta.url))), PORT = 8551 + PARTS.indexOf(part), url = `http://127.0.0.1:${PORT}`;
is('the relay talks to the live contracts', live.core === L.CORE && live.handler === L.HANDLER);

const chain = spawn(process.execPath, ['scripts/devchain.mjs'], { cwd: new URL('../', import.meta.url), env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
process.on('exit', () => chain.kill());
await new Promise((ok, no) => { chain.stdout.on('data', (d) => String(d).includes('Countersign 0x') && ok()); chain.on('exit', () => no(new Error('test chain stopped'))); });

const raw = chainRpc(url), rpc = async (m, p) => { try { return await raw(m, p); } catch (e) { if (e.data) { try { const d = decodeErrorResult({ abi: C.abi, data: e.data }); e.reason = d.errorName === 'Error' ? d.args[0] : d.errorName; } catch { /* not ours */ } } throw e; } };
const { core, handler } = await rpc('dev_info'), key = generatePrivateKey(), payer = privateKeyToAccount(key).address;
await rpc('dev_fund', [payer, toHex(10n ** 16n)]);
const loose = { ...LIMITS, visitor: 1000, visitorAll: 1000 }, relay = makeLive({ key, rpc: raw, core, handler, limits: loose });
const post = (to, body, headers = {}) => to(new Request('http://x/api/live', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
const asking = (to) => async (body) => { const r = await post(to, body), d = await r.json(); if (!r.ok) throw new Error(d.error); return d; };
const why = (p) => p.then((x) => `accepted ${JSON.stringify(x)}`, (e) => e.message);
const sentBefore = async () => (await rpc('dev_sent')).length;

let last; const ask = async (b) => { last = b; return asking(relay)(b); };
if (part === 'visit') {
// ---- one whole visit
const hello = await (await relay(new Request('http://x/api/live'))).json();
is('says it is ready and who pays', hello.ready && hello.payer === payer, JSON.stringify(hello));
const run = await makeRun({ rpc, ask, pq, core, handler, payer });
const opened = await run.open(), openBody = last;
is('one transaction opens a protected Safe with the loan in it', opened.ok && opened.left === L.LOAN);
is('no private key ever goes to the relay', !run.owners.some((o) => JSON.stringify(openBody).includes(o.key.slice(2))) && Object.keys(openBody).sort().join() === 'do,owners,paper,paperProof,phone,phoneProof,safe,salt,signatures');
is('asking again opens nothing new', (await asking(relay)(openBody)).tx === null);
is('and still finds the first one', (await run.open()).tx === opened.tx);
const state = decodeFunctionResult({ abi: C.abi, functionName: 'state', data: await rpc('eth_call', [{ to: core, data: C.encode('state', [run.safe]) }, 'latest']) });
is('the keys on-chain are the visitor’s', state[0] === run.policy);
for (const kind of L.THEFTS) { const r = await run.steal(kind); is(`theft (${kind}) is a failed transaction, for the right reason`, !r.ok && r.reason === 'PostQuantumApprovalRequired' && r.left === L.LOAN, JSON.stringify(r, (_, v) => String(v))); }
const stealBody = last;
is('not approved yet', (await run.approved()) === null);
const paid = await run.approve(), payBody = last;
is('the approved payment runs and gives the loan back', paid.ok && paid.left === 0n && paid.bytes === 3309);
is('the page notices a payment approved elsewhere', (await run.approved())?.tx === paid.tx);
is('a second payment is not paid for', (await why(asking(relay)(payBody))) === 'done');
is('nor another theft on an empty Safe', (await why(asking(relay)(stealBody))) === 'done');

// ---- the visitor's phone
const run2 = await makeRun({ rpc, ask, pq, core, handler, payer }); await run2.open();
const ticket = readTicket(run2.ticket());
is('the phone’s ticket reads back', ticket.safe === run2.safe && ticket.payer === payer && run2.ticket().length < 330);
is('a damaged ticket is not read', readTicket(run2.ticket().slice(0, -4)) === null && readTicket('%%%') === null && readTicket('') === null);
const phone = await openTicket({ rpc, ask, pq, core }, ticket);
is('the phone sees an open payment', (await phone.done()) === false && phone.amount === L.LOAN);
is('and approves it', (await phone.approve()).ok && (await run2.approved()).ok && (await phone.done()));
}
const flip = (h) => h.slice(0, -2) + (h.endsWith('00') ? '01' : '00');
const fresh = await makeRun({ rpc, ask: async (b) => { last = b; throw new Error('kept'); }, pq, core, handler, payer }); await fresh.open().catch(() => {}); const unsent = last;
if (part === 'refuse') {
// ---- what the relay refuses to pay for
const run3 = await makeRun({ rpc, ask, pq, core, handler, payer }); await run3.open(); const open3 = last;
await run3.steal('drain'); const steal3 = last; await run3.approve().catch(() => {}); const pay3 = last, run4 = await makeRun({ rpc, ask, pq, core, handler, payer }); await run4.open(); await run4.steal('drain'); const steal4 = last, before = await sentBefore(), other = privateKeyToAccount(generatePrivateKey()).address;
const refused = async (label, body, want = 'bad', headers) => { const r = await post(relay, body, headers), d = await r.json().catch(() => ({})); is(`refuses: ${label}`, !r.ok && d.error === want, `${r.status} ${JSON.stringify(d)}`); };
await refused('a call of the visitor’s own', { do: 'steal', to: other, data: '0x', ...steal4, kind: 'call' });
await refused('an unknown action', { do: 'send' }); await refused('an inherited name', { do: 'constructor' }); await refused('no object', '[]'); await refused('null', 'null'); await refused('broken text', '{'); await refused('a huge body', `{"x":"${'a'.repeat(50000)}"}`);
await refused('a form post', JSON.stringify(steal4), 'bad', { 'content-type': 'text/plain' });
await refused('bad owner signatures', { ...steal4, signatures: flip(steal4.signatures) });
await refused('signatures for another thief', { ...steal4, thief: other });
await refused('a Safe that is not protected', { ...steal3, safe: other });
await refused('the contract itself as the Safe', { ...steal3, safe: core });
await refused('one signature', { ...steal4, signatures: steal4.signatures.slice(0, 132) });
await refused('a wrong approval', { ...pay3, safe: run4.safe });
await refused('one owner twice', { ...open3, owners: [open3.owners[0], open3.owners[0]] }); await refused('three owners', { ...open3, owners: [...open3.owners, other] });
await refused('a field of the wrong length', { ...open3, salt: '0x01' }); await refused('text instead of a key', { ...open3, phone: { length: 3906 } });
for (const f of ['phoneProof', 'paperProof', 'signatures']) await refused(`setup with a changed ${f}`, { ...unsent, [f]: flip(unsent[f]) });
await refused('setup for another address', { ...unsent, safe: other });
is('none of that was sent', (await sentBefore()) === before, `${before} -> ${await sentBefore()}`);
await rpc('dev_advance', [L.SESSION + 60]);
await refused('a session that is over', steal4, 'late');
}
if (part === 'limits') {

// ---- limits, read from the chain
const fake = (o) => makeLive({ key, core, handler, limits: { ...LIMITS, ...o.limits }, rpc: async (m, p) => (m === 'eth_blockNumber' ? toHex(100000) : m === 'eth_getTransactionCount' ? toHex(p[1] === 'pending' ? o.all : p[1] === toHex(100000 - 3600) ? o.hour : o.day) : m === 'eth_getBalance' ? toHex(o.balance ?? 10n ** 16n) : m === 'eth_gasPrice' ? toHex(o.price ?? 20000001n) : raw(m, p)) });
const status = async (o) => (await (await fake(o)(new Request('http://x/'))).json()).why;
is('ready under the limits', (await status({ all: LIMITS.hour - 1, hour: 0, day: 0 })) === '');
is('stops at the hourly limit', (await status({ all: LIMITS.hour, hour: 0, day: 0 })) === 'busy');
is('stops at the daily limit', (await status({ all: LIMITS.day, hour: LIMITS.day, day: 0 })) === 'busy');
is('stops before the money is gone', (await status({ all: 0, hour: 0, day: 0, balance: LIMITS.reserve - 1n })) === 'empty');
is('stops when fees jump', (await status({ all: 0, hour: 0, day: 0, price: LIMITS.gasPrice + 1n })) === 'price');
is('a stopped relay sends nothing', (await why(asking(fake({ all: LIMITS.hour, hour: 0, day: 0 }))(unsent))) === 'busy');
{ let next = 0; const flood = makeLive({ key, core, handler, limits: { ...loose, hour: 10 }, rpc: async (m, p) => { if (m === 'eth_getTransactionCount') return p[1] === 'pending' ? toHex(next) : '0x0'; if (m === 'eth_sendRawTransaction') { next++; return '0x' + '1'.repeat(64); } return m === 'eth_blockNumber' ? toHex(100000) : m === 'eth_getBalance' ? toHex(10n ** 16n) : m === 'eth_gasPrice' ? toHex(20000001n) : raw(m, p); } });
  const all = await Promise.all(Array.from({ length: 25 }, () => why(asking(flood)(unsent)))); is('many requests at once cannot pass the limit together', next === 10 && all.filter((x) => x === 'busy').length === 15, `${next} sent`); }
is('a list instead of a word is refused', (await why(asking(relay)({ ...unsent, do: ['open'] }))) === 'bad');
is('without a key it is simply off', (await (await makeLive({})(new Request('http://x/'))).json()).why === 'off' && (await (await makeLive({ key: 'abc' })(new Request('http://x/'))).json()).why === 'off');
const strict = makeLive({ key, rpc: raw, core, handler }); let codes = [];
for (let i = 0; i <= LIMITS.visitor; i++) codes.push((await (await post(strict, { do: 'open' }, { 'x-real-ip': '1.2.3.4' })).json()).error);
is('one visitor cannot open many', codes.at(-1) === 'visitor' && codes.slice(0, -1).every((c) => c === 'bad') && (await (await post(strict, { do: 'open' }, { 'x-real-ip': '1.2.3.5' })).json()).error === 'bad', codes.join());

// ---- two copies of the relay sharing one wallet
{ let next = 5, clash = 2; const sent = [], shared = async (m, p) => { if (m === 'eth_getTransactionCount') return p[1] === 'pending' ? toHex(next) : '0x5'; if (m === 'eth_getTransactionByHash') return null; if (m !== 'eth_sendRawTransaction') return m === 'eth_getBalance' ? toHex(10n ** 16n) : raw(m, p); if (clash-- > 0) { next++; throw new Error('replacement transaction underpriced'); } sent.push(parseTransaction(p[0])); return '0x' + '1'.repeat(64); };
  const r = await why(asking(makeLive({ key, rpc: shared, core, handler }))({ ...unsent })); is('a number taken by another copy is tried again with the next', sent.length === 1 && sent[0].nonce === 7 && r.includes('0x1111'), r); }

// ---- the same calls against the live contracts and live state
{ const real = chainRpc('https://rpc.xlayer.tech'); let body; const r = await makeRun({ rpc: real, ask: async (b) => { body = b; throw new Error('kept'); }, pq, core: L.CORE, handler: L.HANDLER, payer }); await r.open().catch(() => {});
  const call = L.openCall({ ...body, core: L.CORE, handler: L.HANDLER }), rich = { [payer]: { balance: toHex(10n ** 16n) } }, tx = { from: payer, to: call.to, data: call.data, value: toHex(call.value), gas: '0x2625a0' };
  is('mainnet would accept the setup, in one transaction within the gas limit', (await real('eth_call', [tx, 'latest', rich])).length > 66);
  const wrong = await real('eth_call', [{ ...tx, data: L.openCall({ ...body, core: L.CORE, handler: L.HANDLER, phoneProof: flip(body.phoneProof) }).data }, 'latest', rich]).then(() => 'accepted', () => 'refused'); is('and not with a changed approval key signature', wrong === 'refused');
  const bytes = Buffer.from(call.data.slice(2), 'hex'), zero = bytes.filter((b) => !b).length; console.log(`      setup calldata ${bytes.length} bytes, ${21000 + 4 * zero + 16 * (bytes.length - zero)} gas before execution`); }
}
console.log(`${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
