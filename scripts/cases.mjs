// Eight jobs a team really has, run from start to end on X Layer mainnet with our own test Safes. Every refusal is sent too, so that it
// is on the chain as a failed transaction and not only in our words.
//   node scripts/cases.mjs --rehearse http://127.0.0.1:8545      runs everything on a private copy of X Layer (scripts/devchain.mjs)
//   node --env-file=.env.deploy scripts/cases.mjs                shows the plan and what it can cost. Sends nothing.
//   node --env-file=.env.deploy scripts/cases.mjs --send         runs it for real. Run it again to go on after a stop.
// The keys are in .test-safe-cases.json (git-ignored), made on the first real run. They hold nobody's money but ours.
import fs from 'node:fs';
import { createPublicClient, decodeErrorResult, defineChain, encodeFunctionData, formatEther, getAddress, hexToBytes, http, keccak256, parseAbi, parseEther, toHex, zeroAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import * as C from '../core/countersign.js';
import { openCall, safeAddress, setupTx } from '../core/create.js';
import { keepCall, placeOf, readKept, SHELF, untilFor } from '../core/pair.js';
import { mlDsaKey, slhDsaKey } from '../core/pqc.js';
import { ownerSignatures, packSignatures, plainTx, safeTxHash } from '../core/safe-tx.js';

const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1] || true; };
const rehearse = arg('--rehearse'), send = process.argv.includes('--send'), only = arg('--only'), root = new URL('../', import.meta.url);
const transport = http(rehearse || 'https://rpc.xlayer.tech', { retryCount: 6, retryDelay: 500 }), chain = defineChain({ id: 196, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc.xlayer.tech'] } } });
const pub = createPublicClient({ chain, transport });
if ((await pub.getChainId()) !== 196) throw new Error('Not X Layer mainnet.');
const live = JSON.parse(fs.readFileSync(new URL('deployments/v2-196.json', root), 'utf8')), info = rehearse ? await pub.request({ method: 'dev_info', params: [] }) : null;
const CORE = getAddress(info?.core || live.countersign.address), HANDLER = getAddress(info?.handler || live.handler.address), WOKB = '0xe538905cf8410324e03A5A23C1c177a474D59b2b';
if (!rehearse && !/^0x[0-9a-fA-F]{64}$/.test(process.env.DEPLOYER_KEY || '')) throw new Error('DEPLOYER_KEY is missing or malformed in .env.deploy.');
const account = privateKeyToAccount(rehearse ? generatePrivateKey() : process.env.DEPLOYER_KEY);
if (rehearse) await pub.request({ method: 'dev_fund', params: [account.address, toHex(parseEther('1'))] });

// ---------------------------------------------------------------------------------------------------------------- keys
const keyFile = new URL('.test-safe-cases.json', root), outFile = new URL('deployments/cases-196.json', root);
const seed = (n) => toHex(crypto.getRandomValues(new Uint8Array(n))), fresh = () => ({ owners: [0, 1, 2].map(generatePrivateKey), phones: [seed(32), seed(32)], paper: seed(48), thief: seed(32), salt: String(BigInt(seed(8))) });
const IDS = ['payroll', 'supplier', 'stolen', 'phone', 'pair', 'refuse', 'exit', 'token'];
/** Three jobs were run a second time, each with a new Safe, because their first run showed less than it could: the changed payroll and the changed
 *  account came after the rule was used up, and the kept approval was not the one that paid. The first runs stay in the file, under `earlier`. */
const ROUND = { payroll: 2, supplier: 2, pair: 2 };
let keys = !rehearse && fs.existsSync(keyFile) ? JSON.parse(fs.readFileSync(keyFile, 'utf8')) : null;
if (!keys) { keys = { people: [0, 1, 2, 3].map(generatePrivateKey), ...Object.fromEntries(IDS.map((id) => [id, fresh()])) }; if (send) fs.writeFileSync(keyFile, JSON.stringify(keys, null, 2) + '\n', { flag: 'wx' }); }
/** Who gets paid. These accounts are ours as well, so the money stays ours. */
const [ANNA, BEN, CHLOE, THIEF] = keys.people.map((k) => privateKeyToAccount(k).address), okb = (n) => parseEther(String(n));

// --------------------------------------------------------------------------------------------------------------- tools
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** X Layer's public address is many machines, and one may not have the block yet that another one just announced. So every answer that does not fit is asked for again. */
const patient = async (work, fits = () => true) => { for (let i = 0; ; i++) try { const x = await work(); if (fits(x) || i >= 20) return x; await sleep(700); } catch (e) { if (i >= 20) throw e; await sleep(700); } };
const now = async () => Number((await patient(() => pub.getBlock())).timestamp);
/** Only a Safe that is protected is asked for its state here, so an empty one comes from a machine that lags. */
const stateOf = (safe) => patient(() => pub.readContract({ address: CORE, abi: C.abi, functionName: 'state', args: [safe] }), (x) => x[0] !== zeroAddress);
function team(id, { need = 1, phones = 1 } = {}) {
  const k = { ...keys[id], salt: String(BigInt(keys[id].salt) + BigInt((ROUND[id] || 1) - 1)) }, owners = k.owners.map((x) => privateKeyToAccount(x)), ml = k.phones.map((s) => mlDsaKey(hexToBytes(s))), paper = slhDsaKey(hexToBytes(k.paper)), thief = mlDsaKey(hexToBytes(k.thief));
  const safe = safeAddress(owners[0].address, k.salt), set = (list, threshold = 1) => C.makePolicy(CORE, { safe, threshold, phones: list.map((p) => ({ publicKey: p.publicKey })), paper: paper.publicKey });
  const t = { id, safe, owners, phones: ml, paper, thief, set, policy: set(ml.slice(0, phones), need), generation: 0, nonce: 1n };
  t.enroll = (p, list) => { const d = C.enrollDigest(CORE, p); return C.enrollCall(p, paper.sign(d), Object.fromEntries(list.map((x) => [x.publicKey.toLowerCase(), x.sign(d)]))); };
  /** What all three owners signed: two signatures are enough. */
  t.signed = async (calls) => { const tx = plainTx({ ...C.batch(calls), nonce: t.nonce }), hash = safeTxHash(safe, tx), s = await ownerSignatures(hash, await Promise.all(owners.slice(0, 2).map(async (o) => ({ signature: await o.sign({ hash }) }))), owners.map((o) => o.address)); return { hash, call: C.execCall(tx, packSignatures(s, 2)) }; };
  t.digest = (action, subject, until) => C.decisionDigest(CORE, { safe, policy: t.policy.address, generation: t.generation, action, subject, validUntil: until });
  t.proof = (by, action, subject, until) => { const d = t.digest(action, subject, until); return by === 'paper' ? C.makeProof(t.policy, until, 'paper', paper.sign(d)) : C.makeProof(t.policy, until, 'phones', by.map((p) => ({ publicKey: p.publicKey, signature: p.sign(d) }))); };
  /** Owners only: straight to the Safe. */
  t.alone = async (calls) => ({ to: safe, data: (await t.signed(calls)).call });
  /** With an approval, in the same transaction. */
  t.approved = async (by, calls) => { const { hash, call } = await t.signed(calls), until = (await now()) + 86400; return { to: CORE, data: C.encode('execute', [safe, hash, t.proof(by, 'transaction', hash, until), call]) }; };
  t.open = async () => {
    const tx = setupTx({ core: CORE, handler: HANDLER, safe, policy: t.policy.address, owners: owners.map((o) => o.address), threshold: 2 });
    return openCall({ core: CORE, first: owners[0].address, salt: k.salt, safe, enroll: t.enroll(t.policy, ml.slice(0, phones)), tx, signature: await owners[0].sign({ hash: safeTxHash(safe, tx) }) });
  };
  t.fund = (n) => ({ id: 'fund', name: `Put ${n} OKB in`, value: okb(n), do: () => ({ to: safe, data: '0x', value: okb(n) }) });
  return t;
}
const pay = (to, n) => ({ to, value: okb(n) }), today = Math.floor((await now()) / 86400), NO = 'PostQuantumApprovalRequired';
/** uses: the Safe's own transaction number goes up. no: the contract's reason when it must be refused. */
const ok = (id, name, go) => ({ id, name, do: go }), ran = (id, name, go) => ({ id, name, do: go, uses: true }), no = (id, name, reason, go) => ({ id, name, do: go, no: reason });

// --------------------------------------------------------------------------------------------------------------- cases
const S = Object.fromEntries(IDS.map((id) => [id, team(id, id === 'pair' ? { need: 2, phones: 2 } : {})]));
const order = (t, calls, runs, period) => { const x = C.batch(calls); return [{ to: CORE, data: C.encode('setOrder', [x.to, x.value, x.data, x.operation, runs, period, today + 365]) }]; };
const budget = (token, to, cap, period) => [{ to: CORE, data: C.encode('setPayee', [token, to, cap, period, today + 90]) }], erc20 = parseAbi(['function deposit() payable', 'function transfer(address,uint256) returns (bool)']);
const wages = [pay(ANNA, '0.00001'), pay(BEN, '0.00001'), pay(CHLOE, '0.000008')], raised = [pay(ANNA, '0.00001'), pay(BEN, '0.00001'), pay(THIEF, '0.000008')];
const invoice = (n, to = ANNA) => [pay(to, n)], tokens = (n) => encodeFunctionData({ abi: erc20, functionName: 'transfer', args: [BEN, okb(n)] });
const cases = {
  payroll: (t) => [t.fund('0.00006'),
    ran('rule', 'The phone approves one payroll, once a month, for a year', () => t.approved([t.phones[0]], order(t, wages, 1n, 2))),
    no('changed', 'Before payday: the same payroll with one person replaced', NO, () => t.alone(raised)),
    ran('pay', 'Payday: two owners sign, three people are paid, no phone needed', () => t.alone(wages)),
    no('twice', 'The same payroll a second time this month', NO, () => t.alone(wages))],
  supplier: (t) => [t.fund('0.00005'),
    ran('rule', 'The phone approves a budget for one supplier: 0.00002 OKB a week', () => t.approved([t.phones[0]], budget(zeroAddress, ANNA, okb('0.00002'), 1))),
    no('bank', '“We changed our address”: invoice 1 to another account, with the whole budget still there', NO, () => t.alone(invoice('0.000012', THIEF))),
    ran('first', 'Invoice 1, 0.000012 OKB: owners pay it alone', () => t.alone(invoice('0.000012'))),
    ran('second', 'Invoice 2, 0.000008 OKB: the budget is now used up', () => t.alone(invoice('0.000008'))),
    no('over', 'Invoice 3 in the same week', NO, () => t.alone(invoice('0.000005')))],
  stolen: (t) => [t.fund('0.00004'),
    no('pay', 'The thief holds the owner keys and sends the money out', NO, () => t.alone([pay(THIEF, '0.00004')])),
    no('remove', 'The thief switches the protection off', NO, () => t.alone(C.removeCalls(t.safe, '1.5.0'))),
    no('forge', 'The thief approves with a post-quantum key of their own', 'BadSignature', async () => { const { hash, call } = await t.signed([pay(THIEF, '0.00004')]), until = (await now()) + 86400, d = t.digest('transaction', hash, until); return { to: CORE, data: C.encode('execute', [t.safe, hash, C.makeProof(t.policy, until, 'phones', [{ publicKey: t.phones[0].publicKey, signature: t.thief.sign(d) }]), call]) }; }),
    ran('move', 'The team moves the money to a new account with the phone', () => t.approved([t.phones[0]], [pay(ANNA, '0.00003')]))],
  phone: (t) => { const next = t.set([t.phones[1]]); return [t.fund('0.00004'),
    ran('before', 'A normal payment with the first phone', () => t.approved([t.phones[0]], [pay(BEN, '0.00001')])),
    ok('enroll', 'The phone is lost. The new phone’s key is put on X Layer', () => ({ to: CORE, data: t.enroll(next, [t.phones[1]]) })),
    { ...ran('switch', 'The 24 words on paper approve the switch to the new phone', () => t.approved('paper', [{ to: CORE, data: C.encode('configure', [next.address]) }])), then: () => { t.old = t.policy; t.policy = next; t.generation = 1; } },
    no('found', 'Whoever finds the old phone approves a payment with it', 'BadSignature', async () => { const { hash, call } = await t.signed([pay(THIEF, '0.00002')]), until = (await now()) + 86400, d = t.digest('transaction', hash, until); return { to: CORE, data: C.encode('execute', [t.safe, hash, C.makeProof(t.old, until, 'phones', [{ publicKey: t.phones[0].publicKey, signature: t.phones[0].sign(d) }]), call]) }; }),
    ran('after', 'The new phone approves, and the payment goes out', () => t.approved([t.phones[1]], [pay(BEN, '0.00001')]))]; },
  pair: (t) => { const bill = [pay(CHLOE, '0.00003')], of = (hash) => ({ policy: t.policy.address, generation: 0, hash, publicKey: t.phones[0].publicKey }); return [t.fund('0.00004'),
    no('one', 'One approver alone tries to send 0.00003 OKB', 'BadSignature', () => t.approved([t.phones[0]], bill)),
    ok('keep', 'The first approver’s signature is kept on X Layer for the second', async () => { const { hash } = await t.signed(bill), until = untilFor(await now()); return { to: SHELF, data: keepCall(of(hash), 0, until, t.phones[0].sign(t.digest('transaction', hash, until))) }; }),
    ran('both', 'The second approver finds it there and adds theirs, and the payment runs', async () => {
      const { hash, call } = await t.signed(bill), kept = readKept(await patient(() => pub.getCode({ address: placeOf(of(hash), 0).address }), Boolean)), d = t.digest('transaction', hash, kept.until);
      return { to: CORE, data: C.encode('execute', [t.safe, hash, C.makeProof(t.policy, kept.until, 'phones', [{ publicKey: t.phones[0].publicKey, signature: kept.signature }, { publicKey: t.phones[1].publicKey, signature: t.phones[1].sign(d) }]), call]) };
    })]; },
  refuse: (t) => { const wrong = [pay(THIEF, '0.00003')]; return [t.fund('0.00004'),
    ok('say', 'Two owners were fooled and signed. The phone shows where the money goes, and says no', async () => { const { hash } = await t.signed(wrong), until = (await now()) + 86400; return { to: CORE, data: C.encode('refuse', [t.safe, hash, t.proof([t.phones[0]], 'refuse', hash, until)]) }; }),
    no('push', 'The same payment again, now even with the phone’s approval', 'Refused', () => t.approved([t.phones[0]], wrong)),
    ran('right', 'The right payment, approved', () => t.approved([t.phones[0]], [pay(ANNA, '0.00003')]))]; },
  exit: (t) => [t.fund('0.00004'),
    ok('queue', 'The thief holds the owner keys and asks to remove the protection. X Layer makes them wait 30 days', async () => {
      const [, , lastJoint] = await stateOf(t.safe), deadline = (await now()) + 6 * 86400, m = C.escapeTypedData(CORE, { safe: t.safe, newPolicy: zeroAddress, since: BigInt(lastJoint), deadline });
      const s = (await Promise.all(t.owners.slice(0, 2).map(async (o) => ({ owner: o.address, signature: await o.signTypedData(m) })))).sort((a, b) => (BigInt(a.owner) < BigInt(b.owner) ? -1 : 1));
      return { to: CORE, data: C.encode('queueEscape', [t.safe, zeroAddress, deadline, `0x${s.map((x) => x.signature.slice(2)).join('')}`]) };
    }),
    no('early', 'The thief does not want to wait', NO, () => t.alone([{ to: t.safe, data: C.safeCall('setGuard', [zeroAddress]) }])),
    ok('veto', 'The phone cancels the request', async () => { const [, , lastJoint] = await stateOf(t.safe), vetoedAt = await patient(() => pub.readContract({ address: CORE, abi: C.abi, functionName: 'vetoedAt', args: [t.safe] })), until = (await now()) + 86400; return { to: CORE, data: C.encode('veto', [t.safe, t.proof([t.phones[0]], 'veto', C.vetoSubject({ lastJoint, vetoedAt: Number(vetoedAt) }), until)]) }; }),
    ran('move', 'The team moves the money to a new account', () => t.approved([t.phones[0]], [pay(ANNA, '0.00003')]))],
  token: (t) => [t.fund('0.00005'),
    ran('wrap', 'One approval, three calls: wrap OKB, pay a contractor in WOKB, set a monthly WOKB budget', () => t.approved([t.phones[0]], [{ to: WOKB, value: okb('0.00004'), data: encodeFunctionData({ abi: erc20, functionName: 'deposit' }) }, { to: WOKB, data: tokens('0.00001') }, ...budget(WOKB, BEN, okb('0.00002'), 2)])),
    ran('inside', 'Next invoice in WOKB, inside the budget: owners alone', () => t.alone([{ to: WOKB, data: tokens('0.000015') }])),
    no('over', 'One more, above the budget', NO, () => t.alone([{ to: WOKB, data: tokens('0.00001') }]))],
};

// ----------------------------------------------------------------------------------------------------------------- run
const log = !rehearse && fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : { chainId: 196, countersign: CORE, note: 'Our own test Safes and our own money, run by scripts/cases.mjs. Not users.', payer: account.address, cases: {} };
// A job whose saved run is an older one starts again with its new Safe.
for (const id of Object.keys(ROUND)) if (log.cases[id] && (log.cases[id].round || 1) < ROUND[id]) { (log.earlier ||= {})[id] = { safe: log.cases[id].safe, steps: log.cases[id].steps }; log.cases[id] = { safe: S[id].safe, round: ROUND[id], steps: {} }; }
const save = () => { if (!rehearse) fs.writeFileSync(outFile, JSON.stringify(log, null, 2) + '\n'); };
const plan = IDS.filter((id) => !only || only.split(',').includes(id)).map((id) => ({ id, t: S[id], steps: [ok('open', 'A Safe with three owners is created and protected, in one transaction', () => S[id].open()), ...cases[id](S[id])] }));
const gasPrice = await patient(() => pub.getGasPrice()), balance = await patient(() => pub.getBalance({ address: account.address })), GAS = { open: 1_900_000n, fund: 40_000n, enroll: 900_000n, keep: 900_000n, switch: 450_000n };
const why = (data) => { try { return decodeErrorResult({ abi: C.abi, data }).errorName; } catch { return `other: ${String(data).slice(0, 10)}`; } };
const errorOf = (e) => why(e.walk?.((y) => typeof y.data === 'string' && y.data.startsWith('0x'))?.data);
if (!rehearse && !send) {
  let gas = 0n, n = 0, put = 0n;
  for (const { id, t, steps } of plan) { console.log(`\n${id}  ${t.safe}`); for (const s of steps) { const done = log.cases[id]?.steps[s.id]?.at; console.log(`  ${done ? 'done' : s.no ? 'NO  ' : 'yes '} ${s.name}`); if (!done) { gas += GAS[s.id] || 260_000n; n++; put += s.value || 0n; } } }
  const first = plan.find(({ id }) => !log.cases[id]?.steps.open), x = first && await first.t.open(), would = x && await pub.estimateGas({ account, ...x }).catch((e) => `FAIL ${errorOf(e)}`);
  if (x) console.log(`\nAsked X Layer: making and protecting the first Safe would ${typeof would === 'bigint' ? `work, with ${would} gas` : would}.`);
  console.log(`\n${n} transactions, at most about ${formatEther(gas * gasPrice)} OKB in fees, plus ${formatEther(put)} OKB put into the Safes, which pays accounts of ours.\nWallet ${account.address} has ${formatEther(balance)} OKB. Nothing was sent.${keys && !fs.existsSync(keyFile) ? ' The Safe addresses above are examples: the real keys are made with --send.' : ''}`);
  process.exit(0);
}
const receipt = (hash) => patient(() => pub.getTransactionReceipt({ hash }));
/** Signs here and keeps the hash, so that an answer lost on the way never makes the same payment twice. */
let next = 0;
async function put(req, gas, keep) {
  for (let i = 0; ; i++) {
    const counts = await Promise.all([0, 1, 2].map(() => patient(() => pub.getTransactionCount({ address: account.address, blockTag: 'pending' })))), nonce = Math.max(next, ...counts);
    const raw = await account.signTransaction({ chainId: 196, type: 'legacy', to: req.to, data: req.data, value: req.value, gas, gasPrice: gasPrice * 11n / 10n, nonce }), hash = keccak256(raw);
    try { const told = await pub.request({ method: 'eth_sendRawTransaction', params: [raw] }); next = nonce + 1; keep(told); return told; } catch (e) {
      if (/already known|known transaction/i.test(`${e.details} ${e.message}`) || await patient(() => pub.getTransaction({ hash }), Boolean).catch(() => null)) { next = nonce + 1; keep(hash); return hash; }
      if (!/nonce too low/i.test(`${e.details} ${e.message}`) || i > 5) throw e;
      next = nonce + 1;
    }
  }
}
const sabi = parseAbi(['function nonce() view returns (uint256)']);
let spent = 0n;
for (const { id, t, steps } of plan) {
  const c = (log.cases[id] ||= { safe: t.safe, ...(ROUND[id] && { round: ROUND[id] }), steps: {} });
  if (c.safe !== t.safe) throw new Error(`${id}: the saved Safe is another one`);
  console.log(`\n${id}  ${t.safe}`);
  for (const s of steps) {
    const was = c.steps[s.id];
    if (!was?.at) {
      let hash = was?.tx;
      if (!hash) {
        // A node may lag behind the one that announced the last block, so wait until it knows this Safe's number.
        if (s.id !== 'open') { const n = await patient(() => pub.readContract({ address: t.safe, abi: sabi, functionName: 'nonce' }), (x) => x === t.nonce); if (n !== t.nonce) throw new Error(`${id}/${s.id}: the Safe is at ${n}, not ${t.nonce}`); }
        const x = await s.do(), req = { account: account.address, to: x.to, data: x.data, value: x.value || 0n };
        if (s.no) { const e = await patient(() => pub.call(req).then(() => 'accepted', errorOf), (x) => x === s.no); if (e !== s.no) throw new Error(`${id}/${s.id}: expected ${s.no}, got ${e}. Nothing was sent for it.`); }
        const gas = s.no ? 600_000n : ((await patient(() => pub.estimateGas(req)).catch((e) => { throw new Error(`${id}/${s.id}: would fail with ${errorOf(e)}. Nothing was sent for it.`); })) * 13n) / 10n;
        if ((await patient(() => pub.getBalance({ address: account.address }))) < gas * gasPrice + req.value) throw new Error(`Not enough OKB for ${id}/${s.id}. Top up ${account.address} and run this again.`);
        hash = await put(req, gas, (tx) => { c.steps[s.id] = { tx }; save(); });
      }
      const r = await receipt(hash), good = r.status === (s.no ? 'reverted' : 'success'), fee = r.gasUsed * r.effectiveGasPrice, b = await patient(() => pub.getBlock(rehearse ? {} : { blockNumber: r.blockNumber }));
      if (rehearse) await pub.request({ method: 'dev_advance', params: [3] });
      console.log(`  ${good ? 'pass' : 'FAIL'}  ${s.no ? `refused (${s.no})` : 'done'}  ${s.name}  ${r.gasUsed} gas  ${hash}`);
      if (!good) throw new Error('Unexpected result. Nothing more was sent.');
      spent += fee; c.steps[s.id] = { tx: hash, ...(s.no && { refused: s.no }), gas: Number(r.gasUsed), fee: formatEther(fee), block: Number(r.blockNumber), at: Number(b.timestamp) }; save();
    } else console.log(`  skip  ${s.name}`);
    if (s.uses) t.nonce++;
    s.then?.();
  }
}
console.log(`\nFees of this run: ${formatEther(spent)} OKB. Wallet: ${formatEther(await patient(() => pub.getBalance({ address: account.address })))} OKB.${rehearse ? ' A rehearsal: nothing reached X Layer.' : ' Saved deployments/cases-196.json'}`);
