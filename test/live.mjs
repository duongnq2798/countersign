// The mainnet demo: the visitor's code against the relay's code, on a private copy of X Layer and on live state (read-only).
// Four independent parts, run at the same time, on ports from PORT (8551) up. `node test/live.mjs refuse` runs one of them.
import { spawn } from 'node:child_process';
import { bytesToHex, concat, decodeErrorResult, decodeFunctionResult, encodeFunctionData, getAddress, hexToBytes, parseAbi, parseTransaction, toHex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import fs from 'node:fs';
import * as C from '../core/countersign.js';
import * as L from '../core/live.js';
import { safeTxHash } from '../core/safe-tx.js';
import { LIMITS, chainRpc, makeLive } from '../relay/live.js';
import { locked, makeFar, makeRun, newCode, newSeeds, openLock, openTicket, readCode, readTicket, thefts } from '../src/live/engine.js';
import { pq } from '../src/pq.js';

const PARTS = ['visit', 'refuse', 'limits', 'phone'], part = process.argv[2];
if (!part) {
  const codes = await Promise.all(PARTS.map((p) => new Promise((ok) => { let out = ''; const c = spawn(process.execPath, [process.argv[1], p]); c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('close', (code) => { console.log(`== ${p}\n${out}`); ok(code); }); })));
  process.exit(codes.some(Boolean) ? 1 : 0);
}
let bad = 0, n = 0;
const is = (label, cond, extra = '') => { n++; if (!cond) bad++; console.log(`${cond ? 'pass' : 'FAIL'}  ${label} ${cond ? '' : extra}`); };
const live = JSON.parse(fs.readFileSync(new URL('../src/console/addresses.json', import.meta.url))), PORT = Number(process.env.PORT || 8551) + PARTS.indexOf(part), url = `http://127.0.0.1:${PORT}`;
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

// ---- an older code, which carried the demo's approval key. Nothing makes one now, so it is put together here.
let seed, paper, signed; const old = { ...pq, create: (s) => { seed = bytesToHex(s.ml); const p = pq.create(s); paper = p.slh; return p; } };
const run2 = await makeRun({ rpc, ask: (b) => { if (b.do !== 'pay') return ask(b); signed = b.signatures; throw new Error('kept'); }, pq: old, core, handler, payer }); await run2.open(); await run2.approve().catch(() => {});
is('the page no longer makes a code with an approval key in it', !('ticket' in run2));
const made = Buffer.from(hexToBytes(concat([run2.safe, payer, paper, seed, signed]))).toString('base64url'), ticket = readTicket(made);
is('an old code reads back', ticket.safe === run2.safe && ticket.payer === payer);
is('a damaged one is not read', readTicket(made.slice(0, -4)) === null && readTicket('%%%') === null && readTicket('') === null);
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
if (part === 'phone') {
// ---- the phone makes the approval key: two devices that share nothing but the code, each with its own keys and its own line to the relay
const device = () => { const sent = []; let keys; return { sent, pq: { create: (s) => (keys = s, pq.create(s)), signMl: (d) => (pq.create(keys), pq.signMl(d)), signSlh: (d) => (pq.create(keys), pq.signSlh(d)) }, ask: (b) => { sent.push(JSON.stringify(b)); return asking(relay)(b); } }; };
const code = newCode(payer), it = readCode(code), bytes = Buffer.from(code, 'base64url');
is('the code is 52 bytes: 32 random ones and who pays', bytes.length === 52 && code.length === 70 && getAddress(bytesToHex(bytes.subarray(32))) === payer);
is('both sides read the same owners, salt and Safe', JSON.stringify(readCode(code)) === JSON.stringify(it) && it.owners[0].key !== it.owners[1].key);
is('every code is another Safe', readCode(newCode(payer)).safe !== it.safe);
is('the Safe’s address is the one the live factory gives', getAddress(`0x${(await rpc('eth_call', [L.createCall(it.owners.map((o) => o.account.address), it.salt), 'latest'])).slice(-40)}`) === it.safe);
is('a damaged code is not read', [code.slice(0, -4), `${code}AAAA`, '', '%%%', 'abcd'].every((c) => readCode(c) === null));
const a = device(), b = device(), pc = device(), desk = makeFar({ rpc, ask: pc.ask, core, code }), one = openLock({ rpc, ask: a.ask, pq: a.pq, core, handler, code }), two = openLock({ rpc, ask: b.ask, pq: b.pq, core, handler, code });
is('with no key made, nothing is called protected', (await desk.ready()) === null && (await one.look()) === 'none');
const mine = newSeeds(); await one.use(mine);
is('nor after the key is made, while the Safe is not open', (await desk.ready()) === null && (await one.look()) === 'none');
// our server refuses: the key stays, the next try works with the same key
{ const shut = openLock({ rpc, ask: async () => { throw new Error('visitor'); }, pq: a.pq, core, handler, code }); await shut.use(mine); is('a refusal by our server is passed on as its word', (await why(shut.open())) === 'visitor' && (await shut.look()) === 'none'); }
const from = await rpc('eth_blockNumber'), seek = one.thefts(from), opened = await one.open();
is('the phone opens the Safe', opened.ok && (await one.look()) === 'mine');
is('opening again sends nothing', (await one.open()) === null);
const r = await desk.ready();
is('the computer sees it, with the loan in it and the phone’s own public key', r.left === L.LOAN && !r.paid && r.key === pq.create({ ml: hexToBytes(mine.ml), slh: hexToBytes(mine.slh) }).ml);
is('after a reload the phone is still the one that holds the key', await (async () => { const again = openLock({ rpc, ask: a.ask, pq: a.pq, core, handler, code }); await again.use(mine); return (await again.look()) === 'mine'; })());
await two.use(newSeeds());
is('a second phone with the same code is told that it came late', (await two.look()) === 'other' && (await why(two.open())) === 'bad' && (await two.look()) === 'other');
is('and so is the same phone in a tab without the key', (await openLock({ rpc, ask: a.ask, pq: a.pq, core, handler, code }).look()) === 'other');
is('a second phone cannot approve', (await why(two.approve())) === 'bad' && !(await desk.paid()));
is('no theft is reported before there is one', (await seek()) === null);
const other = await makeRun({ rpc, ask, pq, core, handler, payer }); await other.open(); await other.steal('drain');
is('nor another visitor’s', (await seek()) === null);
let told; const theft = await desk.steal('drain', (tx) => { told = tx; });
is('the theft with both owner keys is refused', !theft.ok && theft.reason === 'PostQuantumApprovalRequired' && theft.left === L.LOAN);
is('its hash is known before X Layer has answered, and it can be read again later', told === theft.tx && await (async () => { const x = await desk.read('drain', told); return locked(x) && x.tx === told && x.fee === theft.fee; })());
is('the phone finds exactly that transaction', (await seek()) === theft.tx);
const rounds = async (go) => { for (let i = 0; i < 8; i++) { const h = await go(); if (h) return h; } return null; }; // a few blocks at a time
is('also when it starts to look later', (await rounds(one.thefts(from))) === theft.tx && (await rounds(one.thefts())) === theft.tx);
// the phone slept while many others used the demo wallet
{ for (let i = 0; i < 9; i++) await rpc('eth_sendTransaction', [{ from: payer, to: '0x00000000000000000000000000000000000f9999', data: '0x' }]); is('and after many other transactions', (await rounds(one.thefts(from))) === theft.tx); }
is('not paid yet', !(await desk.paid()) && (await desk.approved()) === null);
const paid = await one.approve();
{ const x = await desk.read('drain', theft.tx); is('a theft that fails because the payment ran first is not called refused by the lock', !x.ok && x.reason === 'GS026' && !locked(x), x.reason); } // the private chain runs it again at its newest state
is('only the lock’s own answer counts', locked({ ok: false, reason: 'PostQuantumApprovalRequired' }) && [{ ok: true, reason: '' }, { ok: false, reason: '' }, { ok: false }, { reason: 'PostQuantumApprovalRequired' }, { ok: false, reason: 'GS026' }, null].every((x) => !locked(x)));
is('the phone approves and the loan goes back', paid.ok && paid.left === 0n && paid.bytes === 3309);
is('the computer sees the payment and finds its transaction', (await desk.paid()) && (await desk.left()) === 0n && (await desk.approved()).tx === paid.tx && (await desk.ready()).paid);
is('the phone knows it is over', (await one.look()) === 'paid' && (await two.look()) === 'paid' && (await why(one.approve())) === 'done');
const all = [...a.sent, ...b.sent, ...pc.sent].join().toLowerCase(), secret = [mine.ml, mine.slh, ...it.owners.map((o) => o.key), bytesToHex(bytes.subarray(0, 32))].map((x) => x.slice(2).toLowerCase());
is('no private key, no seed and not the code itself ever goes to our server', all.length > 20000 && secret.every((x) => !all.includes(x)));
is('and the code holds nothing of the approval key', !bytes.toString('hex').includes(mine.ml.slice(2, 18)) && !bytes.toString('hex').includes(r.key.slice(2, 18)));
// ---- the search for the theft, on a made-up chain: what is in which block, and machines that are behind
{ const A = '0x' + 'a'.repeat(40), S = '0x' + '5'.repeat(40), hx = (i) => toHex(i, { size: 32 });
  const world = (list, o = {}) => { let asked = 0; const w = { head: 1000, silent: false, whole: 0, get asked() { return asked; } }; // list: [block, to, ok, reason]
    w.rpc = async (m, p) => { asked++; if (w.silent) throw new Error('silent'); if (m === 'eth_blockNumber') return toHex(w.head);
      if (m === 'eth_getTransactionCount') { if (o.behind && Number(p[1]) > w.head - 2 && asked % 3 === 0) throw new Error('header not found'); return toHex(list.filter((x) => x[0] <= Number(p[1])).length + 40); }
      if (m === 'eth_getBlockByNumber') { w.whole++; return { transactions: [{ from: S, to: S, hash: hx(999) }, ...list.map((x, i) => ({ from: A.toUpperCase().replace('0X', '0x'), to: x[1], hash: hx(i), input: toHex(i), block: x[0] })).filter((x) => x.block === Number(p[0]))] }; }
      if (m === 'eth_getTransactionReceipt') { const x = list[Number(p[0])]; return { status: x[2] ? '0x1' : '0x0', gasUsed: '0x1', effectiveGasPrice: '0x1', blockNumber: toHex(x[0]) }; }
      if (m === 'eth_call') throw Object.assign(new Error('x'), { reason: list[Number(p[0].data)][3] }); throw new Error(m); };
    w.find = async (rounds = 60) => { const go = thefts({ rpc: w.rpc, safe: S, payer: A, from: toHex(100) }); for (let i = 0; i < rounds; i++) { const h = await go().catch(() => null); if (h) return Number(h); w.head++; } return null; }; return w; };
  const PQ = 'PostQuantumApprovalRequired', O = '0x' + '9'.repeat(40), others = (n, at) => Array.from({ length: n }, (_, i) => [at + i * 7, O, true]);
  is('found behind 60 others, none of them skipped', (await world([[110, S, false, PQ], ...others(60, 120)]).find()) === 0 && (await world([...others(60, 120), [900, S, false, PQ]]).find()) === 60);
  is('found in a block with others of ours', (await world([[500, O, true], [500, S, false, PQ], [500, O, true], [501, O, true]]).find()) === 1);
  is('found when some machines are behind', (await world([...others(5, 980), [1003, S, false, PQ]], { behind: true }).find()) === 5);
  is('a theft that failed because the payment ran first is not reported', (await world([[300, S, true], [300, S, false, 'GS026']]).find()) === null);
  is('nor one whose reason nobody gives', (await world([[300, S, false, '']]).find(5)) === null);
  is('a later theft is found after one that proves nothing', (await world([[300, S, false, 'GS026'], [420, S, false, PQ]]).find()) === 1);
  { const w = world([[300, O, true], [1002, S, false, PQ]]), go = thefts({ rpc: w.rpc, safe: S, payer: A, from: toHex(100) }); await go(); w.silent = true; w.head = 1010; await go().catch(() => {}); w.silent = false; is('silence counts as nothing searched', Number(await go()) === 1); }
  { const w = world(others(1, 300)), go = thefts({ rpc: w.rpc, safe: S, payer: A, from: toHex(100) }); await go(); const was = w.asked; for (let i = 0; i < 10; i++) { w.head += 2; await go(); } is('waiting costs two small questions each time', w.asked - was === 20 && w.whole === 1, `${w.asked - was} ${w.whole}`); }
}
// ---- the same phone against the live contracts and live state, read-only
{ const real = chainRpc('https://rpc.xlayer.tech'); let body; const live = openLock({ rpc: real, ask: async (b) => { body = b; throw new Error('kept'); }, pq: a.pq, core: L.CORE, handler: L.HANDLER, code }); await live.use(mine); await live.open().catch(() => {});
  const call = L.openCall({ ...body, core: L.CORE, handler: L.HANDLER }); is('mainnet would accept what the phone sends', (await real('eth_call', [{ from: payer, to: call.to, data: call.data, value: toHex(call.value), gas: '0x2625a0' }, 'latest', { [payer]: { balance: toHex(10n ** 16n) } }])).length > 66); }
// ---- both phones press at the same moment
{ const c2 = newCode(payer), x = device(), y = device(), p1 = openLock({ rpc, ask: x.ask, pq: x.pq, core, handler, code: c2 }), p2 = openLock({ rpc, ask: y.ask, pq: y.pq, core, handler, code: c2 }); await p1.use(newSeeds()); await p2.use(newSeeds()); await Promise.allSettled([p1.open(), p2.open()]);
  is('two phones at the same moment: one holds the key, the other knows', [await p1.look(), await p2.look()].sort().join() === 'mine,other'); }
// ---- what is kept, and what goes into the link
{ const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m }; }; globalThis.localStorage = box(); globalThis.sessionStorage = box(); const K = await import('../src/live/keep.js');
  const run = { safe: desk.safe, theft: theft.tx, paid: paid.tx };
  is('the link is the Safe’s address and two hashes', K.resultPath({ ...run, key: mine.ml, owners: desk.owners }) === `/safe/${desk.safe}#theft=${theft.tx}&paid=${paid.tx}`);
  K.remember({ ...run, code, key: mine.ml }); is('the last run keeps those three and nothing else', JSON.stringify(K.lastRun()) === JSON.stringify(run) && [...localStorage.m.values()].join() === JSON.stringify(run));
  localStorage.setItem('countersign/live/last', JSON.stringify({ safe: 'javascript:alert(1)', theft: theft.tx })); is('a changed note is not made into a link', K.lastRun() === null); localStorage.setItem('countersign/live/last', '{'); is('nor a broken one', K.lastRun() === null);
  K.remember({ safe: desk.safe, paid: paid.tx }); K.remember({ safe: desk.safe, theft: theft.tx }); is('the two halves of one run are put together', JSON.stringify(K.lastRun()) === JSON.stringify(run));
  K.remember({ safe: other.safe, paid: paid.tx }); is('and never those of two Safes', K.lastRun().safe === other.safe && !K.lastRun().theft);
  for (let i = 0; i < 20; i++) K.shown.set(readCode(newCode(payer)).safe); const first = readCode(newCode(payer)).safe; K.shown.set(first); K.shown.set(other.safe); is('an older code of this browser is still known, and a strange one is not', K.shown.is(first) && K.shown.is(other.safe) && !K.shown.is(desk.safe) && !K.madeHere.is(first)); localStorage.setItem('countersign/live/shown', '"0x1"'); is('a broken note says nothing', !K.shown.is(first));
  K.phoneKey.write({ code, ...mine }); is('the phone’s key is for one code, in this tab only', K.phoneKey.read(code)?.ml === mine.ml && K.phoneKey.read(newCode(payer)) === null && ![...localStorage.m.values()].join().includes(mine.ml));
  K.desk.write({ code, at: Date.now() - 31 * 60000, log: [] }); is('the computer does not pick up a run our server no longer pays for', K.desk.read(L.SESSION) === null); const log = [{ name: 'guard', tx: told, left: 1n }, { name: 'drain', ...theft }]; K.desk.write({ code, at: Date.now(), log }); const back = K.desk.read(L.SESSION); is('but a newer one it does', back.code === code);
  is('with what X Layer had answered, and what it had not', back.log.length === 2 && back.log[0].tx === told && back.log[0].ok === undefined && locked(back.log[1]) && back.log[1].fee === theft.fee && back.log[1].block === theft.block);
  // a second click must not press what the next step puts there: every button that leads on goes through once()
  const page = fs.readFileSync(new URL('../src/live/Live.jsx', import.meta.url), 'utf8'), plain = page.match(/<button[^>]*?onClick=\{[^}]*\}/g) || []; is('no button of the steps takes a second click', plain.every((b) => b.includes('{look}')) && !/goRef[^>]*useThis/.test(page), plain.join()); }
// ---- a phone and a computer on two lines are two visitors, and the limit for each is as strict as before
{ const strict = makeLive({ key, rpc: raw, core, handler }), as = async (ip, b) => (await (await post(strict, b, { 'x-real-ip': ip })).json()).error, open = JSON.parse(a.sent[0]);
  for (let i = 0; i < LIMITS.visitor; i++) await as('9.9.9.1', open); is('a phone that has opened its share is stopped', (await as('9.9.9.1', open)) === 'visitor'); is('the computer beside it is not', (await as('9.9.9.2', { do: 'steal' })) === 'bad'); }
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
