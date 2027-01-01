// What became of a payment, as an open page finds it out; and the key store, whose slow part runs in a worker. No network: X Layer and Safe's service are played here.
import fs from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ load: (url, ctx, next) => next(url, url.endsWith('.json') ? { ...ctx, importAttributes: { type: 'json' } } : ctx) });
import { decodeFunctionData, encodeAbiParameters, encodeFunctionResult, getAddress, multicall3Abi, parseAbi, toHex, zeroAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { execCall } from '../core/countersign.js';
import { packSignatures, plainTx, safeTxHash } from '../core/safe-tx.js';
const store = new Map(JSON.parse(fs.readFileSync(new URL('./old-key.json', import.meta.url))));
globalThis.location = new URL('https://example.org/app'); globalThis.document = { hidden: false, addEventListener() {} }; globalThis.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new Proxy({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }, { ownKeys: () => [...store.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }) });
let good = 0, all = 0; const is = (n, v, x = '') => { all++; if (v) good++; console.log(`${v ? 'pass' : 'FAIL'} ${n}`, v ? '' : x); };
const net = await import('../src/console/net.js'), SAFE = getAddress('0x0fd93e1e27B2599207726e59456E13b76645c4da'), CORE = net.net.core, me = [generatePrivateKey(), generatePrivateKey()].map(privateKeyToAccount), who = me.map((a) => a.address), A = getAddress('0x' + '11'.repeat(20));
const RAN = '0x442e715f626346e8c54381002da614f62bee8d27386535b2521ec8540898556e', FAILED = '0x23428b18acfb3ea64b08dc0c1d296ea9c09702c09083ca5272e64d115b687d23', safe = { address: SAFE, owners: who, threshold: 2, policy: { phones: [] }, version: '1.4.1', nonce: 8n, kinds: {} };

// X Layer and the service, as they answer now.
const chain = new Map(), service = new Map(); let logs = [], serviceSays = 200, nodeSays = true, asked = [], calls = () => null, nonceList = [];
globalThis.fetch = async (url, o) => {
  url = String(url);
  if (url.includes('safe-transaction') || url.includes('api.safe.global')) { asked.push(url); if (serviceSays !== 200) return new Response('{}', { status: serviceSays }); if (url.includes('executed=true')) return new Response(JSON.stringify({ results: nonceList, next: null })); const h = url.match(/transactions\/(0x[0-9a-f]{64})/i)?.[1] || url.match(/0x[0-9a-f]{64}/i)?.[0]; return service.has(h) ? new Response(JSON.stringify(service.get(h))) : new Response('{}', { status: 404 }); }
  const one = (q) => { const r = (result) => ({ jsonrpc: '2.0', id: q.id, result }); asked.push(q.method);
    if (q.method === 'eth_blockNumber') return r(toHex(1000));
    if (q.method === 'eth_getLogs') return nodeSays ? r(logs) : { jsonrpc: '2.0', id: q.id, error: { code: -32000, message: 'no' } };
    if (q.method === 'eth_getTransactionReceipt') return r(chain.get(q.params[0])?.receipt ?? null);
    if (q.method === 'eth_getTransactionByHash') return r(chain.get(q.params[0])?.tx ?? null);
    if (q.method === 'eth_call') { const d = decodeFunctionData({ abi: multicall3Abi, data: q.params[0].data }); return r(encodeFunctionResult({ abi: multicall3Abi, functionName: 'aggregate3', result: d.args[0].map((c) => { const x = calls(c); return { success: x !== null, returnData: x ?? '0x' }; }) })); }
    return r('0x'); };
  const b = JSON.parse(o.body); return new Response(JSON.stringify(Array.isArray(b) ? b.map(one) : one(b)));
};
const reset = () => { chain.clear(); service.clear(); logs = []; nonceList = []; asked = []; serviceSays = 200; nodeSays = true; };
const make = async (fields) => { const tx = plainTx(fields), hash = safeTxHash(SAFE, tx), signatures = await Promise.all(me.map(async (a) => ({ owner: a.address, signature: await a.sign({ hash }) }))); return { tx, hash, signatures, claims: [] }; };
let turn = 0; const ran = (i, { topic = RAN, said = i.hash, sender = SAFE, old = false } = {}) => { const h = toHex(++turn, { size: 32 }), log = { address: sender, transactionHash: h, topics: old ? [topic] : [topic, said], data: old ? said + '00'.repeat(32) : '0x' + '00'.repeat(32) };
  chain.set(h, { receipt: { status: '0x1', gasUsed: '0x10', effectiveGasPrice: '0x2', logs: [log] }, tx: { input: execCall(i.tx, packSignatures(i.signatures, 2)), blockTimestamp: toHex(1_798_000_000) } }); return { h, log }; };
const record = (i, h) => ({ ...Object.fromEntries(Object.entries(i.tx).map(([k, v]) => [k, typeof v === 'bigint' ? String(v) : v])), safe: SAFE, safeTxHash: i.hash, confirmations: i.signatures, isExecuted: true, transactionHash: h });
const mine = await make({ to: A, value: 5n, nonce: 7n }), rival = await make({ to: A, value: 6n, nonce: 7n }), later = await make({ to: A, value: 7n, nonce: 8n }), empty = await make({ to: SAFE, nonce: 7n }), fate = (o = {}, item = mine) => net.fateOf(safe, item, { fresh: 'once', ...o });

{ reset(); const { h, log } = ran(mine); logs = [log]; const f = await fate(); is('seen in the newest blocks: paid', f.kind === 'ran' && f.chain === h && f.by === 'owners' && f.at === 1_798_000_000 && f.fee === 32n); is('with the owners who signed it', f.signers?.length === 2 && who.every((a) => f.signers.some((s) => s.owner === a))); is('and Safe’s service was not needed', !asked.some((u) => u.startsWith('http'))); }
{ reset(); const { log } = ran(mine, { old: true }); logs = [log]; is('the same on Safe 1.3.0, which writes the hash elsewhere', (await fate()).kind === 'ran'); }
{ reset(); const { h } = ran(mine); service.set(mine.hash, record(mine, h)); is('a day later the service says where, the receipt says what', (await fate()).kind === 'ran'); is('a link can say where too', (await fate({}, { ...mine, chain: h })).kind === 'ran'); }
{ reset(); const { h } = ran(rival); service.set(mine.hash, record(mine, h)); const f = await fate(); is('the service names a transaction that ran something else: not paid', f.kind === 'unknown', f.kind); is('nor does such a link make it paid', (await fate({}, { ...mine, chain: h })).kind === 'unknown'); is('nor one that names a transaction that is not there', (await fate({}, { ...mine, chain: toHex(999, { size: 32 }) })).kind === 'unknown'); }
{ reset(); const { h } = ran(mine, { sender: A }); service.set(mine.hash, record(mine, h)); is('another contract that says the same words does not count', (await fate()).kind === 'unknown'); }
{ reset(); const { log } = ran(mine, { topic: FAILED }); logs = [log]; const f = await fate(); is('it used its number and failed: never called paid', f.kind === 'failed'); is('and it is not in the history as allowed', await net.howAllowed(safe, mine.hash, log.transactionHash) === null); }
{ reset(); const { h, log } = ran(rival); logs = [log]; const f = await fate(); is('another payment with the same number ran: replaced', f.kind === 'replaced' && f.hash === rival.hash && f.chain === h && !f.empty); }
{ reset(); const { log } = ran(empty); logs = [log]; is('an empty one with the same number: cancelled', (await fate()).empty === true); }
{ reset(); const { log } = ran(later); logs = [log]; is('one with another number proves nothing', (await fate()).kind === 'unknown'); }
{ reset(); const { h } = ran(rival); nonceList = [record(rival, h)]; is('replaced, found a day later by its number', (await fate()).kind === 'replaced'); nonceList = [record(rival, toHex(998, { size: 32 }))]; is('but not on the word of the service alone', (await fate()).kind === 'unknown'); }
{ reset(); serviceSays = 500; const f = await fate(); is('the service is down: we do not know, and say why', f.kind === 'unknown' && f.down === true); reset(); nodeSays = false; const e = await fate().then((x) => x.kind, () => 'silent'); is('X Layer is silent: no answer at all', e === 'silent', e); }

{ reset(); const num = (n) => toHex(n, { size: 32 }); let nonce = 7n; const view = parseAbi(['function nonce()', 'function decision(address,bytes32)', 'function getBlockNumber()', 'function approvedHashes(address,bytes32)']);
  calls = (c) => { const f = decodeFunctionData({ abi: view, data: c.callData }).functionName; return f === 'nonce' ? (nonce === null ? null : num(nonce)) : f === 'getBlockNumber' ? num(1000) : f === 'decision' ? num(3) : num(c.callData.toLowerCase().includes(who[0].slice(2).toLowerCase()) ? 1 : 0); };
  const g = await net.glance(safe, mine.hash); is('a glance is one question', asked.length === 1 && asked[0] === 'eth_call', asked); is('with number, decision, block and approvals', g.nonce === 7n && BigInt(g.word) === 3n && g.head === 1000 && g.agreed === 1, JSON.stringify(g, (_, v) => String(v)));
  nonce = null; is('without the number it is no answer', await net.glance(safe, mine.hash).then(() => false, () => true)); }

// The worker, run here in the same thread. The key in old-key.json was made by the code from before the passphrase work moved into it.
let back; globalThis.self = { postMessage: (m) => setTimeout(() => back({ data: m })) }; await import('../src/console/keys.worker.js');
globalThis.Worker = class { set onmessage(f) { back = f; } postMessage(data) { self.onmessage({ data }); } };
const V = await import('../src/console/vault.js');
{ const hex = (u) => Buffer.from(u).toString('hex'), got = await V.job('phrase', { phrase: 'password', salt: new TextEncoder().encode('somesalt') }); is('Argon2id gives the known answer (3 rounds, 64 MiB, one lane)', hex(got) === '9e8789c8b42834220afc00085ac73acc308651216994abbfddd69b2592032efd', hex(got)); }
{ const [rec] = V.readVault(SAFE), digest = toHex(7, { size: 32 }), un = (h) => Buffer.from(h.slice(2), 'hex'), sig = await V.signWith(SAFE, rec, digest, 'Caf\u00e9 test only fi'); is('a key from before still opens, also when é is typed another way', ml_dsa65.verify(un(sig), un(digest), un(rec.publicKey)));
  is('and not with another passphrase', await V.signWith(SAFE, rec, digest, 'Cafe test only fi').then(() => false, (e) => e.message === 'wrong phrase')); is('the Safes this device holds a key for', V.safesHere().join() === SAFE); }

// The wallet of last time
{ const ask = []; let accounts = [who[0]]; const provider = { request: async ({ method }) => { ask.push(method); if (method === 'eth_accounts') return accounts; if (method === 'eth_requestAccounts') return [who[0]]; throw new Error('no'); } }; let hear; window.addEventListener = (n, f) => { hear = f; };
  const W = await import('../src/console/wallet.js'); const announce = hear; window.ethereum = provider; void announce;
  let got = null; W.recall((x) => { got = x; })(); await new Promise((r) => setTimeout(r, 5)); is('nobody is asked when no wallet was used here', !ask.length && !got);
  await W.connect(W.wallets()[0]); ask.length = 0; const stop = W.recall((x) => { got = x; }); await new Promise((r) => setTimeout(r, 5)); is('the wallet of last time comes back without a window', got?.address === who[0] && ask.join() === 'eth_accounts', ask.join()); stop();
  got = null; accounts = []; const s2 = W.recall((x) => { got = x; }); await new Promise((r) => setTimeout(r, 5)); is('a locked wallet stays away', got === null); s2(); }
console.log(`orders ${good}/${all} passed`); process.exit(good === all ? 0 : 1);
