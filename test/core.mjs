// Tests the shared core: hashing, owner signatures, decoding of hostile payloads, paper key. Uses our live test Safe (read-only).
import fs from 'node:fs';
import { concat, createPublicClient, encodeFunctionData, getAddress, hashTypedData, http, keccak256, pad, parseAbi, size, toHex, zeroAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import * as C from '../core/countersign.js';
import { execCall, readExec } from '../core/countersign.js';
import { MULTISENDS, describe, isControl, isStop, tokenCalls } from '../core/decode.js';
import { TOKENS, unlistedToken } from '../core/tokens.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { ML_DSA, health, mlDsaInput, mlDsaKey, slhDsaKey } from '../core/pqc.js';
import { readPayments } from '../core/payments.js';
import { WORDS, fromWords, newRoot, paperKey, toWords } from '../core/paper.js';
import { BadInput, approvedSignature, contractClaims, contractSignature, join, ownerSignatures, packSignatures, parseTx, plainTx, readContract, safeTxHash, settle, unpackSignatures } from '../core/safe-tx.js';
import { OKX_CODE, expired, readAnswer, saysOkx, toOwnerSignature } from '../core/okx.js';
import { SERVICE, ServiceDown, byHash, checkRecord, firstFree, nextFree, pending } from '../core/safe-service.js';

let bad = 0, n = 0;
const is = (label, ok, extra = '') => { n++; if (!ok) bad++; console.log(`${ok ? 'pass' : 'FAIL'}  ${label} ${ok ? '' : extra}`); };
const throws = async (label, f, type = Error) => { try { await f(); is(label, false, 'did not throw'); } catch (e) { is(label, e instanceof type, e.message); } };
const SAFE = JSON.parse(fs.readFileSync(new URL('../deployments/test-safe-196.json', import.meta.url))).safe;
const USDT0 = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736', A = '0x1111111111111111111111111111111111111111', B = '0x2222222222222222222222222222222222222222';
const pub = createPublicClient({ transport: http('https://rpc.xlayer.tech', { retryCount: 5, retryDelay: 400 }) });
const abi = parseAbi(['function getTransactionHash(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,uint256) view returns (bytes32)', 'function getOwners() view returns (address[])']);

// --- real transactions, as the Safe service reports them
const owners = await pub.readContract({ address: SAFE, abi, functionName: 'getOwners' });
const all = (await (await fetch(`${SERVICE}/v2/safes/${SAFE}/multisig-transactions/`)).json()).results;
is('the service knows our three executed transactions', all.length >= 3);
for (const raw of all.slice(-3)) { const r = await checkRecord(SAFE, raw, owners); is(`nonce ${raw.nonce}: same hash, both owner signatures check out`, r.signatures.length === 2 && packSignatures(r.signatures, 2) === raw.signatures.toLowerCase()); }
const raw = all.at(-1);
const flip = { to: A, value: '1', data: '0x01', operation: 1 - raw.operation, safeTxGas: '1', baseGas: '1', gasPrice: '1', gasToken: A, refundReceiver: A, nonce: '99' };
for (const [k, v] of Object.entries(flip)) await throws(`changing ${k} is noticed`, () => checkRecord(SAFE, { ...raw, [k]: v }, owners), BadInput);
for (const k of Object.keys(flip).filter((x) => x !== 'data')) await throws(`missing ${k} is refused`, () => parseTx({ ...raw, [k]: undefined }), BadInput);
await throws('another Safe is refused', () => checkRecord(A, raw, owners), BadInput);
is('a stranger is never counted as an owner', (await checkRecord(SAFE, raw, [A, B])).signatures.length === 0);
is('one owner twice counts once', (await ownerSignatures(raw.safeTxHash, [raw.confirmations[0], raw.confirmations[0]], owners)).length === 1);
is('lookup by hash', (await byHash(SAFE, raw.safeTxHash, owners))?.hash === raw.safeTxHash);
is('nothing is pending', (await pending(SAFE, 3n, owners)).items.length === 0);
await throws('an outage is reported as an outage', () => pending(SAFE, 3n, owners, async () => new Response('', { status: 503 })), ServiceDown);
is('a lying record is counted, not shown', await pending(SAFE, 0n, owners, async () => Response.json({ results: [{ ...raw, value: '7' }, raw] })).then((r) => r.items.length === 1 && r.rejected === 1));

const odd = parseTx({ to: A, value: 12345n, data: '0xdeadbeef', operation: 1, safeTxGas: 5n, baseGas: 6n, gasPrice: 7n, gasToken: B, refundReceiver: A, nonce: 8n });
is('hash equals the Safe contract\'s own hash', safeTxHash(SAFE, odd) === (await pub.readContract({ address: SAFE, abi, functionName: 'getTransactionHash', args: [odd.to, odd.value, odd.data, 1, 5n, 6n, 7n, B, A, 8n] })));
const acc = privateKeyToAccount(generatePrivateKey()), h = safeTxHash(SAFE, odd), es = await acc.signMessage({ message: { raw: h } });
const esSafe = concat([es.slice(0, 130), toHex(parseInt(es.slice(130), 16) + 4)]);
is('an eth_sign signature is recognised', (await ownerSignatures(h, [{ signature: esSafe }], [acc.address])).length === 1);
is('on-chain approval is encoded for the Safe', settle([], [A], [A])[0].signature === concat([pad(A), pad('0x0'), '0x01']));
{
  const o = [A, B, acc.address], two = [{ owner: acc.address, signature: esSafe }, { owner: A, signature: '0x11' }], who = (l) => l.map((s) => s.owner).join();
  is('a switched-off key does not count', who(settle(two, o, [], [acc.address])) === A);
  is('its on-chain approval does', settle(two, o, [acc.address], [acc.address]).find((s) => s.owner === acc.address)?.signature === approvedSignature(acc.address));
  is('signing and approving counts once', settle(two, o, [A]).length === 2);
  is('a stranger\'s on-chain approval does not count', settle([], o, [SAFE]).length === 0);
  is('signatures are in the order the Safe wants', settle(two, o, [B]).every((s, i, l) => !i || BigInt(l[i - 1].owner) < BigInt(s.owner)));
  const sent = plainTx({ to: A, value: 3n, nonce: 9n }), call = execCall(sent, packSignatures([{ owner: acc.address, signature: es }], 1)), back = readExec(call, 9n);
  is('a sent payment reads back to the same hash', safeTxHash(SAFE, back.tx) === safeTxHash(SAFE, sent) && back.signatures.length === 1 && back.signatures[0].signature === es);
  const free = (taken) => nextFree(SAFE, 3n, owners, async () => Response.json({ results: [] }), taken);
  is('a number kept on this device is not reused', (await free([])) === 3n && (await free([3n, 4n])) === 5n && (await free([4n])) === 3n);
  is('other calls are not taken for a payment', readExec('0x1234', 0n) === null && readExec(execCall(sent, es).slice(0, 80), 9n) === null);
}
for (const v of ['-1', '1.5', '0x10', '', ' 1', 1.5, 2 ** 60, null, (2n ** 256n).toString()]) await throws(`value ${JSON.stringify(v)} is refused`, () => parseTx({ ...raw, value: v }), BadInput);

// --- decoding
const t = parseAbi(['function transfer(address,uint256)', 'function approve(address,uint256)', 'function setGuard(address)', 'function enableModule(address)', 'function multiSend(bytes)', 'function swapOwner(address,address,address)', 'function transferFrom(address,address,uint256)', 'function addOwnerWithThreshold(address,uint256)', 'function removeOwner(address,address,uint256)']);
const enc = (functionName, args) => encodeFunctionData({ abi: t, functionName, args });
const d = (x) => describe(plainTx({ nonce: 1n, ...x }), { safe: SAFE });
const pay = enc('transfer', [A, 250_000000n]);
let r = d({ to: USDT0, data: pay }); is('USDT0 payment', !r.blocked && r.actions[0].kind === 'send' && r.actions[0].amount === 250_000000n && r.actions[0].to === A && r.actions[0].token.symbol === 'USDT0' && !isControl(r.actions[0]));
r = d({ to: A, value: 5n }); is('OKB payment', !r.blocked && r.actions[0].token.symbol === 'OKB' && r.actions[0].amount === 5n);
is('empty call to itself is a cancellation', d({ to: SAFE }).actions[0].kind === 'cancel');
is('same payment on an unknown token is blocked', d({ to: B, data: pay }).blocked === 'unknown');
is('extra bytes after a payment are blocked', d({ to: USDT0, data: pay + '00' }).blocked === 'unknown');
is('dirty address padding is blocked', d({ to: USDT0, data: pay.slice(0, 10) + 'ff' + pay.slice(12) }).blocked === 'unknown');
is('OKB attached to a token payment is blocked', d({ to: USDT0, data: pay, value: 1n }).blocked === 'unknown');
r = d({ to: USDT0, data: enc('approve', [B, 2n ** 256n - 1n]) }); is('unlimited spending permission is flagged', r.actions[0].kind === 'allow' && r.actions[0].unlimited && isControl(r.actions[0]));
is('removing the guard is named', d({ to: SAFE, data: enc('setGuard', [zeroAddress]) }).actions[0].kind === 'removeGuard');
is('a module is named', d({ to: SAFE, data: enc('enableModule', [B]) }).actions[0].kind === 'enableModule');
is('an owner swap is named', d({ to: SAFE, data: enc('swapOwner', [A, A, B]) }).actions[0].newOwner === B);
is('delegatecall to a stranger is blocked', d({ to: B, data: pay, operation: 1 }).blocked === 'delegatecall');
is('gas refund is blocked', describe({ ...plainTx({ to: A, nonce: 1n }), gasPrice: 1n }, { safe: SAFE }).blocked === 'refund');
const part = (to, data, value = 0n, op = '0x00', len = size(data)) => concat([op, to, pad(toHex(value)), pad(toHex(len)), data]);
const batch = (...p) => d({ to: MULTISENDS[0], operation: 1, data: enc('multiSend', [concat(p)]) });
r = batch(part(USDT0, pay), part(A, '0x', 9n), part(SAFE, enc('setGuard', [zeroAddress])));
is('a batch shows every action, including a hidden one', !r.blocked && r.actions.map((x) => x.kind).join() === 'send,send,removeGuard');
is('delegatecall inside a batch is blocked', batch(part(USDT0, pay), part(B, pay, 0n, '0x01')).blocked === 'delegatecall');
is('a cut-off batch is blocked', batch(part(USDT0, pay, 0n, '0x00', 500)).blocked === 'batch');
is('a huge length is blocked', batch(part(USDT0, pay, 0n, '0x00', 2n ** 255n)).blocked === 'batch');
is('one unknown call blocks the whole batch', batch(part(USDT0, pay), part(B, '0x12345678')).blocked === 'unknown');
is('a batch called normally is blocked', d({ to: MULTISENDS[0], data: enc('multiSend', [part(USDT0, pay)]) }).blocked === 'unknown');
is('MultiSend addresses hold code on X Layer', (await Promise.all(MULTISENDS.map((address) => pub.getCode({ address })))).every((c) => c?.length > 2));

r = batch(part(USDT0, enc('approve', [SAFE, 500n])), part(USDT0, enc('transferFrom', [SAFE, A, 500n])));
is('money pulled out of the Safe itself is shown as a payment', !r.blocked && r.actions[1].kind === 'send' && r.actions[1].to === A && r.actions[1].amount === 500n && r.actions[1].token.symbol === 'USDT0');
r = d({ to: USDT0, data: enc('transferFrom', [B, A, 5n]) }); is('money moved between others names both sides', r.actions[0].kind === 'pull' && r.actions[0].from === B && r.actions[0].to === A);
is('owner changes carry the new threshold', d({ to: SAFE, data: enc('addOwnerWithThreshold', [B, 1n]) }).actions[0].threshold === 1n && d({ to: SAFE, data: enc('removeOwner', [A, B, 1n]) }).actions[0].threshold === 1n);
r = d({ to: SAFE, data: enc('swapOwner', [A, SAFE, B]) }); is('an owner swap names who leaves', r.actions[0].owner === getAddress(SAFE) && r.actions[0].newOwner === B);
r = describe({ ...plainTx({ to: USDT0, data: pay, nonce: 1n }), safeTxGas: 1n }, { safe: SAFE }); is('a payment that may fail in silence is blocked, but still listed', r.blocked === 'gas' && r.actions[0].kind === 'send');
is('an unknown call stays unknown when it also sets safeTxGas', describe({ ...plainTx({ to: B, data: pay, nonce: 1n }), safeTxGas: 1n }, { safe: SAFE }).blocked === 'unknown');

// --- signatures that arrive late
{ const lo = { owner: '0x1111111111111111111111111111111111111111', signature: '0xaa' }, hi = { owner: '0x9999999999999999999999999999999999999999', signature: '0xbb' };
  is('a late signature of a lower address still goes first, as a Safe demands', packSignatures(join([hi], [lo]), 2) === '0xaabb' && packSignatures([hi, lo], 2) === '0xaabb'); is('and each owner counts once', join([hi, lo], [hi]).length === 2); }

// --- signatures that an owner's own account checks (ERC-1271)
{
  const w = (n) => pad(toHex(n)), C1 = '0x3333333333333333333333333333333333333333', C2 = '0x4444444444444444444444444444444444444444', d1 = `0x${'a1'.repeat(70)}`, d2 = `0x${'b2'.repeat(5)}`, s1 = contractSignature(C1, d1), s2 = contractSignature(C2, d2), k1 = { owner: C1, signature: s1 }, k2 = { owner: C2, signature: s2 }, me = { owner: acc.address, signature: es }, o = [C2, acc.address, C1];
  is('alone it has the form that Safe\'s service keeps', s1 === concat([pad(C1), w(65), '0x00', w(70), d1]) && readContract(s1).owner === C1 && readContract(s1.toUpperCase().replace('0X', '0x')).data === d1 && readContract(contractSignature(C1, '0x')).data === '0x');
  is('any other form is refused', [`${s1}00`, s1.slice(0, -2), concat([pad(C1), w(66), '0x00', w(70), d1]), concat([pad(C1), w(65), '0x01', w(70), d1]), concat([pad(C1), w(65), '0x00', w(69), d1]), concat([pad(C1), w(65), '0x00', w(2n ** 255n), d1]), concat([pad('0x01', { size: 12 }), C1, w(65), '0x00', w(70), d1]), contractSignature(C1, `0x${'00'.repeat(16385)}`), es, approvedSignature(C1), '0x', `${s1}0`, 'hello', null, undefined, 7].every((x) => readContract(x) === null));
  const claims = contractClaims([{ signature: s1 }, { signature: s1 }, { signature: contractSignature(B, d1) }, { signature: es }, null, {}], o);
  is('only current owners can claim one, each once', claims.length === 1 && claims[0].owner === C1);
  is('a claim is never taken for a checked signature', (await ownerSignatures(h, [{ signature: s1 }], o)).length === 0 && settle([k1, me], o).map((x) => x.owner).join() === acc.address);
  is('it counts once the chain has confirmed it, also for a switched-off owner, and not for a stranger', settle([me], o, [], [C1], [k1]).length === 2 && settle([], o, [], [], [{ signature: contractSignature(B, d1) }]).length === 0 && settle([], o, [], [], [{ owner: C1, signature: s2 }]).map((x) => x.owner).join() === C2);
  is('an on-chain approval or an ordinary signature goes before it', settle([], o, [C1], [C1], [k1])[0].signature === approvedSignature(C1) && settle([{ owner: C1, signature: es }], o, [], [], [k1])[0].signature === es);
  const mine = { owner: '0x3535353535353535353535353535353535353535', signature: es }, all3 = packSignatures([k2, mine, k1], 3);
  is('first 65 bytes for each owner by address, then the data, with the right places', all3 === concat([pad(C1), w(195), '0x00', es, pad(C2), w(195 + 32 + 70), '0x00', w(70), d1, w(5), d2]));
  is('cut at the threshold, the places fit what is left, and long ones go first', packSignatures([k2, k1], 1) === s1 && packSignatures([k2, mine, k1], 1) === es && packSignatures([k2, mine, k1], 2) === concat([pad(C1), w(130), '0x00', es, w(70), d1]));
  const sent = plainTx({ to: A, value: 3n, nonce: 9n }), again = (blob) => readExec(execCall(sent, blob), 9n).signatures.map((x) => x.signature);
  is('a sent payment gives each of them back', again(all3).join() === [s1, es, s2].join() && unpackSignatures(packSignatures([k1, { owner: C2, signature: approvedSignature(C2) }], 2)).join() === [s1, approvedSignature(C2)].join() && again('0x').length === 0);
  is('damaged ones are left out, and data is never read as a signature', again(concat([pad(C1), w(64), '0x00', es])).length === 0 && again(concat([pad(C1), w(2n ** 255n), '0x00', es])).length === 0 && again(concat([es, pad(C1), w(130), '0x00', w(66), es])).join() === es && again(concat([pad(C1), w(65), '0x00', w(65), es])).join() === contractSignature(C1, es) && again(es + '00'.repeat(30)).join() === es);
  for (let i = 0; i < 300; i++) { const x = toHex(crypto.getRandomValues(new Uint8Array(i * 2 + 1))); try { again(x); readContract(x); } catch (e) { is(`random bytes ${x}`, false, e.message); } } is('random bytes never stop the reader', true);
  const ok = mlDsaKey(new Uint8Array(32).fill(5)), answer = (until, to = h, code = OKX_CODE) => concat([keccak256(ok.publicKey), toHex(until, { size: 6 }), ok.publicKey, ok.sign(hashTypedData(C.okxTypedData(C1, to, until, getAddress(code))))]), good = answer(0), claim = (u) => readContract(contractSignature(C1, answer(u)));
  is('an OKX account\'s answer becomes its owner signature', readContract(toOwnerSignature(C1, h, good, []))?.data === good && readAnswer(good).validUntil === 0 && size(contractSignature(C1, good)) === 5396);
  is('not for another hash, another account or other code', toOwnerSignature(C1, keccak256(h), good, []) === null && toOwnerSignature(C2, h, good, []) === null && toOwnerSignature(C1, h, answer(0, h, B), []) === null && toOwnerSignature(C1, h, answer(0, h, B), [B]) !== null && [es, '0x', 'no', null, { a: 1 }].every((x) => toOwnerSignature(C1, h, x, []) === null));
  is('one past its time is known, and 0 means no end', expired(claim(1000), 1000) && !expired(claim(1000), 999) && !expired(claim(0), 2e9) && !expired(readContract(s1), 2e9));
  is('only the full answer of that very account is taken for OKX\'s', saysOkx(C1, ['0x0f', 'XLayerPQCWallet', '1.0.0', 196n, C1]) && !saysOkx(C1, ['0x0f', 'XLayerPQCWallet', '1.0.0', 196n, C2]) && !saysOkx(C1, ['0x0f', 'XLayerPQCWallet', '1.0.0', 1n, C1]) && !saysOkx(C1, ['0x0f', 'Safe', '1.0.0', 196n, C1]) && !saysOkx(C1, null));
  const rec = { ...Object.fromEntries(Object.entries(odd).map(([k, v]) => [k, typeof v === 'bigint' ? String(v) : v])), safe: SAFE, safeTxHash: h, confirmations: [{ owner: acc.address, signature: s1 }, { signature: esSafe }] }, back = await checkRecord(SAFE, rec, o);
  is('a record keeps what is proven apart from what is only claimed', back.signatures.length === 1 && back.signatures[0].owner === acc.address && back.claims.length === 1 && back.claims[0].owner === C1);
}

// --- tokens that are not on the list
const pepe = unlistedToken(B, 'PEPE', 18, 1000n), held = new Map([[B, pepe]]), dt = (x) => describe(plainTx({ nonce: 1n, ...x }), { safe: SAFE, tokens: held });
r = dt({ to: B, data: pay }); is('a token the chain describes can be paid, and is marked as not on the list', !r.blocked && r.actions[0].kind === 'send' && r.actions[0].token.symbol === 'PEPE' && r.actions[0].token.unlisted === true && r.actions[0].token.address === B);
is('a payment in such a token still may not carry extra bytes or OKB', dt({ to: B, data: pay + '00' }).blocked === 'unknown' && dt({ to: B, data: pay, value: 1n }).blocked === 'unknown');
is('names that imitate a listed token or OKB are not repeated', ['USDT0', 'USDTO', 'usdt0', '0KB', 'OKB', 'U5DT0', 'WOKB', 'wokb', 'xBTC', 'USDT0.', 'U$DT0', 'U$DC', 'aXlrUSDC', 'stOKB', 'О\u200dKB', '\u202eBKO', 'A B', '', 'WAYTOOLONGNAME', null].every((s) => unlistedToken(B, s, 18, 1n).symbol.startsWith('token 0x')) && ['PEPE', 'BRK.Bx', 'USD+'].every((s) => unlistedToken(B, s, 6, 1n).symbol === s));
is('a contract that does not answer like a token stays unknown', unlistedToken(B, 'X', null, 1n) === null && unlistedToken(B, 'X', 6, null) === null && unlistedToken(B, 'X', 77, 1n) === null && unlistedToken(USDT0, 'FAKE', 1, 1n).symbol === 'USDT0');
is('the app looks up exactly the tokens it does not know', tokenCalls(plainTx({ to: B, data: pay, nonce: 1n })).join() === B && !tokenCalls(plainTx({ to: USDT0, data: pay, nonce: 1n })).length && !tokenCalls(plainTx({ to: B, data: '0x12345678', nonce: 1n })).length && tokenCalls(plainTx({ to: MULTISENDS[0], operation: 1, data: enc('multiSend', [concat([part(USDT0, pay), part(B, pay), part(B, pay), part(A, '0x', 3n)])]), nonce: 1n })).join() === B);
{ const { symbol, decimals } = (() => { const t = parseAbi(['function symbol() view returns (string)', 'function decimals() view returns (uint8)']); return { symbol: (a) => pub.readContract({ address: a, abi: t, functionName: 'symbol' }), decimals: (a) => pub.readContract({ address: a, abi: t, functionName: 'decimals' }) }; })();
  const all = await Promise.all(Object.entries(TOKENS).map(async ([a, x]) => (await decimals(a)) === x.decimals && (await symbol(a)).replace('₮', 'T') === x.symbol)); is('every listed token answers on X Layer with the name and decimals we show', all.length === 9 && all.every(Boolean)); }

// --- regular payments: stopping one
const CORE = getAddress(pad('0xc0de', { size: 20 })), see = (call) => describe(plainTx({ nonce: 1n, ...call }), { safe: SAFE, extra: C.namer(CORE, A, (x) => describe({ ...x, gasPrice: 0n }, { safe: SAFE })) }).actions[0];
{ // the setup calls count as setup only on the Safe itself
  const on = (to, name, arg) => describe(plainTx({ to, data: C.safeCall(name, [arg]), nonce: 1n }), { safe: SAFE, extra: C.namer(CORE, A) });
  is('setup calls on the Safe itself are named', on(SAFE, 'setGuard', CORE).actions[0].kind === 'install' && on(SAFE, 'setFallbackHandler', A).actions[0].kind === 'install' && on(SAFE, 'setModuleGuard', CORE).actions[0].kind === 'install' && on(SAFE, 'setModuleGuard', zeroAddress).actions[0].kind === 'removeModuleGuard');
  is('the same calls to a stranger are unknown and block the transaction', [['setGuard', CORE], ['setFallbackHandler', A], ['setModuleGuard', CORE], ['setModuleGuard', zeroAddress]].every(([n, x]) => on(B, n, x).blocked === 'unknown'));
  const mixed = describe(plainTx({ ...C.batch([{ to: USDT0, data: pay }, { to: B, data: C.safeCall('setFallbackHandler', [A]) }]), nonce: 1n }), { safe: SAFE, extra: C.namer(CORE, A) }); is('one such call hidden behind a payment blocks the whole batch', mixed.blocked === 'unknown' && mixed.actions[1].to === B);
}
const payroll = C.batch([{ to: USDT0, data: pay }, { to: B, value: 3n }]), budget = see({ to: CORE, data: C.encode('setPayee', [USDT0, A, 9n, 1, 30000]) }), order = see({ to: CORE, data: C.encode('setOrder', [payroll.to, 0n, payroll.data, 1, 1n, 2, 30000]) });
is('a budget and a standing list are not a stop, and are readable without safeTxGas', !isStop(budget) && !isStop(order) && order.inner.blocked === null && order.inner.actions.length === 2);
const noBudget = see(C.stopCall(CORE, budget, [9n, 0n, 1, 30000, 1])), noOrder = see(C.stopCall(CORE, order, [1n, 0n, 1, 30000, 2]));
is('stopping a budget names the same payee', isStop(noBudget) && noBudget.to === A && noBudget.token === USDT0);
is('stopping a list names the same list', isStop(noOrder) && C.ruleId.order(SAFE, 0, noOrder.call) === C.ruleId.order(SAFE, 0, order.call));

// --- lists of payments, as people type them
const read = (text, token = 'USDT0') => { const x = readPayments(text, token); return [x.rows.map((y) => y.amount).join(), x.bad.join(), x.vague.join()].join('|'); };
is('comma, tab, semicolon and space all work', read(`${A}, 1\n${A}\t2\n${A};3\n${A} 4.5`) === '1000000,2000000,3000000,4500000||');
is('names around a payment are ignored', read(`An Nguyen, ${A}, 1 USDT0`) === '1000000||');
is('a heading is skipped, also one that says USDT0', read(`Name, Address, Amount USDT0\n${A}, 1`) === '1000000||' && read(`\nAddress, Amount\n${A}, 1`) === '1000000||');
is('a first line with a name and an amount is not a heading', read(`An, 5\n${A}, 1`) === '1000000|1|');
is('an address without 0x is noticed', read(`${A.slice(2)}, 5\n${A}, 1`) === '1000000|1|' && read(`${A.slice(2)}, ${A}, 1`) === '|1|');
is('two addresses in one line are noticed, also a damaged one', read(`${A}, ${B}, 1`) === '|1|' && read(`${A}, 0x22, 1`) === '|1|');
is('two amounts are noticed, however they are written', ['1,200.50', '1.200,50', '1.200.000 5', '-1', '0', '1.0000001'].every((x) => read(`${A}, ${x}`) === '|1|'));
is('a sign or unit glued to a grouped number never pays a part of it', ['$1,200.50', '"$1,200.50"', '€1,200', 'US$1,200', 'USD1,200', '1,200USDT0', '1,200đ', '2 500đ', '1.200,50đ', '$100'].every((x) => read(`${A}, ${x}`) === '|1|'));
is('a name with a number in it is still only a name', read(`Shop2, ${A}, 5 USDT0`) === '5000000||');
is('a mistyped address is noticed', read('0x779Ded0c9e1022225f8E0630b35a9b54bE713737, 1') === '|1|');
is('1.200 can mean two amounts, so it is asked about', read(`${A}, 1.200`) === '||1');
{
  const c = (x) => { const r = readPayments(`${A},${x}\n${B}, 1`, 'OKB'); return [r.rows.length, r.bad.join(), r.comma.map((y) => `${y.line}:${y.was}>${y.now}`).join()].join('|'); };
  is('a comma used as a decimal point is offered as one, never paid as it stands', c('0,0002') === '1||1:0,0002>0.0002' && c(' 12,5 ') === '1||1:12,5>12.5' && c('"0,5"') === '1||1:0,5>0.5');
  is('a comma that may group thousands, and two amounts, stay refused', ['1,200', '1, 5', '0,0', '5,0x22', '1,200.50'].every((x) => c(x) === '1|1|'));
}
is('clear amounts pass', read(`${A}, 1200\n${A}, 1.2\n${A}, 0.125\n${A}, 1200.500\n${A}, 1200.50\n${A}, 1.2000`) === '1200000000,1200000,125000,1200500000,1200500000,1200000||');
is('OKB keeps 18 decimals', read(`${A}, 0.000000000000000001`, 'OKB') === '1||');

// --- numbers and check words
const waits = (...l) => l.map((nonce) => ({ tx: { nonce } }));
is('a far-away number does not push new payments away', firstFree(5n, waits(1000000n)) === 5n && firstFree(5n, waits(5n, 6n, 8n, 6n, 1000000n)) === 7n && firstFree(5n, []) === 5n);
{ // 50 junk proposals on number 5 fill the first page; 6 and 7 are taken on the next one
  const at = (nonce, i) => { const r = { ...raw, nonce: String(nonce), value: String(i), confirmations: [] }; return { ...r, safeTxHash: safeTxHash(SAFE, parseTx(r)) }; };
  const list = [...Array.from({ length: 50 }, (_, i) => at(5, i)), at(6, 1), at(7, 1)];
  const serve = async (url) => { const from = Number(new URL(url).searchParams.get('nonce__gte')), l = list.filter((r) => Number(r.nonce) >= from); return Response.json({ results: l.slice(0, 50), next: l.length > 50 ? 'x' : null }); };
  is('a crowd on one number does not hide the numbers taken after it', (await nextFree(SAFE, 5n, owners, serve)) === 8n);
}
const seven = C.fingerprint(A, WORDS), bits = BigInt(keccak256(A)) >> 179n;
is('seven check words carry the first 77 bits', seven.length === 7 && seven.reduce((v, w) => (v << 11n) | BigInt(WORDS.indexOf(w)), 0n) === bits);
is('check words do not depend on letter case, and differ between key sets', C.fingerprint(SAFE.toLowerCase(), WORDS).join() === C.fingerprint(getAddress(SAFE), WORDS).join() && C.fingerprint(B, WORDS).join() !== seven.join());

// --- paper key
const root = newRoot(), words = toWords(root), key = paperKey(root.slice());
const back = paperKey(fromWords('  ' + words.toUpperCase().replaceAll(' ', '\n ') + ' '));
is('24 words restore the same key', words.split(' ').length === 24 && back.publicKey === key.publicKey);
const list = words.split(' ');
await throws('a missing word is refused', () => fromWords(list.slice(1).join(' ')));
await throws('a misspelt word is refused', () => fromWords([...list.slice(0, 23), 'zzzz'].join(' ')));
const m = keccak256('0x1234'), sig = back.sign(m);
const ask = (x) => pub.call({ to: '0x786C617965720000000000000000000000000101', data: concat([key.publicKey, x, sig]) }).then((q) => BigInt(q.data || 0));
is('X Layer accepts the restored key\'s signature', (await ask(m)) === 1n);
is('X Layer refuses it for another message', (await ask(keccak256('0x5678'))) === 0n);

// --- the official SDK behind our wrapper
const chain = async (to, data) => (await pub.call({ to, data })).data || '0x';
const phone = mlDsaKey(crypto.getRandomValues(new Uint8Array(32))), ps = phone.sign(m);
is('X Layer accepts an SDK ML-DSA-65 signature', BigInt(await chain(ML_DSA, mlDsaInput(phone.publicKey, m, ps))) === 1n);
is('SDK and noble agree on ML-DSA-65', ml_dsa65.verify(Buffer.from(ps.slice(2), 'hex'), Buffer.from(m.slice(2), 'hex'), Buffer.from(phone.publicKey.slice(2), 'hex')));
is('signing twice gives different signatures (hedged)', phone.sign(m) !== ps);
const buf = Buffer.alloc(48, 3), kept = slhDsaKey(buf); kept.sign(m); is('a caller\'s Buffer seed is not erased by the SDK', buf.every((x) => x === 3));
await throws('only 32-byte digests can be signed', () => phone.sign('0x1234'));
phone.wipe(); await throws('a wiped key cannot sign', () => phone.sign(m));
const hs = await health(chain); is('both X Layer verifiers are healthy', hs.mlDsa === 'ok' && hs.slhDsa === 'ok', JSON.stringify(hs));
is('a switched-off verifier is noticed', (await health(async () => '0x')).mlDsa === 'off');
is('a verifier that says yes to everything is noticed', (await health(async () => pad('0x1'))).slhDsa === 'wrong');
console.log(`${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
