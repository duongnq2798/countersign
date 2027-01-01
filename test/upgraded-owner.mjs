// What happens to a Safe when an owner takes X Layer's post-quantum upgrade and turns their ordinary key off, and how this
// project keeps that Safe working: with an approval made on-chain, and on Safe 1.5.0 also with the account's own post-quantum
// signature. Read-only: live X Layer state, the live Countersign, Safe and OKX contracts, nothing sent.
//   node test/upgraded-owner.mjs [1.3.0,1.4.1,1.5.0]
import fs from 'node:fs';
import * as V from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import * as C from '../core/countersign.js';
import { EOA_POLICY, IMPLEMENTATION_SLOT, OKX_CODE, domainAbi, eoaPolicyAbi, expired, readAnswer, saysOkx, toOwnerSignature, toProofPart } from '../core/okx.js';
import { mlDsaKey, slhDsaKey } from '../core/pqc.js';
import { approvedSignature, contractSignature, ownerSignatures, packSignatures, plainTx, readContract, safeTxHash, settle } from '../core/safe-tx.js';
import { compile, inputFor } from '../scripts/compile.mjs';
import { ownerStorage } from '../scripts/okx-account.mjs';

const live = JSON.parse(fs.readFileSync(new URL('../deployments/v2-196.json', import.meta.url))), CORE = live.countersign.address, HANDLER = live.handler.address;
let last = '';
async function rpc(method, params) {
  for (let i = 0; i < 6; i++) {
    try { const d = await fetch('https://rpc.xlayer.tech', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(25000) }).then((r) => r.json()); if ('result' in d) return d.result; last = d.error.message; if (/revert/i.test(last)) return null; } catch (e) { last = e.message; }
    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
  }
  throw new Error(`${method}: ${last}`);
}
let n = 0, bad = 0;
const is = (label, ok, out = console.log) => { n++; if (!ok) bad++; out(`${ok ? 'pass' : 'FAIL'}  ${label}`); };

// ---- a real account that turned its ordinary key off, and a genuine signature it made with that key earlier
const SWITCH = '0x89a3b71b6315754f988768dabcc301427b90bcb1f4c8eb09e72198cbf06bc68c', A = V.getAddress('0xf9056e93750238c01d7e4014a76ae72cad2b1656');
const auth = (await rpc('eth_getTransactionByHash', [SWITCH])).authorizationList[0], oldHash = V.keccak256(V.concat(['0x05', V.toRlp(['0xc4', auth.address, '0x'])]));
const oldSig = V.concat([V.pad(auth.r), V.pad(auth.s), '0x1b']), ECRECOVER = '0x0000000000000000000000000000000000000001', recoverData = (h, s) => V.concat([h, V.pad(V.slice(s, 64)), V.slice(s, 0, 64)]);
console.log(`\nOwner ${A}\nturned the ordinary key off in ${SWITCH}\n`);
is('the old signature is genuine (checked here)', (await V.recoverAddress({ hash: oldHash, signature: oldSig })) === A);
is('X Layer lists the key as turned off', BigInt(await rpc('eth_call', [{ to: EOA_POLICY, data: V.encodeFunctionData({ abi: eoaPolicyAbi, functionName: 'isEoaSignDisabled', args: [A] }) }, 'latest'])) === 1n);
const mates = [generatePrivateKey(), generatePrivateKey()].map((k) => privateKeyToAccount(k)), fresh = await mates[0].sign({ hash: oldHash });
is('X Layer now refuses that genuine signature', (await rpc('eth_call', [{ to: ECRECOVER, data: recoverData(oldHash, oldSig) }, 'latest'])) === null);
is('an ordinary key still works', V.getAddress(V.slice(await rpc('eth_call', [{ to: ECRECOVER, data: recoverData(oldHash, fresh) }, 'latest']), 12)) === mates[0].address);

// ---- the same person as owner of a real Safe
const SAFES = { '1.3.0': ['0x3E5c63644E683549055b9Be8653de26E0B4CD36E', '0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2'], '1.4.1': ['0x29fcB43b46531BcA003ddC8FCB67FFE91900C762', '0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67'], '1.5.0': ['0xEdd160fEBBD92E350D4D398fb636302fccd67C7e', '0x14F2982D601c9458F93bd70B218933A6f8165e7b'] };
const OKX_FACTORY = '0x44bCF038Bd03138dF5BF3C04A668eb750493753e', OKX_VALIDATOR = '0xb3d185adc428f5d00a7f9dc093c57e824567d750';
const abi = V.parseAbi(['function setup(address[],uint256,address,bytes,address,address,uint256,address)', 'function createProxyWithNonce(address,bytes,uint256) returns (address)', 'function approveHash(bytes32)', 'function checkSignatures(bytes32,bytes,bytes) view', 'struct Owner { bytes32 keyHash; address validator; }', 'function createAccount(Owner[],uint256) payable returns (address)', 'function getAddress(Owner[],uint256) view returns (address)', 'function isValidSignature(bytes32,bytes) view returns (bytes4)']);
const enc = (functionName, args) => V.encodeFunctionData({ abi, functionName, args }), Z = V.zeroAddress, SHOP = '0x0000000000000000000000000000000000005405', FOREVER = 2 ** 48 - 1;
const driver = compile(inputFor('contracts/sim/Driver.sol')).Driver;
const seed = (k) => crypto.getRandomValues(new Uint8Array(k)), phone = mlDsaKey(seed(32)), okxKey = mlDsaKey(seed(32)), paper = slhDsaKey(seed(48));
const okxOwner = [[{ keyHash: V.keccak256(okxKey.publicKey), validator: OKX_VALIDATOR }], 0n], okx = V.getAddress(V.slice(await rpc('eth_call', [{ to: OKX_FACTORY, data: enc('getAddress', okxOwner) }, 'latest']), 12));

/** Runs steps in one simulated call, sent by the upgraded account itself: only its code is replaced, by a loop over the steps. */
async function run(steps, safe) {
  const out = await rpc('eth_call', [{ from: mates[0].address, to: A, gas: '0x5f5e100', data: V.encodeFunctionData({ abi: driver.abi, functionName: 'run', args: [steps.map(([, to, data]) => ({ to, data }))] }) }, 'latest', { [A]: { code: `0x${driver.evm.deployedBytecode.object}` }, [safe]: { balance: V.toHex(10n ** 18n) } }]);
  if (!out) throw new Error(`simulation failed: ${last}`);
  return V.decodeFunctionResult({ abi: driver.abi, functionName: 'run', data: out });
}
/** Reports what each step did. A step without a label only prepares the next ones, and must work. */
const report = (steps, results, out) => results.forEach((r, i) => { const [label, , , want, check] = steps[i]; if (label) is(label, r.ok === want && (!check || check(r.ret)), out); else if (!r.ok) throw new Error(`step ${i} failed`); });
/** Parts that do not depend on each other run at the same time; each prints its lines together. */
const part = async (title, f) => { const lines = [`\n${title}`]; await f((l) => lines.push(l)); console.log(lines.join('\n')); };
const versions = (process.argv[2] || '1.3.0,1.4.1,1.5.0').split(',');
await Promise.all(versions.map((version) => part(`Safe ${version}, 2 of 3 owners, one of them upgraded, approving on-chain`, async (out) => {
  const [singleton, factory] = SAFES[version], owners = [A, ...mates.map((m) => m.address)];
  const create = enc('createProxyWithNonce', [singleton, enc('setup', [owners, 2n, Z, '0x', '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99', Z, 0n, Z]), BigInt(Date.now())]), safe = V.getAddress(V.slice(await rpc('eth_call', [{ to: factory, data: create }, 'latest']), 12));
  const policy = C.makePolicy(CORE, { safe, threshold: 1, phones: [{ publicKey: phone.publicKey }, { publicKey: okxKey.publicKey, account: okx }], paper: paper.publicKey }), ed = C.enrollDigest(CORE, policy);
  // OKX's account answers in its own wrapper; find the code address it names once the account exists.
  const [made] = await run([['', OKX_FACTORY, enc('createAccount', okxOwner)]], safe); if (!made.ok) throw new Error('OKX account was not created');
  const impl = '0x43a76c37d4f3fec4103d501d35debaca011dd3b5', answer = (digest) => V.concat([V.keccak256(okxKey.publicKey), '0x000000000000', okxKey.publicKey, okxKey.sign(V.hashTypedData(C.okxTypedData(okx, digest, 0, impl)))]);
  const viaOkx = (digest) => toProofPart(okx, digest, answer(digest), [Z, impl]);
  const signed = async (tx, who) => ownerSignatures(safeTxHash(safe, tx), await Promise.all(who.map(async (m) => ({ signature: await m.sign({ hash: safeTxHash(safe, tx) }) }))), owners);
  const install = plainTx({ ...C.batch(C.installCalls(CORE, HANDLER, safe, policy.address, version)), nonce: 0n });
  const pay = (nonce, value) => plainTx({ to: SHOP, value, nonce }), t1 = pay(1n, 7n), t2 = pay(2n, 8n), t3 = pay(3n, 9n);
  const execute = async (tx, approver, chainSays) => {
    const h = safeTxHash(safe, tx), d = C.decisionDigest(CORE, { safe, policy: policy.address, action: 'transaction', subject: h, validUntil: FOREVER });
    const list = settle([...(await signed(tx, [mates[0]])), { owner: A, signature: oldSig }], owners, chainSays ? [A] : [], [A]);
    return C.encode('execute', [safe, h, C.makeProof(policy, FOREVER, 'phones', [approver === 'okx' ? viaOkx(d) : { publicKey: phone.publicKey, signature: phone.sign(d) }]), C.execCall(tx, packSignatures(list, 2))]);
  };
  const okxProbe = V.keccak256('0x1234'), steps = [
    ['', OKX_FACTORY, enc('createAccount', okxOwner)], ['', factory, create],
    ['the upgraded owner’s genuine old signature is refused', safe, enc('checkSignatures', [oldHash, '0x', V.concat((await ownerSignatures(oldHash, [{ signature: oldSig }, { signature: fresh }], owners)).map((x) => x.signature))]), false],
    ['phone, OKX account and paper key are published', CORE, C.enrollCall(policy, paper.sign(ed), { [phone.publicKey]: phone.sign(ed), [okxKey.publicKey]: viaOkx(ed).signature }), true],
    ['two ordinary owners turn Countersign on', safe, C.execCall(install, packSignatures(await signed(install, mates), 2)), true],
    ['one signature short: payment refused', CORE, await execute(t1, 'phone', false), false],
    ['the upgraded owner approves on-chain', safe, enc('approveHash', [safeTxHash(safe, t1)]), true],
    ['with that approval and the phone, it is paid', CORE, await execute(t1, 'phone', true), true],
    ['they approve the next one', safe, enc('approveHash', [safeTxHash(safe, t2)]), true],
    ['an OKX post-quantum account countersigns, and it is paid', CORE, await execute(t2, 'okx', true), true],
    ['both owners agree but nobody countersigns: refused', safe, C.execCall(t3, packSignatures(await signed(t3, mates), 2)), false, (r) => r.startsWith(V.toFunctionSelector('PostQuantumApprovalRequired()'))],
    ['OKX’s own account accepts the same answer', okx, enc('isValidSignature', [okxProbe, answer(okxProbe)]), true, (r) => r.startsWith('0x1626ba7e')],
  ];
  report(steps, await run(steps, safe), out);
})));

// ---- the same kind of owner signing off-chain: their account checks the signature (ERC-1271), which Safe 1.5.0 asks for in a form it knows
const DRIVER = V.getAddress('0x00000000000000000000000000000000000d1234'), now = Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
const ordinary = () => { const a = privateKeyToAccount(generatePrivateKey()); return { address: a.address, sign: async (h) => (await ownerSignatures(h, [{ signature: await a.sign({ hash: h }) }], [a.address]))[0].signature }; };
const answers = (address, key, code) => { const answer = (h, until = 0, by = key) => V.concat([V.keccak256(by.publicKey), V.toHex(until, { size: 6 }), by.publicKey, by.sign(V.hashTypedData(C.okxTypedData(address, h, until, V.getAddress(code.at(-1)))))]); return { address, pq: true, code, answer, sign: async (h, until) => toOwnerSignature(address, h, answer(h, until), code) }; };
/** An account of its own, made by OKX's factory in the same simulation. */
async function okxAccount() {
  const key = mlDsaKey(seed(32)), who = [[{ keyHash: V.keccak256(key.publicKey), validator: OKX_VALIDATOR }], BigInt(now)], address = V.getAddress(V.slice(await rpc('eth_call', [{ to: OKX_FACTORY, data: enc('getAddress', who) }, 'latest']), 12));
  return { ...answers(address, key, [OKX_CODE]), before: [['', OKX_FACTORY, enc('createAccount', who)]] };
}
/** The real upgraded account with its real code. Its key is its owner's, so in the simulation a second key is written into its storage. */
async function upgradedAccount() {
  const a = (w) => `0x${w.slice(-40)}`, code = await rpc('eth_getCode', [A, 'latest']), to = `0x${code.slice(8, 48)}`, key = mlDsaKey(seed(32)), own = a(await rpc('eth_getStorageAt', [A, IMPLEMENTATION_SLOT, 'latest']));
  return { ...answers(A, key, [to, own]), before: [], storage: ownerStorage(key.publicKey, '0xa48003fd68de717947088704077bab34a6cd5e1b', 1) };
}
const lines = (list) => [...list].sort((x, y) => (BigInt(x.address) < BigInt(y.address) ? -1 : 1)), fails = (why) => (r) => r.includes(V.toHex(why).slice(2));
async function simulate(steps, overrides) {
  const out = await rpc('eth_call', [{ from: DRIVER, to: DRIVER, gas: '0x5f5e100', data: V.encodeFunctionData({ abi: driver.abi, functionName: 'run', args: [steps.map(([, to, data]) => ({ to, data }))] }) }, 'latest', { [DRIVER]: { code: `0x${driver.evm.deployedBytecode.object}` }, ...overrides }]);
  if (!out) throw new Error(`simulation failed: ${last}`);
  return V.decodeFunctionResult({ abi: driver.abi, functionName: 'run', data: out });
}
let count = 0;
const newSafe = async (version, owners, threshold) => { const [singleton, factory] = SAFES[version], create = enc('createProxyWithNonce', [singleton, enc('setup', [owners, BigInt(threshold), Z, '0x', '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99', Z, 0n, Z]), BigInt(Date.now()) * 100n + BigInt(count++)]); return { safe: V.getAddress(V.slice(await rpc('eth_call', [{ to: factory, data: create }, 'latest']), 12)), made: ['', factory, create] }; };
const pay = (nonce) => plainTx({ to: SHOP, value: 7n, nonce });
/** @param people the owners; all of them must agree. `onChain`: one more owner who approves with approveHash. */
async function offChain(people, out, onChain) {
  const owners = [...people.map((p) => p.address), ...(onChain ? [DRIVER] : [])], need = owners.length, { safe, made } = await newSafe('1.5.0', owners, need), pq = people.find((p) => p.pq), other = people.find((p) => p !== pq);
  // As in the app: what is proven here, what the account confirmed, what is approved on-chain.
  const list = async (h, change = {}) => { const got = await Promise.all(people.map(async (p) => ({ owner: p.address, signature: change[p.address] || await p.sign(h) }))); return settle(got.filter((x) => !readContract(x.signature)), owners, onChain ? [DRIVER] : [], people.filter((p) => p.pq).map((p) => p.address), got.filter((x) => readContract(x.signature))); };
  const packed = async (h, change) => packSignatures(await list(h, change), need), exec = async (tx, change) => C.execCall(tx, await packed(safeTxHash(safe, tx), change)), ok = (tx) => (onChain ? [['', safe, enc('approveHash', [safeTxHash(safe, tx)])]] : []);
  const policy = C.makePolicy(CORE, { safe, threshold: 1, phones: [{ publicKey: phone.publicKey }], paper: paper.publicKey }), ed = C.enrollDigest(CORE, policy), install = plainTx({ ...C.batch(C.installCalls(CORE, HANDLER, safe, policy.address, '1.5.0')), nonce: 1n });
  const t0 = pay(0n), t2 = pay(2n), h0 = safeTxHash(safe, t0), h2 = safeTxHash(safe, t2), d = C.decisionDigest(CORE, { safe, policy: policy.address, action: 'transaction', subject: h2, validUntil: FOREVER }), proof = C.makeProof(policy, FOREVER, 'phones', [{ publicKey: phone.publicKey, signature: phone.sign(d) }]);
  const good = await packed(h0), claim = (data) => ({ [pq.address]: contractSignature(pq.address, data) }), real = pq.answer(h0), place = lines(owners.map((address) => ({ address }))).findIndex((x) => x.address === pq.address), moved = (to) => V.concat([V.slice(good, 0, place * 65 + 32), V.toHex(to, { size: 32 }), V.slice(good, place * 65 + 64)]), at = Number(BigInt(V.slice(good, place * 65 + 32, place * 65 + 64)));
  // Right in every byte, but the owners stand in the wrong order.
  const swapped = await (async () => { const l = (await list(h0)).reverse(), tails = []; let p = 65 * need; const heads = l.map(({ signature }) => { if (!readContract(signature)) return signature; const t = V.slice(signature, 65), head = V.concat([V.slice(signature, 0, 32), V.toHex(p, { size: 32 }), '0x00']); tails.push(t); p += V.size(t); return head; }); return V.concat([...heads, ...tails]); })();
  const attack = (label, sigs, check) => [label, safe, C.execCall(t0, sigs), false, check], flipped = `${real.slice(0, -2)}${real.endsWith('00') ? '01' : '00'}`;
  const steps = [...people.flatMap((p) => p.before || []), made, ...ok(t0),
    ...people.filter((p) => p.pq).map((p) => ['the account confirms its own signature', p.address, enc('isValidSignature', [h0, p.answer(h0)]), true, (r) => r === V.padHex('0x1626ba7e', { dir: 'right' })]),
    attack('refused: one byte of the signature changed', await packed(h0, claim(flipped)), fails('GS024')), attack('refused: a signature for another payment', await packed(h0, claim(pq.answer(h2))), fails('GS024')),
    attack('refused: a signature made by somebody else’s key', await packed(h0, claim(other.pq ? other.answer(h0) : pq.answer(h0, 0, phone))), fails('GS024')), attack('refused: a signature whose time has passed', await packed(h0, claim(pq.answer(h0, now - 3600))), fails('GS024')),
    attack('refused: owners in the wrong order', swapped, fails('GS026')), attack('refused: data said to be one byte later', moved(at + 1)), attack('refused: data said to be inside the first part', moved(64), fails('GS021')), attack('refused: data said to be past the end', moved(V.size(good)), fails('GS022')),
    ...(pq.address === A ? [['', safe, enc('approveHash', [oldHash])], ['the same owners agree to what the old key once signed', safe, enc('checkSignatures', [oldHash, '0x', await packed(oldHash)]), true], ['refused: the real signature of the ordinary key that is off', safe, enc('checkSignatures', [oldHash, '0x', packSignatures([...(await list(oldHash)).filter((x) => x.owner !== A), { owner: A, signature: oldSig }], need)]), false]] : []),
    ['all of them agree, and a Safe without Countersign pays', safe, C.execCall(t0, good), true],
    ['approval keys are published', CORE, C.enrollCall(policy, paper.sign(ed), { [phone.publicKey]: phone.sign(ed) }), true], ...ok(install), ['the same owners turn Countersign on', safe, await exec(install), true],
    ...ok(t2), ['all owners agree but nobody countersigns: refused', safe, await exec(t2), false, (r) => r.startsWith(V.toFunctionSelector('PostQuantumApprovalRequired()'))],
    ['with the countersignature it is paid', CORE, C.encode('execute', [safe, h2, proof, await exec(t2)]), true]];
  report(steps, await simulate(steps, { [safe]: { balance: V.toHex(10n ** 18n) }, ...Object.fromEntries(people.filter((p) => p.storage).map((p) => [p.address, { stateDiff: p.storage }])) }), out);
  is('this device refuses a signature that is not for this hash, and one with bytes after it', toOwnerSignature(pq.address, h0, real, pq.code) !== null && toOwnerSignature(pq.address, h0, pq.answer(h2), pq.code) === null && readContract(`${contractSignature(pq.address, real)}00`) === null, out);
  is('and knows that one is past its time', expired(readContract(contractSignature(pq.address, pq.answer(h0, now - 3600))), now) && !expired(readContract(contractSignature(pq.address, pq.answer(h0, now + 3600))), now) && !expired(readContract(contractSignature(pq.address, real)), now), out);
}
/** Owners announce an exit from Countersign. The contract asks the Safe to check their signatures, so an OKX account's counts there too. */
async function exit(out) {
  const me = ordinary(), pq = await okxAccount(), { safe, made } = await newSafe('1.5.0', [me.address, pq.address], 2), policy = V.getAddress(`0x${'11'.repeat(20)}`), deadline = now + 86400, h = V.hashTypedData(C.escapeTypedData(CORE, { safe, newPolicy: Z, since: 1n, deadline }));
  const call = async (data) => C.encode('queueEscape', [safe, Z, deadline, packSignatures([{ owner: me.address, signature: await me.sign(h) }, { owner: pq.address, signature: contractSignature(pq.address, data) }], 2)]);
  // Time does not pass within one call, so the Safe's record (protected since second 1) is put there instead of being made.
  const steps = [...pq.before, made, ['the Safe counts as protected', CORE, C.encode('state', [safe]), true, (r) => V.getAddress(V.slice(r, 12, 32)) === policy && BigInt(V.slice(r, 64, 96)) === 1n], ['an exit with a signature for something else is refused', CORE, await call(pq.answer(V.keccak256(h))), false, (r) => r.startsWith(V.toFunctionSelector('BadOwnerSignatures()'))], ['an exit signed by an ordinary owner and an OKX account is announced', CORE, await call(pq.answer(h)), true]];
  report(steps, await simulate(steps, { [CORE]: { stateDiff: { [V.keccak256(V.concat([V.pad(safe), V.toHex(0n, { size: 32 })]))]: V.toHex((1n << 192n) | BigInt(policy), { size: 32 }) } } }), out);
}
/** Safe 1.3.0 and 1.4.1 ask in an older form that OKX's accounts do not answer. This is why those owners approve on-chain there. */
async function older(version, out) {
  const me = ordinary(), pq = await okxAccount(), { safe, made } = await newSafe(version, [me.address, pq.address], 2), h = safeTxHash(safe, pay(0n)), steps = [...pq.before, made, ['the account confirms the signature', pq.address, enc('isValidSignature', [h, pq.answer(h)]), true, (r) => r.startsWith('0x1626ba7e')], ['but this Safe does not take it', safe, C.execCall(pay(0n), packSignatures([{ owner: me.address, signature: await me.sign(h) }, { owner: pq.address, signature: await pq.sign(h) }], 2)), false]];
  report(steps, await simulate(steps, { [safe]: { balance: V.toHex(10n ** 18n) } }), out);
}
if (versions.includes('1.5.0')) await Promise.all([
  part('Safe 1.5.0, 2 of 2: an ordinary owner and an OKX account, signing off-chain', async (out) => offChain([ordinary(), await okxAccount()], out)),
  part('Safe 1.5.0, 2 of 2: two OKX accounts, signing off-chain', async (out) => offChain([await okxAccount(), await okxAccount()], out)),
  part('Safe 1.5.0, 3 of 3: an ordinary owner, one who approves on-chain, and the real upgraded account with a test key', async (out) => offChain([ordinary(), await upgradedAccount()], out, true)),
  part('Safe 1.5.0: an exit', exit),
]);
await Promise.all(versions.filter((v) => v !== '1.5.0').map((v) => part(`Safe ${v}: an OKX account signing off-chain`, (out) => older(v, out))));
{ // how the app tells such an account apart
  const ask = async (a) => { const r = await rpc('eth_call', [{ to: a, data: V.encodeFunctionData({ abi: domainAbi, functionName: 'eip712Domain' }) }, 'latest']); return r && r !== '0x' ? V.decodeFunctionResult({ abi: domainAbi, functionName: 'eip712Domain', data: r }) : null; };
  const d = await ask(A); console.log(); is('the real upgraded account says that it is an OKX post-quantum account', saysOkx(A, d)); is('an ordinary account, another contract and somebody else’s answer do not', !saysOkx(mates[0].address, await ask(mates[0].address)) && !saysOkx(live.countersign.address, await ask(live.countersign.address)) && !saysOkx(mates[0].address, d));
}

is('an ordinary 65-byte signature is not taken for an OKX answer', readAnswer(oldSig) === null);
const d = V.keccak256('0x77'), wrong = V.concat([V.keccak256(okxKey.publicKey), '0x000000000000', okxKey.publicKey, okxKey.sign(d)]);
is('an OKX answer over anything else is refused on this device', readAnswer(wrong) !== null && toProofPart(okx, d, wrong, ['0x43a76c37d4f3fec4103d501d35debaca011dd3b5']) === null);
console.log(`\n${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
