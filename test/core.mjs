// Tests the shared core: hashing, owner signatures, decoding of hostile payloads, paper key. Uses our live test Safe (read-only).
import fs from 'node:fs';
import { concat, createPublicClient, encodeFunctionData, getAddress, hashTypedData, http, keccak256, multicall3Abi, pad, parseAbi, size, toHex, zeroAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import * as C from '../core/countersign.js';
import { execCall, readExec } from '../core/countersign.js';
import { MULTISENDS, adminCalls, describe, isControl, isStop, tokenCalls } from '../core/decode.js';
import { TOKENS, unlistedToken } from '../core/tokens.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { ML_DSA, health, mlDsaInput, mlDsaKey, slhDsaKey } from '../core/pqc.js';
import { readPayments } from '../core/payments.js';
import { WORDS, fromWords, newRoot, paperKey, toWords } from '../core/paper.js';
import { packLink, readLink } from '../core/link.js';
import { LOOKS, listPace, orderPace, signPace } from '../core/pace.js';
import { callsTo, isProxy, isSingleton, tokensMoved } from '../core/receipt.js';
import { differences, judgePayee, looksLike, pastPayees, runId, toConfirm } from '../core/payees.js';
import { BadInput, approvedSignature, contractClaims, contractSignature, join, ownerSignatures, packSignatures, parseTx, plainTx, readContract, safeTxHash, settle, signersOf, unpackSignatures } from '../core/safe-tx.js';
import { OKX_CODE, expired, readAnswer, saysOkx, toOwnerSignature } from '../core/okx.js';
import { SERVICE, ServiceDown, byHash, byNumber, checkRecord, firstFree, nextFree, pending } from '../core/safe-service.js';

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

// --- requests to run a contract the Safe owns
{
  const X = getAddress(pad('0xa1', { size: 20 })), Y = getAddress(pad('0xa2', { size: 20 })), N = getAddress(pad('0xa3', { size: 20 })), T = B, EMPTY = getAddress(pad('0xe0', { size: 20 })), HAND = getAddress(pad('0xa4', { size: 20 })), R0 = pad('0x0'), MINTER = keccak256(toHex('MINTER_ROLE'));
  const code = new Set([X, Y, N, T, USDT0, CORE, HAND, getAddress(SAFE)]), base = { safe: SAFE, tokens: held, contracts: (a) => code.has(a), idle: () => true, extra: C.namer(CORE, HAND, (x) => describe({ ...x, gasPrice: 0n }, { safe: SAFE, tokens: held })) };
  const call = (f, args = []) => encodeFunctionData({ abi: parseAbi([`function ${f}`]), args }), on = (x, ctx = {}) => describe(plainTx({ nonce: 1n, ...x }), { ...base, ...ctx }), list = (calls, ctx) => on(C.batch(calls), ctx), shut = (r) => r.blocked === 'unknown';
  const kinds = [
    ['transferOwnership(address)', [A], { account: A }], ['acceptOwnership()', [], {}], ['renounceOwnership()', [], {}],
    ['grantRole(bytes32,address)', [MINTER, A], { account: A, role: MINTER, roleName: 'MINTER_ROLE' }], ['revokeRole(bytes32,address)', [R0, A], { account: A, role: R0, roleName: 'DEFAULT_ADMIN_ROLE' }], ['renounceRole(bytes32,address)', [pad('0x77'), A], { account: A, role: pad('0x77'), roleName: null }],
    ['pause()', [], {}], ['unpause()', [], {}], ['upgradeTo(address)', [N], { code: N }], ['upgradeToAndCall(address,bytes)', [N, '0x'], { code: N }], ['changeAdmin(address)', [A], { account: A }],
    ['upgrade(address,address)', [Y, N], { proxy: Y, code: N }], ['upgradeAndCall(address,address,bytes)', [Y, N, '0x'], { proxy: Y, code: N }], ['changeProxyAdmin(address,address)', [Y, A], { proxy: Y, account: A }],
  ], supply = [['mint(address,uint256)', [A, 7n], { account: A, amount: 7n }], ['burn(uint256)', [7n], { amount: 7n }], ['burnFrom(address,uint256)', [A, 7n], { account: A, amount: 7n }]], every = [...kinds.map((k) => [X, ...k]), ...supply.map((k) => [T, ...k])];
  for (const [to, f, args, want] of every) { const r = on({ to, data: call(f, args) }), a = r.actions[0]; is(`${f} is named, with its contract and every address in it`, !r.blocked && a.kind === 'admin' && a.signature === f && a.contract === to && isControl(a) && Object.entries(want).every(([k, v]) => a[k] === v), JSON.stringify(a, (_, v) => (typeof v === 'bigint' ? String(v) : v))); }
  const all = (label, change, ctx) => { const open = every.filter(([to, f, args]) => !shut(on(change({ to, data: call(f, args) }), ctx))).map((x) => x[1]); is(`${label}: all ${every.length} stay blocked`, !open.length, open.join()); };
  all('OKB attached', (x) => ({ ...x, value: 1n })); all('an extra byte', (x) => ({ ...x, data: `${x.data}00` })); all('an extra word', (x) => ({ ...x, data: x.data + pad('0x0').slice(2) }));
  is('a byte cut off: all stay blocked', every.every(([to, f, args]) => shut(on({ to, data: call(f, args).slice(0, -2) }))));
  is('dirty padding before an address: all stay blocked', every.filter(([, f]) => /\(address/.test(f)).every(([to, f, args]) => { const x = call(f, args); return shut(on({ to, data: `${x.slice(0, 10)}01${x.slice(12)}` })); }));
  all('sent to the Safe itself', (x) => ({ ...x, to: SAFE })); all('sent to Countersign', (x) => ({ ...x, to: CORE })); all('sent to its message handler', (x) => ({ ...x, to: HAND })); all('sent to an address without a contract', (x) => ({ ...x, to: EMPTY }));
  all('nobody asked the chain about the contract', (x) => x, { contracts: undefined }); all('the contract is a module, guard, handler or owner of this Safe', (x) => x, { contracts: () => false });
  is('delegatecall: all stay blocked', every.every(([to, f, args]) => on({ to, data: call(f, args), operation: 1 }).blocked === 'delegatecall' && d({ to: MULTISENDS[0], operation: 1, data: enc('multiSend', [part(to, call(f, args), 0n, '0x01')]) }).blocked === 'delegatecall'));
  is('a gas refund, or a failure that counts as sent, stays blocked', describe({ ...plainTx({ to: X, data: call('pause()'), nonce: 1n }), gasPrice: 1n }, base).blocked === 'refund' && describe({ ...plainTx({ to: X, data: call('pause()'), nonce: 1n }), safeTxGas: 1n }, base).blocked === 'gas');
  const up = call('upgradeToAndCall(address,bytes)', [N, '0x']);
  is('an upgrade that carries another call is blocked, even one we could name', ['0x12345678', '0x00', call('unpause()'), call('transferOwnership(address)', [A])].every((x) => shut(on({ to: X, data: call('upgradeToAndCall(address,bytes)', [N, x]) })) && shut(on({ to: X, data: call('upgradeAndCall(address,address,bytes)', [Y, N, x]) }))));
  is('an upgrade whose empty call is written in another way is blocked', shut(on({ to: X, data: up.slice(0, 74) + pad('0x60').slice(2) + pad('0x0').repeat(2).replaceAll('0x', '') })) && shut(on({ to: X, data: up.slice(0, -64) })));
  is('new code, or a contract to change, must be a contract and no part of the Safe', [EMPTY, SAFE].every((x) => shut(on({ to: X, data: call('upgradeTo(address)', [x]) })) && shut(on({ to: X, data: call('upgrade(address,address)', [x, N]) })) && shut(on({ to: X, data: call('changeProxyAdmin(address,address)', [x, A]) }))));
  is('mint and burn are read only on a token', supply.every(([f, args]) => shut(on({ to: X, data: call(f, args) }))) && on({ to: T, data: call('burn(uint256)', [7n]) }).actions[0].token.unlisted === true);
  is('mint is blocked where the token may spend the Safe\'s money, or nobody asked', shut(on({ to: T, data: call('mint(address,uint256)', [A, 7n]) }, { idle: () => false })) && shut(on({ to: T, data: call('mint(address,uint256)', [A, 7n]) }, { idle: undefined })));
  const near = '0x1111111111111111111111111111111111111112'; is('a new owner that looks like another is given in full', on({ to: X, data: call('transferOwnership(address)', [near]) }).actions[0].account === near);
  r = list([{ to: USDT0, data: pay }, { to: X, data: call('transferOwnership(address)', [A]) }, { to: A, value: 9n }]); is('hidden between two payments it is listed, and marked as control', !r.blocked && r.actions.map((a) => a.kind).join() === 'send,admin,send' && r.actions.filter(isControl).length === 1);
  const own = { to: X, data: call('pause()') }; is('one call we cannot name next to it blocks the whole batch', shut(list([own, { to: X, data: '0x12345678' }])) && shut(list([own, { to: EMPTY, data: call('pause()') }])) && shut(list([own, { ...own, value: 1n }])));
  const power = [{ to: USDT0, data: enc('approve', [X, 1n]) }, { to: SAFE, data: enc('enableModule', [X]) }, { to: SAFE, data: enc('setGuard', [X]) }, { to: SAFE, data: enc('addOwnerWithThreshold', [X, 1n]) }, { to: SAFE, data: enc('swapOwner', [A, A, X]) }, { to: SAFE, data: C.safeCall('setFallbackHandler', [X]) }];
  is('a contract that gets spending or control in the same batch is blocked, in either order', power.every((p) => shut(list([p, own])) && shut(list([own, p]))) && shut(list([power[0], { to: Y, data: call('upgrade(address,address)', [X, N]) }])));
  is('taking its spending away in the same batch is not', !list([{ to: USDT0, data: enc('approve', [X, 0n]) }, own]).blocked);
  const standing = (calls) => { const b = C.batch(calls); return on({ to: CORE, data: C.encode('setOrder', [b.to, b.value || 0n, b.data, b.operation, 1n, 2, 30000]) }).actions[0]; };
  is('a standing list may never hold one', [[own], [{ to: USDT0, data: pay }, own]].every((l) => standing(l).kind === 'order' && standing(l).inner.blocked === 'unknown') && standing([{ to: USDT0, data: pay }, { to: A, value: 1n }]).inner.blocked === null);
  const known = new Set([...every.map(([, f]) => keccak256(toHex(f)).slice(0, 10)), '0xa9059cbb', '0x095ea7b3', '0x23b872dd', '0x39509351']);
  const other = ['setOperator(address)', 'setOwner(address)', 'setMinter(address)', 'setApprovalForAll(address,bool)', 'deposit(uint256,address)', 'withdraw(uint256)', 'burn(address,uint256)', 'mint(uint256,address)', 'mint(address)', 'setPeer(uint32,bytes32)', 'setDelegate(address)', 'execTransaction(address,uint256)', 'approveHash(bytes32)', 'permit(address,address,uint256,uint256,uint8,bytes32,bytes32)', 'initialize(address)', 'multicall(bytes[])'].map((f) => keccak256(toHex(f)).slice(0, 10));
  for (let i = 0; i < 2000; i++) other.push(keccak256(toHex(i)).slice(0, 10));
  is('every other function stays blocked, on a contract and on a token, with any arguments', other.filter((x) => !known.has(x)).every((x) => ['', pad(A).slice(2), pad(A).slice(2).repeat(2), (pad(A) + pad('0x7').slice(2)).slice(2), (pad(A) + pad('0x40').slice(2) + pad('0x0').slice(2)).slice(2)].every((args) => shut(on({ to: X, data: x + args })) && shut(on({ to: T, data: x + args })))));
  is('the app asks about every contract in a request, and about no account', adminCalls(plainTx({ ...C.batch([{ to: USDT0, data: pay }, { to: X, data: call('upgrade(address,address)', [Y, N]) }, { to: X, data: call('transferOwnership(address)', [A]) }, { to: A, value: 1n }]), nonce: 1n })).join() === [X, Y, N].join());
}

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

// --- a payment inside a link
{ const me = [generatePrivateKey(), generatePrivateKey()].map(privateKeyToAccount), tx = plainTx({ to: USDT0, data: encodeFunctionData({ abi: parseAbi(['function transfer(address,uint256)']), functionName: 'transfer', args: [B, 1_200_500_000n] }), nonce: 12n }), hash = safeTxHash(SAFE, tx), sigs = await Promise.all(me.map((a) => a.sign({ hash }))), who = me.map((a) => a.address);
  const url = (p) => `https://countersignpq.com/app#/${SAFE}/tx/${hash}/${p}`, one = packLink({ tx, signatures: sigs.slice(0, 1) }), two = packLink({ tx, signatures: sigs }), plain = (b) => JSON.parse(JSON.stringify(b, (_, v) => (typeof v === 'bigint' ? String(v) : v)));
  is('a payment fits in a link short enough for a clear code', url(one).length < 330 && url(two).length < 420, `${url(one).length} ${url(two).length}`);
  const r = await checkRecord(SAFE, readLink(two, { safe: SAFE, hash }), who); is('and comes back the same, with both signatures', r.hash === hash && r.signatures.length === 2 && JSON.stringify(plain(r.tx)) === JSON.stringify(plain(tx)));
  const odd = { ...tx, value: 5n, operation: 1, safeTxGas: 7n, baseGas: 256n, gasPrice: 9n, gasToken: USDT0, refundReceiver: A, data: `0x${'00'.repeat(700)}ff00`, nonce: 2n ** 200n }, h2 = safeTxHash(SAFE, odd); is('every field travels, however unusual', (await checkRecord(SAFE, readLink(packLink({ tx: odd }), { safe: SAFE, hash: h2 }), [])).hash === h2);
  const old = btoa(unescape(encodeURIComponent(JSON.stringify(plain({ ...tx, safe: SAFE, safeTxHash: hash, confirmations: [{ signature: sigs[0] }] }))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); is('links from before still open', (await checkRecord(SAFE, readLink(old, { safe: SAFE, hash }), who)).signatures.length === 1);
  let caught = 0, tried = 0; for (let k = 1; k < one.length; k += 7) { tried++; const x = one.slice(0, k) + (one[k] === 'A' ? 'B' : 'A') + one.slice(k + 1); try { const c = await checkRecord(SAFE, readLink(x, { safe: SAFE, hash }), who); if (c.signatures.length === 0 || c.hash === hash) caught++; } catch { caught++; } } is('a changed letter never gives another payment or another signature', caught === tried, `${caught}/${tried}`);
  for (const [why, x] of [['cut short', one.slice(0, -5)], ['too long', `${one}AAAA`], ['nonsense', 'hello'], ['empty', '']]) await throws(`a link that is ${why} is no payment`, () => readLink(x, { safe: SAFE, hash }));
  is('a receipt names its transaction', readLink(packLink({ tx, chain: h2 }), { safe: SAFE, hash }).transactionHash === h2); is('and the check passes it on', (await checkRecord(SAFE, { ...readLink(packLink({ tx, chain: h2 }), { safe: SAFE, hash }) }, [])).chain === h2);
  // who signed, when the owners may have changed since
  const list = sigs.map((signature) => ({ signature })), made = { signature: approvedSignature(A) }, by = async (l, o) => { const r = await signersOf(hash, l, o); return `${r.names.map((x) => x.owner).sort()}|${r.all}`; }, both = [...who].sort().join();
  is('who signed is read from the payment itself', await by(list, { owners: who }) === `${both}|true`); is('a name somebody wrote behind the signatures is not one', await by([...list, made], { owners: [...who, A] }) === `${both}|false` && await by([...list, made], { owners: who }) === `${both}|false`);
  is('an approval counts when the Safe has it', (await by([...list, made], { owners: [...who, A], agreed: [getAddress(A)] })).endsWith('|true')); is('somebody who is no owner today is not named', await by(list, { owners: [who[0]] }) === `${who[0]}|false`); is('nor is a signature nobody can read', await by([...list, { signature: `0x${'00'.repeat(64)}63` }], { owners: who }) === `${both}|false`);
  const word = contractSignature(A, '0x1234'); is('a signature of an owner’s account counts when that account confirmed it', await by([{ signature: word }], { owners: [A] }) === '|false' && (await signersOf(hash, [{ signature: word }], { owners: [A], known: [{ signature: word }] })).all);
  // the call that was sent
  const sent = execCall(tx, packSignatures([{ owner: who[0], signature: sigs[0] }], 1)), CORE2 = '0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e', MC = '0xcA11bde05977b3631167028862bE2a173976CA11', at = (to, input, nonce = 12n) => callsTo(SAFE, { to, input }, { core: CORE2, nonce }).map((x) => x.hash).join(), inside = (safe) => encodeFunctionData({ abi: C.abi, functionName: 'execute', args: [safe, hash, '0x01', sent] }), steps = (allowFailure, target = SAFE) => encodeFunctionData({ abi: multicall3Abi, functionName: 'aggregate3', args: [[{ target: A, allowFailure: false, callData: '0x' }, { target, allowFailure, callData: sent }]] });
  is('a payment is read from the call that was sent', at(SAFE, sent) === hash); is('not under another number', at(SAFE, sent, 13n) !== hash); is('also inside Countersign', at(CORE2, inside(SAFE)) === hash); is('another call is none', at(SAFE, '0x12345678') === '' && at(null, sent) === '');
  is('not when a stranger’s contract was given the same bytes', at(A, sent) === '' && at(A, inside(SAFE)) === ''); is('nor when Countersign was asked for another Safe', at(CORE2, inside(A)) === ''); is('a step that may not fail counts, one that may does not', at(MC, steps(false)) === hash && at(MC, steps(true)) === '' && at(MC, steps(false, A)) === ''); }
// --- what a receipt proves
{ const code = JSON.parse(fs.readFileSync(new URL('./safe-proxy.json', import.meta.url))).code, w = (a) => `0x${'0'.repeat(24)}${a.slice(2)}`, pay = (to, amount, address = USDT0) => ({ kind: 'send', to, amount, token: { address } }), log = (from, to, n, address = USDT0) => ({ address, topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', w(from), w(to)], data: toHex(n, { size: 32 }) });
  is('a real Safe is known by its code', isProxy(code) && !isProxy(code.replace('6080', '6081')) && !isProxy('0x')); is('and by what stands behind it', isSingleton(w('0x29fcB43b46531BcA003ddC8FCB67FFE91900C762')) && !isSingleton(w(A)) && !isSingleton('0x'));
  is('a token payment needs the token’s own record', tokensMoved(SAFE, [pay(A, 5n)], [log(SAFE, A, 5n)]) && !tokensMoved(SAFE, [pay(A, 5n)], []));
  for (const [why, l] of [['another payee', log(SAFE, B, 5n)], ['another amount', log(SAFE, A, 4n)], ['another sender', log(B, A, 5n)], ['another token', log(SAFE, A, 5n, B)]]) is(`not a record with ${why}`, !tokensMoved(SAFE, [pay(A, 5n)], [l]));
  is('two equal payments need two records', !tokensMoved(SAFE, [pay(A, 5n), pay(A, 5n)], [log(SAFE, A, 5n)]) && tokensMoved(SAFE, [pay(A, 5n), pay(A, 5n)], [log(SAFE, A, 5n), log(SAFE, A, 5n)])); is('OKB writes none, and is not asked about', tokensMoved(SAFE, [pay(A, 5n, null)], [])); }
{ const other = all.filter((r) => r.isExecuted), want = other.at(-1), got = await byNumber(SAFE, BigInt(want.nonce), async () => new Response(JSON.stringify({ results: [want, { ...other[0], nonce: want.nonce }, { ...want, transactionHash: null }] })));
  is('of the records for one number, only the honest one counts', got.length === 1 && got[0].hash === want.safeTxHash && got[0].chain === want.transactionHash); }

// --- was this payee paid before?
{ const P = '0x1234000000000000000000000000000000005678', FAKE = '0x1234ff00000000000000000000000000000f5678', Q = '0x9999000000000000000000000000000000005678', c = (k) => `0x${String(k).padStart(64, '0')}`, run = (nonce, to = [], clear = true) => ({ nonce: BigInt(nonce), chain: c(nonce), hash: c(nonce + 50), to, clear }), ids = (l) => l.map((x) => x.chain).join(), ok = (v = true) => new Map([0, 1, 2, 3, 4].map((k) => [`${c(k)}/${c(k + 50)}`, v]));
  is('same ends, other address', looksLike(P, FAKE) && !looksLike(P, Q) && !looksLike(P, P.toUpperCase().replace('0X', '0x'))); const d = differences(FAKE, P); is('what differs is marked, and nothing is lost', d.map((x) => x.text).join('') === getAddress(FAKE) && d.filter((x) => x.diff).map((x) => x.text.toLowerCase()).join() === 'ff,f');
  const whole = pastPayees([run(0), run(1, [P, P]), run(2, [A]), run(3, [P])], { nonce: 4n }), two = judgePayee(P, whole, ok()); is('paid twice before, counted once for each transaction', two.kind === 'before' && two.times === 2 && !two.least && two.last.chain === c(3));
  is('only the receipts that are needed are read', ids(toConfirm([P], whole)) === [c(3), c(1)].join() && toConfirm([B], whole).length === 0); is('new, when every number is accounted for', judgePayee(B, whole, ok()).kind === 'first'); is('one with the same ends is named', judgePayee(FAKE, whole, ok()).kind === 'first' && judgePayee(FAKE, whole, ok()).alike[0].to === getAddress(P) && judgePayee(FAKE, whole, ok()).alike[0].sure && ids(toConfirm([FAKE], whole)).includes(c(3)));
  is('listed but on no receipt: not known', judgePayee(P, whole, ok(false)).kind === 'unknown' && judgePayee(FAKE, whole, ok(false)).kind !== 'first'); for (const [why, m] of [['shows something else', ok(false)], ['is not there', new Map()]]) { const x = judgePayee(FAKE, whole, m); is(`the warning stays when the receipt ${why}, and says that it is not confirmed`, x.alike.length === 1 && !x.alike[0].sure); }
  const real = run(1, [P]), lie = { ...run(2, [B]), chain: real.chain }, past2 = pastPayees([real, lie], { nonce: 3n }); is('a made-up payment that points at a real receipt proves nothing', runId(real) !== runId(lie) && judgePayee(B, past2, new Map([[runId(real), true], [runId(lie), false]])).kind === 'unknown');
  for (const [why, past] of [['older ones are missing', pastPayees([run(3, [A])], { nonce: 4n, more: true })], ['a number is missing', pastPayees([run(0), run(3, [A])], { nonce: 4n })], ['one is not understood', pastPayees([run(0, [], false), run(1, [A])], { nonce: 2n })], ['a module can pay too', pastPayees([run(0), run(1, [A])], { nonce: 2n, modules: true })], ['a number is there twice', pastPayees([run(0), run(1, [A]), run(1, [Q])], { nonce: 2n })]]) is(`never called new when ${why}`, judgePayee(B, past, ok()).kind === 'absent');
  is('and nothing is said when nothing was checked', judgePayee(B, pastPayees([], { nonce: 1n }), ok()).kind === 'unknown'); is('a Safe that never ran anything has no earlier payee', judgePayee(B, pastPayees([], { nonce: 0n }), ok()).kind === 'first');
  is('with a gap it is "at least"', judgePayee(P, pastPayees([run(3, [P])], { nonce: 4n }), ok()).least === true); }

// --- how often an open page asks
{ const M = 60_000; is('an open order is asked about once a second', orderPace(0) === 1000); is('less after some minutes, and not at all after ten', orderPace(4 * M) > 1000 && orderPace(10 * M) === 0 && listPace(10 * M, 0) === 0 && signPace(10 * M, 0) === 0);
  is('the list every ten seconds at first, then less', listPace(0, 0) === 10_000 && listPace(0, 5 * M) === 30_000); is('and less again when the service is busy', listPace(0, 0, true) === M && signPace(0, 0, true) === M);
  is('the first looks for what happened are quick, the last is later than the service needs', LOOKS[0] === 0 && LOOKS[1] === 500 && LOOKS.reduce((a, b) => a + b) > 30_000); }
console.log(`${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
