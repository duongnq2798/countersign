// Tests the page of a Safe (/safe/0x…): what it may say, what it must not say, and the simulated theft itself on our own test Safes.
// The part above the line needs no network. Below it everything is read from X Layer, and nothing is sent. No Safe of anybody else is named here.
import { decodeErrorResult, encodeAbiParameters, encodeErrorResult, encodeFunctionData, getAddress, keccak256, pad, parseAbi, toHex, zeroAddress } from 'viem';
import * as C from '../core/countersign.js';
import { handleOps } from '../core/gasless.js';
import { CORE, HANDLER } from '../core/live.js';
import { plainTx, safeTxHash } from '../core/safe-tx.js';
import { GUARD_SLOT, V1, ownedBy, readAddress } from '../src/check.js';
import { PROOF, SAMPLE } from '../src/console/sample.js';
import { pq } from '../src/pq.js';
import { checkOpened, checkPaid, checkTheft, execsIn, lastTogether, readBudgets } from '../src/safe/proof.js';
import { makeKeys, rob, robTurnedOn, robbed, stranger } from '../src/safe/rob.js';
import { text } from '../src/safe/text.js';
import { NEEDED, activeRules, coveredBy, judge, loot, ordinaryOf, readHash, readInput, readNow, readTheft, readTurnedOn } from '../src/safe/verdict.js';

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
const exit = (newPolicy, usable = true) => ({ guard: CORE, level: 2, exit: { usable, newPolicy } });
is('while an exit is open it says so, and whether it takes the guard off or changes the keys', says(exit(zeroAddress)) === 'leaving' && says(exit(A[0])) === 'changing' && says(exit(zeroAddress, false)) === 'shut');
is('a Safe with too many owners to ask about is not judged, unless the guard decides', says({ kinds: {} }) === 'unknown,many' && says({ kinds: {}, guard: CORE, level: 2 }) === 'shut');
is('a module, a foreign guard and our first version are not judged', says({ modules: [A[0]] }) === 'unknown,modules' && says({ guard: A[0] }) === 'unknown,guard' && says({ guard: V1 }) === 'unknown,old' && says({ guard: A[0], modules: [A[1]] }) === 'unknown,modules,guard');
is('code we did not test is not judged, even with our guard', says({ tested: false }) === 'unknown,version' && says({ tested: false, guard: CORE, level: 2 }) === 'unknown,version');
is('a guard or modules that did not answer are not taken as none', says({ guard: null }) === 'unknown,silent' && says({ modules: null }) === 'unknown,silent');
is('owners who turned their key off, or are contracts, count only when they are needed', says({ kinds: kinds('off') }) === 'open' && says({ kinds: kinds('off', 'off') }) === 'unknown,upgraded' && says({ kinds: kinds('contract', 'contract') }) === 'unknown,contracts' && says({ kinds: kinds('off', 'contract') }) === 'unknown,upgraded,contracts');
is('every verdict and every reason has its words', ['shut', 'within', 'leaving', 'changing', 'half', 'unknown', 'failed', 'wallet', 'walletOff', 'fresh', 'contract', 'silent'].every((k) => text.h[k]) && ['version', 'silent', 'modules', 'guard', 'old', 'upgraded', 'contracts', 'many'].every((k) => text.why[k]));
is('“any 2 of them” only when each of them has an ordinary key', ordinaryOf({ ...plain, kinds: kinds('off') }) === 2 && /any 2 of them/.test(text.d.open(2, 3, 3)) && !/any/.test(text.d.open(2, 3, 2)) && /any 2 of those/.test(text.d.open(2, 4, 3)) && text.thief.c(2, 3, 3) === 'Any 2 will do' && !/Any/.test(text.thief.c(2, 3, 2)) && /of the 3/.test(text.thief.c(2, 4, 3)) && !/Any/.test(text.thief.c(2, 3, 1)));
is('an open exit does not claim that nobody objected', !/nobody|object/i.test(text.d.leaving('x') + text.d.changing('x')));
is('the thief uses ordinary keys, as few as needed, sorted', robbed({ ...plain, kinds: kinds('off') }).join() === [A[1], A[2]].join());

// ---- one theft
const other = encodeErrorResult({ abi, errorName: 'BadSignature' }), one = (ok, data, more) => readTheft({ ok, data, ...more });
is('only our contract’s exact reason is a refusal', one(false, NEEDED) === 'refused' && [other, '0x', NEEDED + '00', encodeErrorResult({ abi: parseAbi(['error Error(string)']), args: ['PostQuantumApprovalRequired'] })].every((d) => one(false, d) === 'unknown'));
is('the constant is that reason', decodeErrorResult({ abi, data: NEEDED }).errorName === 'PostQuantumApprovalRequired');
is('taken needs something in the thief’s hands', one(true, '0x', { got: [{ amount: 1n }] }) === 'taken' && one(true, '0x', { got: [{ amount: 0n }] }) === 'unknown' && one(true, '0x', { owner: true }) === 'taken' && one(true, '0x', { owner: false }) === 'unknown');
const on = { enrolled: true, installed: true, level: 1, theft: { ok: false, data: NEEDED } };
is('a refusal counts only if Countersign was really on', readTurnedOn(on) === 'refused' && [{ enrolled: false }, { installed: false }, { level: 0 }, { theft: null }].every((x) => readTurnedOn({ ...on, ...x }) === 'unknown'));
is('a theft that Countersign lets through is called taken', readTurnedOn({ ...on, theft: { ok: true, got: [{ amount: 1n }] } }) === 'taken');
const still = { guard: CORE, level: 2, ok: false, data: NEEDED }, gone = { ...still, ok: true, got: [{ amount: 1n }] };
is('on a protected Safe both ends count only while our guard is on', readNow(still) === 'refused' && readNow(gone) === 'taken' && [{ guard: zeroAddress }, { guard: null }, { guard: A[0] }, { level: 0 }, { left: false }].every((x) => readNow({ ...still, ...x }) === 'unknown' && readNow({ ...gone, ...x }) === 'unknown'));
const U = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736', x = loot({ holds: { [zeroAddress]: 10n ** 18n, [U]: 1000_000000n, [A[0]]: null, [A[1]]: 0n } });
is('the largest amount is on the order, silent tokens are named, empty ones left out', x.kind === 'money' && x.all.map((y) => y.token).join() === [U, zeroAddress].join() && x.silent.join() === A[0]);
is('of an empty Safe the thief takes the Safe', loot({ holds: { [zeroAddress]: 0n } }).kind === 'owner');

// ---- after #
is('both, one or none of the transactions', readHash(`#theft=${HASH}&paid=${HASH.toUpperCase().replace('0X', '0x')}`).paid === HASH && readHash(`#paid=${HASH}`).theft === null && readHash('').paid === null && readHash('#theft=javascript:1&paid=0x12').theft === null);
const rule = (cap, last) => ({ rule: [cap, 0n, 0, last, 1] });
is('ended and stopped payments are not active, and none is while frozen', activeRules([rule(1n, 10), rule(0n, 10), rule(1n, 8), { rule: null }], 9 * 86400, false).length === 1 && activeRules([rule(1n, 10)], 0, true).length === 0);
is('another part after # names no transaction', readHash('#main').theft === null && readHash('#main').paid === null);
// Day 20454 is Thursday 1 January 2026. The third number is in which period `used` was counted, which does not matter here.
const day = 20454, pays = (token, cap, left, kind, last) => ({ a: { kind: 'budget', token, to: A[1] }, rule: [cap, 0n, 0, last, kind], left }), within = (held, ...list) => coveredBy(list, { now: day * 86400, holds: held });
is('a budget covers what is left now and each later period, not more', within({ [U]: 15n }, pays(U, 5n, 5n, 0, day + 2)) && !within({ [U]: 16n }, pays(U, 5n, 5n, 0, day + 2)) && within({ [U]: 7n }, pays(U, 5n, 2n, 1, day + 4)) && !within({ [U]: 7n }, pays(U, 5n, 2n, 1, day + 3)) && within({ [U]: 10n }, pays(U, 5n, 5n, 2, day + 31)) && !within({ [U]: 10n }, pays(U, 5n, 5n, 2, day + 30)));
is('every token must be covered, and an empty Safe is not', !within({ [U]: 5n, [zeroAddress]: 1n }, pays(U, 5n, 5n, 0, day)) && within({ [U]: 5n, [zeroAddress]: 1n }, pays(U, 5n, 5n, 0, day), pays(zeroAddress, 1n, 1n, 0, day)) && !within({ [U]: 0n }, pays(U, 5n, 5n, 0, day)) && !within({ [U]: 1n }));
is('a standing list counts as often as it may run', within({ [zeroAddress]: 6n }, { a: { kind: 'order', inner: { actions: [{ kind: 'send', to: A[1], amount: 3n, token: { address: null } }] } }, rule: [2n, 0n, 0, day, 0], left: 2n }));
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
is('a theft with both owner keys is refused, for our reason', readNow(now) === 'refused' && now.guard === CORE && now.level > 0, now.data);
is('without the guard the same theft takes everything, so the owner keys were good', readTheft(bare) === 'taken' && bare.got.every((g, i) => g.amount === take.all[i].amount));
const bad1 = { ...f, nonce: f.nonce + 5n }; is('a theft that fails for another reason is not a refusal', readTheft(await rob(rpc, { ...bad1, kinds: f.kinds, owners: [thief, ...f.owners.slice(1)] }, take, thief)) === 'unknown');

// The same Safe with its guard taken off for the question only: an ordinary Safe, without naming anybody's.
const off = (method, params) => (method === 'eth_call' ? rpc(method, [params[0], params[1], { ...params[2], [SAMPLE]: { stateDiff: { [GUARD_SLOT]: pad('0x'), ...params[2]?.[SAMPLE]?.stateDiff } } }]) : rpc(method, params));
const g = await readAddress(off, SAMPLE); is('an ordinary Safe reads as open', judge(g).is === 'open' && g.level === 0);
is('owners who take Countersign off while the page is open: no verdict about Countersign', readNow(await rob(off, f, take, thief)) === 'unknown');
const keys = await makeKeys(pq, SAMPLE), today = await rob(off, g, loot(g), thief), turned = await robTurnedOn(off, g, loot(g), thief, keys);
is('today the theft works', readTheft(today) === 'taken');
is('with Countersign turned on in the same call it is refused', readTurnedOn(turned) === 'refused', JSON.stringify({ ...turned, theft: turned.theft.data }));
const empty = { ...g, holds: { [zeroAddress]: 0n } }, grab = loot(empty);

// An exit, as it stands in our contract's own storage after the wait. Everything else, the rules of the exit too, is what the contract does.
const inSlot = (n) => keccak256(encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [SAMPLE, n])), DAY = 86400, past = (d) => BigInt(f.now - d * DAY), ahead = (o) => (method, params) => (method === 'eth_call' ? rpc(method, [params[0], params[1], { ...params[2], [CORE]: { stateDiff: o } }]) : rpc(method, params));
const exits = (to, { joint = 40, objected = 0n, announced = 9, opened = 2 } = {}) => ahead({ [inSlot(0n)]: toHex(BigInt(f.state.policy) | (BigInt(f.state.generation) << 160n) | (past(joint) << 192n) | (objected << 224n), { size: 32 }), [inSlot(1n)]: toHex(objected, { size: 32 }), [inSlot(3n)]: toHex(BigInt(to) | (past(announced) << 160n) | (past(opened) << 192n), { size: 32 }) });
const open = exits(zeroAddress), e = await readAddress(open, SAMPLE), left = await rob(open, e, take, thief, { leave: true });
is('while an exit is open the thief leaves first, and then takes everything', judge(e).is === 'leaving' && left.left && readNow(left) === 'taken' && left.got.every((x, i) => x.amount === take.all[i].amount));
is('without an open exit he cannot leave first', readNow(await rob(rpc, f, take, thief, { leave: true })) === 'unknown');
const wait = exits(zeroAddress, { announced: 2, opened: -10 }), early = await readAddress(wait, SAMPLE);
is('an announced exit that is not open yet changes nothing', early.exit.live && judge(early).is === 'shut' && readNow(await rob(wait, early, take, thief)) === 'refused' && readNow(await rob(wait, early, take, thief, { leave: true })) === 'unknown');
is('an open change of keys is not called leaving', judge(await readAddress(exits(A[0]), SAMPLE)).is === 'changing');
const late = await readAddress(exits(zeroAddress, { joint: 80, objected: past(45) }), SAMPLE);
is('an exit can be open although somebody objected', judge(late).is === 'leaving' && late.exit.contested && late.now > late.exit.vetoEndsAt && /stopped/.test(text.edges.contestedOver('x')));
is('an empty Safe: the thief makes himself the owner who needs nobody', readTheft(await rob(off, empty, grab, thief)) === 'taken' && readTurnedOn(await robTurnedOn(off, empty, grab, thief, keys)) === 'refused');

// A node that leaves something out. None of these may end as a verdict.
const without = (hit) => (method, params) => (hit(method, params) ? Promise.reject(new Error('no answer')) : rpc(method, params));
is('a silent node gives no verdict', await fails(readAddress(() => Promise.reject(new Error('no answer')), SAMPLE)));
is('nor does one that will not say what the owners are', await fails(readAddress(without((m, p) => m === 'eth_getCode' && p[0] !== SAMPLE), SAMPLE)));
is('nor one without the Safe’s code version', await fails(readAddress(without((m) => m === 'eth_getStorageAt'), SAMPLE)));
is('nor does a robbery', await fails(rob(() => Promise.reject(new Error('no answer')), f, take, thief)));

is('a node that does not know the code of a Safe yet does not make it a wallet', await fails(readAddress((m, p) => (m === 'eth_getCode' && p[0] === SAMPLE ? '0x' : rpc(m, p)), SAMPLE)));
let asked = 0; const copy = (m, p) => { if (m === 'eth_getCode') { asked++; return p[0] === SAMPLE ? '0x60016000' : rpc(m, p); } return rpc(m, p); }, fake = await readAddress(copy, SAMPLE);
is('a contract that answers like a Safe is not judged, and its owners are not asked about', judge(fake).why.join() === 'version' && asked === 1);
is('a token, a Safe’s own code and our contract are contracts, not Safes', (await Promise.all([U, '0x29fcB43b46531BcA003ddC8FCB67FFE91900C762', CORE, HANDLER].map((a) => readAddress(rpc, a)))).every((y) => y.is === 'contract'));
const payer = '0xE1cC144ba8be9f79f4b24b3e17a2eF8C62F81cd3', w = await readAddress(rpc, payer), fresh = await readAddress(rpc, '0x00000000000000000000000000000000000bad99');
is('a wallet is a wallet, and an address without a past says so', w.is === 'wallet' && w.used && !w.off && fresh.is === 'wallet' && !fresh.used);

// ---- real transactions, which anybody can put in a link
const [theft, phone, paper, budget] = PROOF.map((p) => p[1]), stolen = await checkTheft(rpc, f, theft), paid = await checkPaid(rpc, f, phone);
is('the refused theft checks out', stolen?.keys === 2 && stolen.block === 79948101, JSON.stringify(stolen, (_, v) => (typeof v === 'bigint' ? `${v}` : v)));
is('the approved payments check out, each with its key', paid?.by === 'phone' && (await checkPaid(rpc, f, paper))?.by === 'paper');
is('nothing counts for a contract that is no genuine Safe', !(await checkTheft(rpc, { ...f, tested: false }, theft)) && !(await checkPaid(rpc, { ...f, tested: false }, phone)));
const other_ = (m, p) => (m === 'eth_getStorageAt' && p[1] === '0x0' ? pad(A[0]) : rpc(m, p));
is('nor for a Safe that ran other code at that time', !(await checkTheft(other_, f, theft)) && !(await checkPaid(other_, f, phone)));
const echo = (m, p) => rpc(m, m === 'eth_call' ? p.slice(0, 2) : p);
is('nor when the reason comes from somewhere else than our guard', !(await checkTheft(echo, f, theft)));
is('a payment is no theft, a theft no payment, and a budget payment was not approved', !(await checkTheft(rpc, f, phone)) && !(await checkPaid(rpc, f, theft)) && !(await checkPaid(rpc, f, budget)));
const else_ = { ...f, address: '0xc6231f23ED545e226f15BBA502fbC3f89720a19f' };
is('they do not count for another Safe, nor does a transaction that does not exist', !(await checkTheft(rpc, else_, theft)) && !(await checkPaid(rpc, else_, phone)) && !(await checkPaid(rpc, f, HASH)) && !(await checkTheft(rpc, f, HASH)));
is('an approved payment that this Safe has not reached yet does not count', !(await checkPaid(rpc, { ...f, nonce: 1n }, paper)));

// ---- budgets in the past transactions of a Safe. The contract is asked about each, so made-up ones come back with a limit of zero.
const at = { core: CORE, handler: HANDLER }, set = C.batch([{ to: CORE, data: C.encode('setPayee', [zeroAddress, A[0], 1n, 0, 30000]) }, { to: A[0], value: 1n }]), record = (nonce, o = {}) => { const t = { ...plainTx({ ...set, nonce }), ...o }; return { ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === 'bigint' ? `${v}` : v])), safe: SAMPLE, safeTxHash: safeTxHash(SAMPLE, t), confirmations: [] }; };
const budgets = (results, o = {}) => readBudgets(rpc, { ...f, nonce: 1n, ...o }, { results, more: false, behind: false }, at), many = await budgets([record(0n)]);
is('a complete and readable list says that there are no others', many.list.length === 1 && many.some === false);
const older = getAddress('0xa238cbeb142c10ef7ad8442c6d1f9e89e07e7761'), odd = await budgets([record(0n, { to: older })]), refund = await budgets([record(0n, { gasPrice: 1n })]);
is('a budget set through another list contract, or with a refund, is found too, and the first says that there may be more', odd.list.length === 1 && odd.some && refund.list.length === 1 && !refund.some);
is('a record that comes twice does not hide one that is missing', (await budgets([record(0n), record(0n)], { nonce: 2n })).some && !(await budgets([record(0n), record(1n)], { nonce: 2n })).some);
is('a Safe is listed under a wallet only if X Layer says it is an owner', (await ownedBy(rpc, [SAMPLE, else_.address], f.owners[0])).includes(SAMPLE) && !(await ownedBy(rpc, [SAMPLE], payer)).length);
is('our test Safe was not opened by the demo', !(await checkOpened(rpc, f, phone, payer)) && !(await checkOpened(rpc, f, 'x', payer)));
const last = await lastTogether(rpc, f); is('the last approval is found by its time', last && last.at === f.state.lastJoint, JSON.stringify(last));
console.log(`${n - bad}/${n} passed in ${Date.now() - t0} ms`); process.exit(bad ? 1 : 0);
