// Read-only attack suite. Runs the real contracts against live X Layer mainnet state through eth_call.
// Nothing is sent. Real: Safe singletons and factory, both PQ precompiles, OKX factory, USDT0.
// Injected: our contracts' code, a test driver, test balances, and (for time travel) one queue timestamp.
// Usage: node test/attacks.mjs [1.3.0|1.4.1|1.5.0]
import fs from 'node:fs';
import solc from 'solc';
import * as V from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_128s as slh } from '@noble/post-quantum/slh-dsa.js';

const RPC = process.env.XLAYER_RPC || 'https://rpc.xlayer.tech';
async function rpc(method, params) {
  let last;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) });
      const d = await r.json();
      if ('result' in d) return d.result;
      last = d.error;
      if (!/rate|limit|busy/i.test(d.error?.message || '')) break;
    } catch (e) { last = e; }
    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
  }
  throw new Error(`${method}: ${JSON.stringify(last?.message || last).slice(0, 300)}`);
}

// ---------------------------------------------------------------- compile
const TEST_SRC = `pragma solidity 0.8.28;
contract Driver { struct S { address to; bytes data; } struct R { bool ok; uint256 gas; bytes ret; }
  receive() external payable {}
  function run(S[] calldata s) external returns (R[] memory r) { r = new R[](s.length);
    for (uint i; i < s.length; i++) { uint g = gasleft(); (bool ok, bytes memory o) = s[i].to.call(s[i].data); r[i] = R(ok, g - gasleft(), o); } } }
contract Module { function go(address safe, address to) external { (bool ok,) = safe.call(abi.encodeWithSignature("execTransactionFromModule(address,uint256,bytes,uint8)", to, 1, "", 0)); require(ok); } }
contract Rogue { function go(address to, bytes calldata d) external { (bool ok,) = to.call(d); require(ok); }
  function isValidSignature(bytes32, bytes calldata) external pure returns (bytes4) { return 0x1626ba7e; }
  function proxiableUUID() external pure returns (bytes32) { return 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc; } }`;
const out = JSON.parse(solc.compile(JSON.stringify({
  language: 'Solidity',
  sources: { c: { content: fs.readFileSync(new URL('../contracts/Countersign.sol', import.meta.url), 'utf8').replace('pragma solidity 0.8.28', 'pragma solidity >=0.8.28') }, t: { content: TEST_SRC.replace('0.8.28', '>=0.8.28') } },
  settings: { evmVersion: 'cancun', viaIR: true, optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object', 'storageLayout'] } } },
})));
const errs = (out.errors || []).filter((e) => e.severity === 'error');
if (errs.length) { console.error(errs.map((e) => e.formattedMessage).join('\n')); process.exit(1); }
const CS = out.contracts.c.Countersign, HD = out.contracts.c.CountersignHandler, DR = out.contracts.t.Driver, MD = out.contracts.t.Module, RG = out.contracts.t.Rogue;
const slotOf = (label) => BigInt(CS.storageLayout.storage.find((s) => s.label === label).slot);

// ---------------------------------------------------------------- helpers
const DRV = '0xd0000000000000000000000000000000000000aa', G = '0x00000000000000000000000000000000c0de5160', H = '0x00000000000000000000000000000000c0de0a4d', MOD = '0x00000000000000000000000000000000c0de00d1';
const ROGUE = '0x00000000000000000000000000000000c0de0bad';
const PF = '0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67', MS = '0x9641d764fc13c8B624c04430C7356C1C7C8102e2', DEFAULT_HANDLER = '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99';
const USDT0 = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736', FAC = '0x44bCF038Bd03138dF5BF3C04A668eb750493753e', MLV = '0xb3d185adc428f5d00a7f9dc093c57e824567d750', IMPL = '0x43a76c37d4f3fec4103d501d35debaca011dd3b5';
const OTHER = '0xc6231f23ED545e226f15BBA502fbC3f89720a19f'; // another live Safe of ours, our driver is not an owner
const Z = V.zeroAddress, THIEF = '0x00000000000000000000000000000000000bad00', SHOP = '0x0000000000000000000000000000000000005405';
const k = V.keccak256, rnd = (n) => crypto.getRandomValues(new Uint8Array(n)), hex = V.toHex;
const enc = (t, v) => V.encodeAbiParameters(t.map((type) => ({ type })), v);
const g = (functionName, args) => V.encodeFunctionData({ abi: CS.abi, functionName, args });
const ABI = V.parseAbi([
  'function setup(address[],uint256,address,bytes,address,address,uint256,address)', 'function createProxyWithNonce(address,bytes,uint256) returns(address)',
  'function execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes) returns(bool)',
  'function setGuard(address)', 'function setFallbackHandler(address)', 'function enableModule(address)', 'function multiSend(bytes)', 'function changeThreshold(uint256)',
  'function balanceOf(address) view returns(uint256)', 'function transfer(address,uint256) returns(bool)', 'function name() view returns(string)', 'function DOMAIN_SEPARATOR() view returns(bytes32)',
  'function transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,bytes)', 'function isValidSignature(bytes32,bytes) view returns(bytes4)',
  'function createAccount((bytes32 keyHash,address validator)[] o,uint256 salt) returns(address)', 'function getAddress((bytes32 keyHash,address validator)[] o,uint256 salt) view returns(address)']);
const f = (functionName, args) => V.encodeFunctionData({ abi: ABI, functionName, args });
const mlKey = () => { const q = ml_dsa65.keygen(rnd(32)); const pk = hex(q.publicKey); return { pk, hash: k(pk), sign: (m) => hex(ml_dsa65.sign(V.hexToBytes(m), q.secretKey)) }; };
const slhKey = () => { const q = slh.keygen(rnd(48)); return { pk: hex(q.publicKey), sign: (m) => hex(slh.sign(V.hexToBytes(m), q.secretKey)) }; };
const flip = (s, i = 900) => s.slice(0, i) + (s[i] === '0' ? '1' : '0') + s.slice(i + 1);
const E = [privateKeyToAccount(hex(rnd(32))), privateKeyToAccount(hex(rnd(32)))].sort((a, b) => (BigInt(a.address) < BigInt(b.address) ? -1 : 1));
const K = mlKey(), K2 = mlKey(), EVIL = mlKey(), OK = mlKey(), B = slhKey(), B2 = slhKey(), EB = slhKey();
const okxOwners = [{ keyHash: OK.hash, validator: MLV }];

const version = process.argv[2] || '1.4.1';
const singleton = { '1.3.0': '0x3E5c63644E683549055b9Be8653de26E0B4CD36E', '1.4.1': '0x29fcB43b46531BcA003ddC8FCB67FFE91900C762' }[version]
  || '0x' + (await rpc('eth_getStorageAt', ['0x5a4e19842e09000a582c20a4f524c26fb48dd4d0', '0x0', 'latest'])).slice(-40);
const gInit = V.encodeDeployData({ abi: CS.abi, bytecode: '0x' + CS.evm.bytecode.object, args: [H] });
const hCode = '0x' + HD.evm.deployedBytecode.object;
const init = f('setup', [[E[0].address, E[1].address, DRV], 2n, Z, '0x', DEFAULT_HANDLER, Z, 0n, Z]);
const create = f('createProxyWithNonce', [singleton, init, 1n]);
const [safeRaw, gCode, okxRaw, name, sep, chainName] = await Promise.all([
  rpc('eth_call', [{ to: PF, data: create }, 'latest']),
  rpc('eth_call', [{ data: gInit }, 'latest', { [H]: { code: hCode } }]),
  rpc('eth_call', [{ to: FAC, data: f('getAddress', [okxOwners, 7n]) }, 'latest']),
  rpc('eth_call', [{ to: USDT0, data: f('name', []) }, 'latest']),
  rpc('eth_call', [{ to: USDT0, data: f('DOMAIN_SEPARATOR', []) }, 'latest']),
  rpc('eth_chainId', []),
]);
if (chainName !== '0xc4') throw new Error('not X Layer mainnet');
const S = V.getAddress('0x' + safeRaw.slice(-40)), OKX = V.getAddress('0x' + okxRaw.slice(-40));

// USDT0 balance slot: set a distinct value in every candidate slot and read back which one is used.
const cand = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [k(enc(['address', 'uint256'], [S, BigInt(i)])), V.pad(hex(5000000 + i))]));
const probe = BigInt(await rpc('eth_call', [{ to: USDT0, data: f('balanceOf', [S]) }, 'latest', { [USDT0]: { stateDiff: cand } }]));
if (probe < 5000000n || probe >= 5000300n) throw new Error('USDT0 balance slot not found');
// Only that slot is overridden in the tests: filling the others would also mark the Safe as blocked.
const usdtDiff = { [USDT0]: { stateDiff: { [k(enc(['address', 'uint256'], [S, probe - 5000000n]))]: V.pad(hex(5000000n)) } } };

let bad = 0, n = 0;
async function run(title, steps, extra = {}) {
  const data = V.encodeFunctionData({ abi: DR.abi, functionName: 'run', args: [steps.map((s) => ({ to: s[2], data: s[3] }))] });
  const res = await rpc('eth_call', [{ from: '0x1111111111111111111111111111111111111111', to: DRV, data, gas: '0x2faf080' }, 'latest', {
    [DRV]: { code: '0x' + DR.evm.deployedBytecode.object }, [G]: { code: gCode, ...(extra.guard ? { stateDiff: extra.guard } : {}) }, [H]: { code: hCode },
    [ROGUE]: { code: '0x' + RG.evm.deployedBytecode.object }, [MOD]: { code: '0x' + MD.evm.deployedBytecode.object }, [S]: { balance: hex(10n ** 18n) }, ...usdtDiff }]);
  console.log(`\n[Safe ${version}] ${title}`);
  V.decodeFunctionResult({ abi: DR.abi, functionName: 'run', data: res }).forEach((q, i) => {
    const [want, label, , , check] = steps[i];
    let why = '';
    if (!q.ok) { try { const e = V.decodeErrorResult({ abi: [...CS.abi, ...V.parseAbi(['error Error(string)'])], data: q.ret }); why = e.errorName === 'Error' ? e.args[0] : e.errorName; } catch { why = q.ret.slice(0, 42); } }
    // want: 'ok', or the exact revert reason
    const pass = want === 'ok' ? q.ok && (!check || check(q.ret)) : !q.ok && why === want;
    n++; if (!pass) bad++;
    console.log(`${pass ? 'pass' : 'FAIL'}  ${q.ok ? 'runs   ' : 'refused'} ${String(q.gas).padStart(8)}  ${label}${why ? `  (${why})` : ''}${pass ? '' : `  <-- expected ${want}`}`);
  });
}

// ---------------------------------------------------------------- Safe transactions
const types = { SafeTx: [['address', 'to'], ['uint256', 'value'], ['bytes', 'data'], ['uint8', 'operation'], ['uint256', 'safeTxGas'], ['uint256', 'baseGas'], ['uint256', 'gasPrice'], ['address', 'gasToken'], ['address', 'refundReceiver'], ['uint256', 'nonce']].map(([type, name]) => ({ type, name })) };
const hash = (x, nonce) => V.hashTypedData({ domain: { chainId: 196, verifyingContract: S }, primaryType: 'SafeTx', types, message: { to: x.to, value: x.v || 0n, data: x.d || '0x', operation: x.op || 0, safeTxGas: x.sg || 0n, baseGas: x.bg || 0n, gasPrice: x.gp || 0n, gasToken: Z, refundReceiver: x.rr || Z, nonce } });
const exec = async (x, nonce) => f('execTransaction', [x.to, x.v || 0n, x.d || '0x', x.op || 0, x.sg || 0n, x.bg || 0n, x.gp || 0n, Z, x.rr || Z, V.concat(await Promise.all(E.map((e) => e.sign({ hash: hash(x, nonce) }))))]);
const batch = (cs) => ({ to: MS, op: 1, d: f('multiSend', [V.concat(cs.map(([to, d]) => V.concat(['0x00', to, V.pad('0x0'), V.pad(hex(V.size(d))), d])))]) });
const id = (ml, b, okx) => k(enc(['address', 'bytes32', 'bytes32', 'address'], [S, ml.hash, b.pk, okx]));
const dig = (cid, action, value) => k(enc(['string', 'uint256', 'address', 'address', 'bytes32', 'bytes32', 'bytes32'], ['Countersign/v1', 196n, G, S, cid, k(V.stringToHex(action)), value]));
const enrollData = (ml, b, okx, pm = ml, pb = b, proof) => {
  const m = dig(id(ml, b, okx), 'ENROLL', V.pad('0x0')), none = V.pad('0x0');
  const o = { account: okx, keyHash: okx === Z ? none : OK.hash, salt: okx === Z ? 0n : 7n, signature: okx === Z ? '0x' : proof || okxSigner.sign(m) };
  return g('enroll', [S, ml.pk, b.pk, pm.sign(m), pb.sign(m), o]);
};
const MC3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
const together = (calls) => V.encodeFunctionData({ abi: V.parseAbi(['function aggregate((address target, bytes callData)[] calls) payable returns (uint256, bytes[])']), args: [calls.map(([target, callData]) => ({ target, callData }))] });
const cfg = (ml, b, okx) => g('configure', [ml.hash, b.pk, okx]);
const ID = id(K, B, OKX), off = f('setGuard', [Z]);
const appr = (h, signer, kind, action = 'APPROVE') => { const sig = signer.sign(dig(ID, action, h)); return g(action === 'APPROVE' ? 'approve' : 'revoke', [S, h, kind, sig]); };
const okxSigner = { sign: (h, until = 0) => { const d = V.hashTypedData({ domain: { name: 'XLayerPQCWallet', version: '1.0.0', chainId: 196, verifyingContract: OKX }, primaryType: 'SmartWalletMessage', types: { SmartWalletMessage: [{ type: 'bytes32', name: 'hash' }, { type: 'uint48', name: 'validUntil' }, { type: 'address', name: 'walletImpl' }] }, message: { hash: h, validUntil: until, walletImpl: IMPL } }); return V.concat([OK.hash, V.pad(hex(until), { size: 6 }), OK.pk, OK.sign(d), IMPL]); } };
// Installing takes one Safe transaction: safe handler, guard, keys.
const install = batch([[S, f('setFallbackHandler', [H])], [S, f('setGuard', [G])], [G, cfg(K, B, OKX)]]);
const isTrue = (r) => BigInt(r) === 1n, isFalse = (r) => BigInt(r) === 0n;
const setup = [
  ['ok', 'create an ordinary 2-of-3 Safe', PF, create],
  ['ok', 'create an OKX post-quantum account', FAC, f('createAccount', [okxOwners, 7n])],
  ['ok', 'enroll keys (both keys prove they work)', G, enrollData(K, B, OKX)],
];
const on = [...setup, ['ok', 'install with 2 ordinary signatures', S, await exec(install, 0n)], ['ok', 'reports protected', G, g('isProtected', [S]), isTrue]];
const PQ = 'PostQuantumApprovalRequired';

// USDT0 signed transfer (EIP-3009) authorised by the Safe through ERC-1271 with ordinary keys only.
const now = BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp);
const auth = [S, THIEF, 1000000n, 0n, now + 86400n, hex(rnd(32))];
const authHash = k(V.concat(['0x1901', sep, k(enc(['bytes32', 'address', 'address', 'uint256', 'uint256', 'uint256', 'bytes32'], [k(V.stringToHex('TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)')), ...auth]))]));
const safeMsg = V.hashTypedData({ domain: { chainId: 196, verifyingContract: S }, primaryType: 'SafeMessage', types: { SafeMessage: [{ type: 'bytes', name: 'message' }] }, message: { message: authHash } });
const offchain = V.concat(await Promise.all(E.map((e) => e.sign({ hash: safeMsg }))));
const steal3009 = f('transferWithAuthorization', [...auth, offchain]);
const thiefGot = (x) => (r) => BigInt(r) === x;

const pay = { to: SHOP, v: 1n }, pay2 = { to: SHOP, v: 2n };
const scenarios = {
  async 'stolen ordinary keys'() {
    const h = hash(pay, 1n);
    return [...on,
      [PQ, 'ATTACK pay with 2 ordinary keys', S, await exec(pay, 1n)],
      [PQ, 'ATTACK remove the guard', S, await exec({ to: S, d: off }, 1n)],
      [PQ, 'ATTACK swap in the thief\'s keys', S, await exec({ to: G, d: cfg(EVIL, EB, Z) }, 1n)],
      [PQ, 'ATTACK restore the old handler', S, await exec({ to: S, d: f('setFallbackHandler', [DEFAULT_HANDLER]) }, 1n)],
      [PQ, 'ATTACK enable a module', S, await exec({ to: S, d: f('enableModule', [MOD]) }, 1n)],
      [PQ, 'ATTACK drain through a gas refund', S, await exec({ to: SHOP, bg: 10n ** 6n, gp: 10n ** 10n, rr: THIEF }, 1n)],
      [PQ, 'ATTACK hide it in a MultiSend', S, await exec(batch([[S, off]]), 1n)],
      ['BadSignature', 'ATTACK approve with the thief\'s ML-DSA key', G, appr(h, EVIL, 0)],
      ['BadSignature', 'ATTACK approve with a changed signature', G, g('approve', [S, h, 0, flip(K.sign(dig(ID, 'APPROVE', h)))])],
      ['BadSignature', 'ATTACK ML-DSA signature sent as SLH-DSA', G, appr(h, K, 1)],
      ['BadSignature', 'ATTACK reuse an approval for another action', G, g('revoke', [S, h, 0, K.sign(dig(ID, 'APPROVE', h))])],
      ['NotOwner', 'ATTACK non-owner queues an escape (on a real public Safe)', G, g('queueEscape', [OTHER, OTHER, off])],
    ];
  },
  async 'normal use'() {
    const h1 = hash(pay, 1n), h2 = hash(pay2, 2n), h3 = hash(pay, 3n), h4 = hash(pay, 4n), out4 = { to: S, d: off };
    return [...on,
      [PQ, 'before approval', S, await exec(pay, 1n)],
      ['ok', 'ML-DSA approves', G, appr(h1, K, 0)],
      [PQ, 'ATTACK change the amount after approval', S, await exec(pay2, 1n)],
      ['ok', 'the same 2 signatures now pay', S, await exec(pay, 1n)],
      ['GS026', 'ATTACK replay', S, await exec(pay, 1n)],
      ['ok', 'OKX post-quantum account approves', G, appr(h2, okxSigner, 2)],
      ['ok', 'pays', S, await exec(pay2, 2n)],
      ['ok', 'SLH-DSA paper backup approves', G, appr(h3, B, 1)],
      ['ok', 'pays', S, await exec(pay, 3n)],
      ['ok', 'approve, then change your mind', G, appr(h4, K, 0)],
      ['ok', 'revoke', G, appr(h4, K, 0, 'REVOKE')],
      [PQ, 'revoked transaction', S, await exec(pay, 4n)],
      ['AlreadyDecided', 'ATTACK replay the old approval after revoke', G, appr(h4, K, 0)],
      ['ok', 'approve leaving Countersign', G, appr(hash(out4, 4n), K, 0)],
      ['ok', 'leave: guard removed', S, await exec(out4, 4n)],
      ['ok', 'reports unprotected', G, g('isProtected', [S]), isFalse],
      ['ok', 'ordinary keys work again', S, await exec(pay, 5n)]];
  },
  async 'USDT0 signed transfer: guard alone is not enough'() {
    const guardOnly = batch([[S, f('setGuard', [G])]]);
    return [['ok', 'create Safe with Safe\'s default handler', PF, create], ['ok', 'turn on the guard only', S, await exec(guardOnly, 0n)],
      ['ok', 'CONTROL thief moves USDT0 with ordinary keys, guard never asked', USDT0, steal3009],
      ['ok', 'CONTROL thief received it', USDT0, f('balanceOf', [THIEF]), (r) => BigInt(r) >= 1000000n]];
  },
  async 'USDT0 signed transfer: with Countersign'() {
    const before = BigInt(await rpc('eth_call', [{ to: USDT0, data: f('balanceOf', [THIEF]) }, 'latest']));
    const send = { to: USDT0, d: f('transfer', [SHOP, 1000000n]) };
    return [...on, ['TetherToken: invalid signature', 'ATTACK same USDT0 signed transfer', USDT0, steal3009],
      ['ok', 'thief received nothing', USDT0, f('balanceOf', [THIEF]), thiefGot(before)],
      [PQ, 'ATTACK ordinary USDT0 transfer', S, await exec(send, 1n)],
      ['ok', 'approve USDT0 payment', G, appr(hash(send, 1n), K, 0)], ['ok', 'USDT0 payment works', S, await exec(send, 1n)]];
  },
  async 'setup mistakes'() {
    const bare = { to: G, d: cfg(K, B, OKX) }, noHandler = batch([[S, f('setGuard', [G])], [G, cfg(K, B, OKX)]]);
    return [...setup,
      ['BadSignature', 'enroll with an unusable backup key', G, enrollData(K, B2, Z, K, EB)],
      ['BadSignature', 'enroll with an unusable main key', G, enrollData(K2, B, Z, EVIL, B)],
      ['BadKeyLength', 'enroll a short key', G, g('enroll', [S, K.pk.slice(0, -2), B.pk, '0x', '0x', { account: Z, keyHash: V.pad('0x0'), salt: 0n, signature: '0x' }])],
      ['NotOkxAccount', 'an owner\'s ordinary wallet given as the OKX account', G, enrollData(K2, B2, E[0].address)],
      ['NotOkxAccount', 'an ordinary Safe given as the OKX account', G, enrollData(K2, B2, OTHER)],
      ['BadSignature', 'OKX account whose key does not sign', G, enrollData(K2, B2, OKX, K2, B2, flip(okxSigner.sign(V.pad('0x1')), 6000))],
      ['NotEnrolled', 'stranger configures keys enrolled for this Safe', G, cfg(K, B, OKX)],
      [version === '1.5.0' ? 'GuardNotEnabled' : 'GS013', 'set keys without the guard', S, await exec(bare, 0n)],
      [version === '1.5.0' ? '0x' : 'GS013', 'install without the safe handler', S, await exec(noHandler, 0n)],
      ['ok', 'enable a module first', S, await exec({ to: S, d: f('enableModule', [MOD]) }, 0n)],
      [version === '1.5.0' ? '0x' : 'GS013', 'install on a Safe with a module', S, await exec(install, 1n)],
      ['ok', 'reports unprotected', G, g('isProtected', [S]), isFalse]];
  },
  async 'leave and come back'() {
    const leave = batch([[S, off]]), back = { to: S, d: f('setGuard', [G]) }, again = { to: G, d: cfg(K2, B2, Z) };
    return [...on,
      ['ok', 'queue an escape while protected', G, g('queueEscape', [S, S, off])],
      ['ok', 'approve leaving inside a MultiSend', G, appr(hash(leave, 1n), K, 0)], ['ok', 'leave', S, await exec(leave, 1n)],
      ['ok', 'old keys are forgotten', G, g('activeConfig', [S]), isFalse],
      ['NotConfigured', 'ATTACK queue an escape after leaving', G, g('queueEscape', [S, S, off])],
      ['ok', 'guard back on, keys not set yet', S, await exec(back, 2n)], ['ok', 'reports unprotected', G, g('isProtected', [S]), isFalse],
      ['ok', 'enroll new keys', G, enrollData(K2, B2, Z)], ['ok', 'configure at once, no 7-day wait', S, await exec(again, 3n)],
      ['ok', 'reports protected', G, g('isProtected', [S]), isTrue],
      [PQ, 'ATTACK ordinary keys remove the guard', S, await exec({ to: S, d: off }, 4n)]];
  },
  async 'fake OKX accounts run by an ordinary key'() {
    const fakeHash = k(ROGUE), owners = [{ keyHash: fakeHash, validator: MLV }];
    const A = V.getAddress('0x' + (await rpc('eth_call', [{ to: FAC, data: f('getAddress', [owners, 9n]) }, 'latest'])).slice(-40));
    const mod = (calls) => V.encodeFunctionData({ abi: V.parseAbi(['function go(address,bytes)']), args: [A, V.concat(['0xde77d70e', V.encodeAbiParameters([{ type: 'tuple[]', components: [{ type: 'address', name: 'a' }, { type: 'uint256', name: 'v' }, { type: 'bytes', name: 'd' }] }], [calls.map((d) => ({ a: A, v: 0n, d }))])])] });
    const add = V.encodeFunctionData({ abi: V.parseAbi(['function addOwner(bytes32,address,uint256)']), args: [EVIL.hash, MLV, 1n << 200n] });
    const up = V.encodeFunctionData({ abi: V.parseAbi(['function upgradeToAndCall(address,bytes)']), args: [ROGUE, '0x'] });
    const m = dig(id(K, B, A), 'ENROLL', V.pad('0x0'));
    const wrap = (key, kh) => { const d = V.hashTypedData({ domain: { name: 'XLayerPQCWallet', version: '1.0.0', chainId: 196, verifyingContract: A }, primaryType: 'SmartWalletMessage', types: { SmartWalletMessage: [{ type: 'bytes32', name: 'hash' }, { type: 'uint48', name: 'validUntil' }, { type: 'address', name: 'walletImpl' }] }, message: { hash: m, validUntil: 0, walletImpl: IMPL } }); return V.concat([kh, '0x000000000000', key.pk, key.sign(d), IMPL]); };
    const en = (signature) => g('enroll', [S, K.pk, B.pk, K.sign(m), B.sign(m), { account: A, keyHash: fakeHash, salt: 9n, signature }]);
    const says1271 = f('isValidSignature', [m, V.slice(wrap(EVIL, EVIL.hash), 0, 38 + 1952 + 3309)]), magic = (r) => r.startsWith('0x1626ba7e');
    return [['ok', 'create the fake account through the real OKX factory', FAC, f('createAccount', [owners, 9n])],
      ['ok', 'CONTROL ordinary contract adds a throwaway key', ROGUE, mod([add])], ['ok', 'CONTROL the account itself says yes', A, says1271, magic],
      ['BadSignature', 'ATTACK enroll with the throwaway key', G, en(wrap(EVIL, EVIL.hash))], ['BadSignature', 'ATTACK same, claiming the factory key hash', G, en(wrap(EVIL, fakeHash))],
      ['ok', 'CONTROL ordinary contract replaces the account code', ROGUE, mod([up])], ['ok', 'CONTROL the account says yes to anything', A, f('isValidSignature', [m, '0x']), magic],
      ['BadSignature', 'ATTACK enroll with an empty signature', G, en('0x')]];
  },
  async 'OKX account approvals'() {
    const h = hash(pay, 1n), d = dig(ID, 'APPROVE', h), sig = okxSigner.sign(d), a = (s) => g('approve', [S, h, 2, s]);
    return [...on, ['BadSignature', 'ATTACK empty signature', G, a('0x')], ['BadSignature', 'ATTACK expired approval', G, a(okxSigner.sign(d, 1000))],
      ['BadSignature', 'ATTACK expiry removed from a signed approval', G, a(V.concat([V.slice(okxSigner.sign(d, 1000), 0, 32), '0x000000000000', V.slice(okxSigner.sign(d, 1000), 38)]))],
      ['BadSignature', 'ATTACK other wallet code in the message', G, a(V.concat([V.slice(sig, 0, -20), ROGUE]))],
      ['ok', 'approval with a future expiry', G, a(okxSigner.sign(d, Number(now) + 3600))], ['ok', 'pays', S, await exec(pay, 1n)]];
  },
  async 'stolen ML-DSA key: rotate with the paper backup'() {
    const rot = { to: G, d: cfg(K2, B, Z) }, h = hash(rot, 1n), rot2 = { ...rot, bg: 7n }, h2 = hash(rot2, 1n), p2 = hash(pay, 2n);
    return [...on, ['ok', 'enroll new keys', G, enrollData(K2, B, Z)],
      ['ok', 'backup approves the change', G, appr(h, B, 1)], ['ok', 'thief vetoes it', G, appr(h, K, 0, 'REVOKE')], [PQ, 'change is blocked', S, await exec(rot, 1n)],
      ['ok', 'approve and run in one transaction', MC3, together([[G, appr(h2, B, 1)], [S, await exec(rot2, 1n)]])],
      ['BadSignature', 'ATTACK stolen key approves a payment', G, appr(p2, K, 0)]];
  },
  async 'stranger calls configure through the Safe fallback'() {
    return [...on, ['ok', 'enroll thief keys for this Safe (allowed, harmless)', G, enrollData(EVIL, EB, Z)],
      ['0x', 'ATTACK call configure on the Safe itself', S, cfg(EVIL, EB, Z)],
      ['ok', 'keys unchanged', G, g('activeConfig', [S]), (r) => r === ID]];
  },
  async 'escape rules'() {
    const esc = { to: S, d: off };
    const m = (nn) => dig(ID, 'CANCEL_ESCAPES', V.pad(hex(nn)));
    return [...on,
      ['EscapeNotAllowed', 'ATTACK queue a payment as an escape', G, g('queueEscape', [S, SHOP, '0x'])],
      ['EscapeNotAllowed', 'ATTACK queue a guard swap', G, g('queueEscape', [S, S, f('setGuard', [THIEF])])],
      ['NotEnrolled', 'ATTACK queue junk keys', G, g('queueEscape', [S, G, cfg(EVIL, EB, Z)])],
      ['ok', 'owner queues guard removal', G, g('queueEscape', [S, S, off])],
      ['AlreadyQueued', 'queue twice', G, g('queueEscape', [S, S, off])],
      [PQ, 'ATTACK use it before 7 days', S, await exec(esc, 1n)],
      ['BadSignature', 'cancel with the wrong key', G, g('cancelEscapes', [S, 0, EVIL.sign(m(1n))])],
      ['ok', 'SLH-DSA backup cancels', G, g('cancelEscapes', [S, 1, B.sign(m(1n))])],
      ['BadSignature', 'ATTACK replay the cancel signature', G, g('cancelEscapes', [S, 1, B.sign(m(1n))])],
      ['ok', 'can queue again after a cancel', G, g('queueEscape', [S, S, off])]];
  },
};

// Time travel: place a queue timestamp for the first escape nonce (1 after install) directly in storage.
const mapSlot = (key, slot) => k(enc(['bytes32', 'uint256'], [key, slot]));
const escKey = (nonce, to, d) => k(enc(['address', 'bytes32', 'uint256', 'address', 'bytes32'], [S, ID, nonce, to, k(d)]));
const ready = (nonce, to, d, t) => ({ [mapSlot(escKey(nonce, to, d), slotOf('escapeReadyAt'))]: V.pad(hex(t)) });
const timed = {
  'escape after 7 days: guard removal': [ready(1n, S, off, now - 60n), async () => [...on,
    [PQ, 'ATTACK ripe escape with a gas refund', S, await exec({ to: S, d: off, bg: 10n ** 6n, gp: 10n ** 10n, rr: THIEF }, 1n)],
    [PQ, 'ripe escape that could be used up by a failure (safeTxGas)', S, await exec({ to: S, d: off, sg: 200000n }, 1n)],
    [PQ, 'ATTACK ripe escape carrying value', S, await exec({ to: S, d: off, v: 1n }, 1n)],
    [PQ, 'ATTACK payment while an escape is ripe', S, await exec(pay, 1n)],
    ['ok', 'escape works', S, await exec({ to: S, d: off }, 1n)], ['ok', 'reports unprotected', G, g('isProtected', [S]), isFalse]]],
  'escape after 7 days: new keys': [ready(1n, G, cfg(K2, B2, Z), now - 60n), async () => { const nid = id(K2, B2, Z), h = hash(pay, 2n); return [...on,
    ['ok', 'enroll replacement keys', G, enrollData(K2, B2, Z)], ['ok', 'key change works', S, await exec({ to: G, d: cfg(K2, B2, Z) }, 1n)],
    ['BadSignature', 'old key can no longer approve', G, appr(h, K, 0)],
    ['ok', 'new key approves', G, g('approve', [S, h, 0, K2.sign(dig(nid, 'APPROVE', h))])], ['ok', 'pays', S, await exec(pay, 2n)]]; }],
  'escape expired after 14 days': [ready(1n, S, off, now - 7n * 86400n - 60n), async () => [...on,
    [PQ, 'ATTACK use a forgotten escape', S, await exec({ to: S, d: off }, 1n)], ['ok', 'can queue again', G, g('queueEscape', [S, S, off])]]],
  'escape cancelled': [ready(1n, S, off, now - 60n), async () => [...on,
    ['ok', 'ML-DSA cancels a ripe escape', G, g('cancelEscapes', [S, 0, K.sign(dig(ID, 'CANCEL_ESCAPES', V.pad('0x1')))])],
    [PQ, 'ATTACK use the cancelled escape', S, await exec({ to: S, d: off }, 1n)]]],
};

for (const [t, make] of Object.entries(scenarios)) await run(t, await make());
for (const [t, [diff, make]] of Object.entries(timed)) await run(t, await make(), { guard: diff });
console.log(`\n[Safe ${version}] ${n - bad}/${n} checks passed. Countersign code ${(gCode.length - 2) / 2} bytes (limit 24576).`);
process.exit(bad ? 1 : 0);
