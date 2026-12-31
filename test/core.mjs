// Tests the shared core: hashing, owner signatures, decoding of hostile payloads, paper key. Uses our live test Safe (read-only).
import fs from 'node:fs';
import { concat, createPublicClient, encodeFunctionData, getAddress, http, keccak256, pad, parseAbi, size, toHex, zeroAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { MULTISENDS, describe, isControl } from '../core/decode.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { ML_DSA, health, mlDsaInput, mlDsaKey, slhDsaKey } from '../core/pqc.js';
import { fromWords, newRoot, paperKey, toWords } from '../core/paper.js';
import { BadInput, ownerSignatures, packSignatures, parseTx, plainTx, safeTxHash } from '../core/safe-tx.js';
import { SERVICE, ServiceDown, byHash, checkRecord, pending } from '../core/safe-service.js';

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
is('on-chain approval is encoded for the Safe', (await ownerSignatures(h, [], [A], [A]))[0].signature === concat([pad(A), pad('0x0'), '0x01']));
for (const v of ['-1', '1.5', '0x10', '', ' 1', 1.5, 2 ** 60, null, (2n ** 256n).toString()]) await throws(`value ${JSON.stringify(v)} is refused`, () => parseTx({ ...raw, value: v }), BadInput);

// --- decoding
const t = parseAbi(['function transfer(address,uint256)', 'function approve(address,uint256)', 'function setGuard(address)', 'function enableModule(address)', 'function multiSend(bytes)', 'function swapOwner(address,address,address)']);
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
