// Tests the page of a Safe (/safe/0x…): what it may say, what it must not say, and the simulated theft itself on our own test Safes.
// The part above the line needs no network. Below it everything is read from X Layer, and nothing is sent. No Safe of anybody else is named here.
import { decodeErrorResult, encodeErrorResult, encodeFunctionData, getAddress, pad, parseAbi, zeroAddress } from 'viem';
import * as C from '../core/countersign.js';
import { handleOps } from '../core/gasless.js';
import { CORE, HANDLER } from '../core/live.js';
import { plainTx } from '../core/safe-tx.js';
import { GUARD_SLOT, V1, readAddress } from '../src/check.js';
import { PROOF, SAMPLE } from '../src/console/sample.js';
import { pq } from '../src/pq.js';
import { checkOpened, checkPaid, checkTheft, execsIn, lastTogether } from '../src/safe/proof.js';
import { makeKeys, rob, robTurnedOn, robbed, stranger } from '../src/safe/rob.js';
import { text } from '../src/safe/text.js';
import { NEEDED, activeRules, judge, loot, readHash, readInput, readTheft, readTurnedOn } from '../src/safe/verdict.js';

const { abi } = C;
let bad = 0, n = 0; const is = (label, cond, extra = '') => { n++; if (!cond) bad++; console.log(`${cond ? 'pass' : 'FAIL'}  ${label} ${extra}`); };
const fails = (p) => p.then(() => false, () => true), t0 = Date.now(), HASH = '0x' + 'ab'.repeat(32);

// ---- an address somebody typed
const low = SAMPLE.toLowerCase();
is('a plain, a checked and a shouted address are the same', [low, SAMPLE, '0x' + low.slice(2).toUpperCase()].every((x) => readInput(x).address === SAMPLE));
is('spaces, a chain name and a link around it are fine', [`  ${SAMPLE}\n`, `okb:${SAMPLE}`, `https://app.safe.global/home?safe=okb:${SAMPLE}`, `https://countersignpq.com/safe/${SAMPLE}#paid=${HASH}`].every((x) => readInput(x).address === SAMPLE));
is('one wrong capital letter is a typo, not another Safe', readInput(SAMPLE.replace('e1e27B', 'e1e27b')).bad === 'typo');
is('nothing, a name, a short one, a long one and a hash are refused', ['', undefined, 'vitalik.eth', SAMPLE.slice(0, 41), SAMPLE + '0', HASH, '<script>'].every((x) => readInput(x).bad === 'form'));
is('two different addresses are refused', readInput(`${SAMPLE} ${CORE}`).bad === 'form');

// ---- what may be said
const A = [1, 2, 3].map((i) => getAddress(pad(`0x${i}`, { size: 20 }))), kinds = (...k) => Object.fromEntries(A.map((a, i) => [a, k[i] || 'ordinary']));
const plain = { tested: true, threshold: 2, owners: A, kinds: kinds(), modules: [], guard: zeroAddress, level: 0, exit: { usable: false }, holds: {} }, says = (o) => { const v = judge({ ...plain, ...o }); return [v.is, ...v.why].join(); };
is('an ordinary Safe is open', says({}) === 'open');
is('our guard, and our contract says protected: shut', says({ guard: CORE, level: 1 }) === 'shut' && says({ guard: CORE, level: 2 }) === 'shut');
is('our guard without keys is not called protected', says({ guard: CORE }) === 'half');
is('a level without our guard is not called protected', says({ level: 2 }) === 'open' && says({ guard: A[0], level: 2 }) === 'unknown,guard');
is('while an exit is open it says so', says({ guard: CORE, level: 2, exit: { usable: true } }) === 'leaving');
is('a module, a foreign guard and our first version are not judged', says({ modules: [A[0]] }) === 'unknown,modules' && says({ guard: A[0] }) === 'unknown,guard' && says({ guard: V1 }) === 'unknown,old' && says({ guard: A[0], modules: [A[1]] }) === 'unknown,modules,guard');
is('code we did not test is not judged, even with our guard', says({ tested: false }) === 'unknown,version' && says({ tested: false, guard: CORE, level: 2 }) === 'unknown,version');
is('a guard or modules that did not answer are not taken as none', says({ guard: null }) === 'unknown,silent' && says({ modules: null }) === 'unknown,silent');
is('owners who turned their key off, or are contracts, count only when they are needed', says({ kinds: kinds('off') }) === 'open' && says({ kinds: kinds('off', 'off') }) === 'unknown,upgraded' && says({ kinds: kinds('contract', 'contract') }) === 'unknown,contracts' && says({ kinds: kinds('off', 'contract') }) === 'unknown,upgraded,contracts');
is('every verdict and every reason has its words', ['shut', 'half', 'unknown', 'failed', 'wallet', 'walletOff', 'fresh', 'contract', 'silent'].every((k) => text.h[k]) && ['version', 'silent', 'modules', 'guard', 'old', 'upgraded', 'contracts'].every((k) => text.why[k]));
is('the thief uses ordinary keys, as few as needed, sorted', robbed({ ...plain, kinds: kinds('off') }).join() === [A[1], A[2]].join());

// ---- one theft
const other = encodeErrorResult({ abi, errorName: 'BadSignature' }), one = (ok, data, more) => readTheft({ ok, data, ...more });
is('only our contract’s exact reason is a refusal', one(false, NEEDED) === 'refused' && [other, '0x', NEEDED + '00', encodeErrorResult({ abi: parseAbi(['error Error(string)']), args: ['PostQuantumApprovalRequired'] })].every((d) => one(false, d) === 'unknown'));
is('the constant is that reason', decodeErrorResult({ abi, data: NEEDED }).errorName === 'PostQuantumApprovalRequired');
is('taken needs something in the thief’s hands', one(true, '0x', { got: [{ amount: 1n }] }) === 'taken' && one(true, '0x', { got: [{ amount: 0n }] }) === 'unknown' && one(true, '0x', { owner: true }) === 'taken' && one(true, '0x', { owner: false }) === 'unknown');
const on = { enrolled: true, installed: true, level: 1, theft: { ok: false, data: NEEDED } };
is('a refusal counts only if Countersign was really on', readTurnedOn(on) === 'refused' && [{ enrolled: false }, { installed: false }, { level: 0 }, { theft: null }].every((x) => readTurnedOn({ ...on, ...x }) === 'unknown'));
is('a theft that Countersign lets through is called taken', readTurnedOn({ ...on, theft: { ok: true, got: [{ amount: 1n }] } }) === 'taken');
const U = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736', x = loot({ holds: { [zeroAddress]: 10n ** 18n, [U]: 1000_000000n, [A[0]]: null, [A[1]]: 0n } });
is('the largest amount is on the order, silent tokens are named, empty ones left out', x.kind === 'money' && x.all.map((y) => y.token).join() === [U, zeroAddress].join() && x.silent.join() === A[0]);
is('of an empty Safe the thief takes the Safe', loot({ holds: { [zeroAddress]: 0n } }).kind === 'owner');

// ---- after #
is('both, one or none of the transactions', readHash(`#theft=${HASH}&paid=${HASH.toUpperCase().replace('0X', '0x')}`).paid === HASH && readHash(`#paid=${HASH}`).theft === null && readHash('').paid === null && readHash('#theft=javascript:1&paid=0x12').theft === null);
const rule = (cap, last) => ({ rule: [cap, 0n, 0, last, 1] });
is('ended and stopped payments are not active, and none is while frozen', activeRules([rule(1n, 10), rule(0n, 10), rule(1n, 8), { rule: null }], 9 * 86400, false).length === 1 && activeRules([rule(1n, 10)], 0, true).length === 0);
is('a call that is not a Safe payment has none inside', execsIn('0x').length === 0 && execsIn('0x12345678').length === 0);
const pay = (v) => C.execCall(plainTx({ to: A[0], value: v, data: '0x', nonce: 0n }), '0x' + '00'.repeat(65)), through = (v) => encodeFunctionData({ abi, functionName: 'execute', args: [SAMPLE, HASH, '0x', pay(v)] }), values = (d) => execsIn(d).map((t) => t.value).join();
is('a payment is found when sent directly, through Countersign, without a fee, and in a batch', values(pay(1n)) === '1' && values(through(2n)) === '2' && values(handleOps(A[1], through(3n), 1n, A[2])) === '3'
  && values(encodeFunctionData({ abi: parseAbi(['function aggregate3Value((address target,bool allowFailure,uint256 value,bytes callData)[] calls) payable']), functionName: 'aggregate3Value', args: [[{ target: A[0], allowFailure: false, value: 0n, callData: pay(4n) }, { target: CORE, allowFailure: false, value: 0n, callData: through(5n) }]] })) === '4,5');

// ------------------------------------------------------------------------------------------------ X Layer
const NODES = ['https://xlayerrpc.okx.com', 'https://rpc.xlayer.tech'];
async function rpc(method, params = []) {
  let last; for (let i = 0; i < 5; i++) { let d; try { d = await fetch(NODES[i % 2], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(9000) }).then((r) => r.json()); } catch (e) { last = e.message; }
    if (d && 'result' in d) return d.result; if (d?.error) { last = d.error.message; if (d.error.data || /revert/i.test(last)) { let reason = ''; try { reason = decodeErrorResult({ abi, data: d.error.data }).errorName; } catch { /* not ours */ } throw Object.assign(new Error(last), { reason }); } } await new Promise((r) => setTimeout(r, 400 * 2 ** i)); }
  throw new Error(`no answer: ${last}`);
}
const f = await readAddress(rpc, SAMPLE), take = loot(f), thief = stranger();
is('our test Safe is protected', judge(f).is === 'shut' && f.version === '1.4.1' && f.threshold === 2, `level ${f.level}, block ${f.block}`);
const now = await rob(rpc, f, take, thief), bare = await rob(rpc, f, take, thief, { bare: true });
is('a theft with both owner keys is refused, for our reason', readTheft(now) === 'refused', now.data);
is('without the guard the same theft takes everything, so the owner keys were good', readTheft(bare) === 'taken' && bare.got.every((g, i) => g.amount === take.all[i].amount));
const bad1 = { ...f, nonce: f.nonce + 5n }; is('a theft that fails for another reason is not a refusal', readTheft(await rob(rpc, { ...bad1, kinds: f.kinds, owners: [thief, ...f.owners.slice(1)] }, take, thief)) === 'unknown');

// The same Safe with its guard taken off for the question only: an ordinary Safe, without naming anybody's.
const off = (method, params) => (method === 'eth_call' ? rpc(method, [params[0], params[1], { ...params[2], [SAMPLE]: { stateDiff: { [GUARD_SLOT]: pad('0x'), ...params[2]?.[SAMPLE]?.stateDiff } } }]) : rpc(method, params));
const g = await readAddress(off, SAMPLE); is('an ordinary Safe reads as open', judge(g).is === 'open' && g.level === 0);
const keys = await makeKeys(pq, SAMPLE), today = await rob(off, g, loot(g), thief), turned = await robTurnedOn(off, g, loot(g), thief, keys);
is('today the theft works', readTheft(today) === 'taken');
is('with Countersign turned on in the same call it is refused', readTurnedOn(turned) === 'refused', JSON.stringify({ ...turned, theft: turned.theft.data }));
const empty = { ...g, holds: { [zeroAddress]: 0n } }, grab = loot(empty);
is('an empty Safe: the thief makes himself the owner who needs nobody', readTheft(await rob(off, empty, grab, thief)) === 'taken' && readTurnedOn(await robTurnedOn(off, empty, grab, thief, keys)) === 'refused');

// A node that leaves something out. None of these may end as a verdict.
const without = (hit) => (method, params) => (hit(method, params) ? Promise.reject(new Error('no answer')) : rpc(method, params));
is('a silent node gives no verdict', await fails(readAddress(() => Promise.reject(new Error('no answer')), SAMPLE)));
is('nor does one that will not say what the owners are', await fails(readAddress(without((m, p) => m === 'eth_getCode' && p[0] !== SAMPLE), SAMPLE)));
is('nor one without the Safe’s code version', await fails(readAddress(without((m) => m === 'eth_getStorageAt'), SAMPLE)));
is('nor does a robbery', await fails(rob(() => Promise.reject(new Error('no answer')), f, take, thief)));

is('a token, a Safe’s own code and our contract are contracts, not Safes', (await Promise.all([U, '0x29fcB43b46531BcA003ddC8FCB67FFE91900C762', CORE, HANDLER].map((a) => readAddress(rpc, a)))).every((y) => y.is === 'contract'));
const payer = '0xE1cC144ba8be9f79f4b24b3e17a2eF8C62F81cd3', w = await readAddress(rpc, payer), fresh = await readAddress(rpc, '0x00000000000000000000000000000000000bad99');
is('a wallet is a wallet, and an address without a past says so', w.is === 'wallet' && w.used && !w.off && fresh.is === 'wallet' && !fresh.used);

// ---- real transactions, which anybody can put in a link
const [theft, phone, paper, budget] = PROOF.map((p) => p[1]), stolen = await checkTheft(rpc, f, theft), paid = await checkPaid(rpc, f, phone);
is('the refused theft checks out', stolen?.keys === 2 && stolen.block === 79948101, JSON.stringify(stolen, (_, v) => (typeof v === 'bigint' ? `${v}` : v)));
is('the approved payments check out, each with its key', paid?.by === 'phone' && (await checkPaid(rpc, f, paper))?.by === 'paper');
is('a payment is no theft, a theft no payment, and a budget payment was not approved', !(await checkTheft(rpc, f, phone)) && !(await checkPaid(rpc, f, theft)) && !(await checkPaid(rpc, f, budget)));
const else_ = { ...f, address: '0xc6231f23ED545e226f15BBA502fbC3f89720a19f' };
is('they do not count for another Safe, nor does a transaction that does not exist', !(await checkTheft(rpc, else_, theft)) && !(await checkPaid(rpc, else_, phone)) && !(await checkPaid(rpc, f, HASH)) && !(await checkTheft(rpc, f, HASH)));
is('an approved payment that this Safe has not reached yet does not count', !(await checkPaid(rpc, { ...f, nonce: 1n }, paper)));
is('our test Safe was not opened by the demo', !(await checkOpened(rpc, f, phone, payer)) && !(await checkOpened(rpc, f, 'x', payer)));
const last = await lastTogether(rpc, f); is('the last approval is found by its time', last && last.at === f.state.lastJoint, JSON.stringify(last));
console.log(`${n - bad}/${n} passed in ${Date.now() - t0} ms`); process.exit(bad ? 1 : 0);
