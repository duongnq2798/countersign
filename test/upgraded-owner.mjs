// What happens to a Safe when an owner takes X Layer's post-quantum upgrade and turns their ordinary key off, and how this
// project keeps that Safe working. Read-only: live X Layer state, the live Countersign, Safe and OKX contracts, nothing sent.
//   node test/upgraded-owner.mjs [1.3.0,1.4.1,1.5.0]
import fs from 'node:fs';
import * as V from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import * as C from '../core/countersign.js';
import { EOA_POLICY, eoaPolicyAbi, readAnswer, toProofPart } from '../core/okx.js';
import { mlDsaKey, slhDsaKey } from '../core/pqc.js';
import { ownerSignatures, packSignatures, plainTx, safeTxHash, settle } from '../core/safe-tx.js';
import { compile, inputFor } from '../scripts/compile.mjs';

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
const is = (label, ok) => { n++; if (!ok) bad++; console.log(`${ok ? 'pass' : 'FAIL'}  ${label}`); };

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
for (const version of (process.argv[2] || '1.3.0,1.4.1,1.5.0').split(',')) {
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
  console.log(`\nSafe ${version}, 2 of 3 owners, one of them upgraded`);
  (await run(steps, safe)).forEach((r, i) => { const [label, , , want, check] = steps[i]; if (label) is(label, r.ok === want && (!check || check(r.ret))); else if (!r.ok) throw new Error(`step ${i} failed`); });
}

is('an ordinary 65-byte signature is not taken for an OKX answer', readAnswer(oldSig) === null);
const d = V.keccak256('0x77'), wrong = V.concat([V.keccak256(okxKey.publicKey), '0x000000000000', okxKey.publicKey, okxKey.sign(d)]);
is('an OKX answer over anything else is refused on this device', readAnswer(wrong) !== null && toProofPart(okx, d, wrong, ['0x43a76c37d4f3fec4103d501d35debaca011dd3b5']) === null);
console.log(`\n${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
