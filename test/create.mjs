// "Create a protected Safe": the one transaction, run by an X Layer node against the live contracts. Nothing is sent.
import { decodeErrorResult, decodeFunctionResult, encodeFunctionData, getAddress, parseAbi, slice, toHex, zeroAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { compile, inputFor } from '../scripts/compile.mjs';
import * as C from '../core/countersign.js';
import * as N from '../core/create.js';
import { CORE, HANDLER } from '../core/live.js';
import { mlDsaKey, slhDsaKey } from '../core/pqc.js';
import { ownerSignatures, packSignatures, plainTx, safeTxHash, safeTxTypedData } from '../core/safe-tx.js';

const NODES = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'];
const rpc = async (method, params) => { let last; for (let i = 0; i < 6; i++) { try { const d = await (await fetch(NODES[i % 2], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) })).json(); if ('result' in d) return d.result; last = d.error.message; if (/revert/i.test(last)) throw Object.assign(new Error(last), { reverted: true }); } catch (e) { if (e.reverted) throw e; last = e.message; } await new Promise((r) => setTimeout(r, 400 * (i + 1))); } throw new Error(last); };
let passed = 0, total = 0;
const is = (name, ok, more = '') => { total++; if (ok) passed++; else process.exitCode = 1; console.log(ok ? 'pass ' : 'FAIL ', name, ok ? '' : more); };
const driver = compile(inputFor('contracts/sim/Driver.sol')).Driver, DRV = '0xd0000000000000000000000000000000000000aa', SHOP = '0x0000000000000000000000000000000000005405', FOREVER = 2 ** 48 - 1;
const views = parseAbi(['function getOwners() view returns (address[])', 'function getThreshold() view returns (uint256)', 'function nonce() view returns (uint256)', 'function VERSION() view returns (string)', 'function enableModule(address)']), view = (functionName, args = []) => encodeFunctionData({ abi: views, functionName, args });
const why = (ret) => { try { const e = decodeErrorResult({ abi: C.abi, data: ret }); return e.errorName === 'Error' ? e.args[0] : e.errorName; } catch { return ret.slice(0, 74); } };
async function play(steps, balance = {}) {
  const out = await rpc('eth_call', [{ from: '0x1111111111111111111111111111111111111111', to: DRV, gas: '0x5f5e100', data: encodeFunctionData({ abi: driver.abi, functionName: 'run', args: [steps.map(({ to, data }) => ({ to, data }))] }) }, 'latest', { [DRV]: { code: `0x${driver.evm.deployedBytecode.object}` }, ...balance }]);
  return decodeFunctionResult({ abi: driver.abi, functionName: 'run', data: out });
}
const seed = (n) => crypto.getRandomValues(new Uint8Array(n)), person = () => privateKeyToAccount(generatePrivateKey());

async function make(count, threshold) {
  const people = Array.from({ length: count }, person), owners = people.map((p) => p.address), salt = toHex(seed(32)), phone = mlDsaKey(seed(32)), paper = slhDsaKey(seed(48));
  const safe = getAddress(slice(await rpc('eth_call', [N.createCall(owners[0], salt), 'latest']), 12)), policy = C.makePolicy(CORE, { safe, threshold: 1, phones: [{ publicKey: phone.publicKey }], paper: paper.publicKey }), digest = C.enrollDigest(CORE, policy);
  const enroll = C.enrollCall(policy, paper.sign(digest), { [phone.publicKey]: phone.sign(digest) }), tx = N.setupTx({ core: CORE, handler: HANDLER, safe, policy: policy.address, owners, threshold });
  const sign = async (who, x) => packSignatures(await ownerSignatures(safeTxHash(safe, x), await Promise.all(who.map(async (p) => ({ signature: await p.signTypedData(safeTxTypedData(safe, x)) }))), who.map((p) => p.address)), who.length);
  const open = (o = {}) => N.openCall({ core: CORE, first: owners[0], salt, safe, enroll, tx, signature: o.signature, ...o });
  return { people, owners, safe, policy, phone, paper, enroll, tx, salt, sign, open, threshold };
}
const read = (r) => decodeFunctionResult({ abi: views, functionName: r[0], data: r[1].ret });

await Promise.all([[1, 1], [2, 2], [3, 2], [10, 7]].map(async ([count, threshold]) => {
  const s = await make(count, threshold), name = `${threshold} of ${count}`, first = [s.people[0]], quorum = s.people.slice(0, threshold);
  const pay = plainTx({ to: SHOP, value: 7n, nonce: 1n }), hash = safeTxHash(s.safe, pay), decision = C.decisionDigest(CORE, { safe: s.safe, policy: s.policy.address, action: 'transaction', subject: hash, validUntil: FOREVER });
  const sigs = await s.sign(quorum, pay), proof = C.makeProof(s.policy, FOREVER, 'phones', [{ publicKey: s.phone.publicKey, signature: s.phone.sign(decision) }]);
  const mod = plainTx({ to: s.safe, data: view('enableModule', [SHOP]), nonce: 1n }), few = threshold > 1 ? await s.sign(quorum.slice(1), pay) : null;
  const open = s.open({ signature: await s.sign(first, s.tx) });
  const r = await play([open, { to: s.safe, data: view('getOwners') }, { to: s.safe, data: view('getThreshold') }, { to: s.safe, data: view('VERSION') }, { to: CORE, data: C.encode('level', [s.safe]) },
    { to: s.safe, data: C.execCall(pay, sigs) }, { to: s.safe, data: C.execCall(mod, await s.sign(quorum, mod)) }, ...(few ? [{ to: CORE, data: C.encode('execute', [s.safe, hash, proof, C.execCall(pay, few)]) }] : []),
    { to: CORE, data: C.encode('execute', [s.safe, hash, proof, C.execCall(pay, sigs)]) }, { to: s.safe, data: view('nonce') }, open], { [s.safe]: { balance: '0x64' } });
  is(`${name}: one signature and one transaction open it`, r[0].ok, why(r[0].ret));
  if (!r[0].ok) return;
  is(`${name}: the address worked out here is the one the factory uses`, N.safeAddress(s.owners[0], s.salt) === s.safe);
  const k = few ? 1 : 0;
  is(`${name}: it has exactly the chosen owners and number of signatures`, [...read(['getOwners', r[1]])].sort().join() === [...s.owners].sort().join() && read(['getThreshold', r[2]]) === BigInt(threshold));
  is(`${name}: it is a Safe 1.5.0 at full protection`, read(['VERSION', r[3]]) === '1.5.0' && BigInt(r[4].ret) === 2n, r[4].ret);
  is(`${name}: enough owners alone are refused`, !r[5].ok && why(r[5].ret) === 'PostQuantumApprovalRequired', why(r[5].ret));
  is(`${name}: owners alone cannot add a module`, !r[6].ok && why(r[6].ret) === 'PostQuantumApprovalRequired', why(r[6].ret));
  if (few) is(`${name}: approval without enough owners is refused`, !r[7].ok);
  is(`${name}: owners and approval together pay`, r[7 + k].ok && read(['nonce', r[8 + k]]) === 2n, why(r[7 + k].ret));
  is(`${name}: sending the opening again does nothing`, !r[9 + k].ok);
  if (count === 3) {
    console.log(`      gas to open: ${r[0].gas}`);
    const stranger = person(), other = s.open({ signature: await s.sign([stranger], s.tx) }), swapped = N.setupTx({ core: CORE, handler: HANDLER, safe: s.safe, policy: s.policy.address, owners: [s.owners[0], stranger.address], threshold: 1 });
    const [a] = await play([other]), [b] = await play([s.open({ tx: swapped, signature: await s.sign(first, s.tx) })]), [c, d, e, f, g] = await play([N.createCall(s.owners[0], s.salt), open, s.open({ made: true, signature: await s.sign(first, s.tx) }), { to: s.safe, data: view('getOwners') }, { to: CORE, data: C.encode('level', [s.safe]) }]);
    is('a stranger’s signature cannot open it', !a.ok); is('someone who sees the transaction cannot change the owners in it', !b.ok); is('when a stranger creates the empty Safe first, the full opening is refused', c.ok && !d.ok); is('and going on without the creation gives the same owners and protection', e.ok && read(['getOwners', f]).length === 3 && BigInt(g.ret) === 2n, why(e.ret));
    // Keys made on a phone: it publishes them before the Safe exists, and the computer then opens the Safe without that call.
    const short = s.open({ enroll: '0x', signature: await s.sign(first, s.tx) }), early = { to: CORE, data: s.enroll }, other2 = await make(1, 1), foreign = C.makePolicy(CORE, { safe: s.safe, threshold: 1, phones: [{ publicKey: other2.phone.publicKey }], paper: other2.paper.publicKey }), fd = C.enrollDigest(CORE, foreign);
    const theirs = { to: CORE, data: C.enrollCall(foreign, other2.paper.sign(fd), { [other2.phone.publicKey]: other2.phone.sign(fd) }) };
    const [h] = await play([short]), [i, j, l, m, o] = await play([early, theirs, short, { to: CORE, data: C.encode('state', [s.safe]) }, { to: CORE, data: C.encode('execute', [s.safe, hash, proof, C.execCall(pay, sigs)]) }], { [s.safe]: { balance: '0x64' } });
    is('with keys from a phone that are not published yet, nothing opens', !h.ok); is('with published ones it opens in one transaction', i.ok && l.ok, why(l.ret));
    is('keys a stranger published for the same address later change nothing', j.ok && m.ret.slice(26, 66) === s.policy.address.slice(2).toLowerCase()); is('and the phone’s key then pays', o.ok, why(o.ret));
  }
}));
const A = person().address, B = person().address;
is('owners that make no sense are refused before anyone signs', N.ownersProblem([A, A], 1) === 'twice' && N.ownersProblem([A, zeroAddress], 1) === 'address' && N.ownersProblem([A, '0x0000000000000000000000000000000000000001'], 1) === 'address' && N.ownersProblem([A, B], 3) === 'threshold' && N.ownersProblem([A, B], 0) === 'threshold' && N.ownersProblem([], 1) === 'count' && N.ownersProblem([A, B], 1, B) === 'address' && N.ownersProblem([A, B], 2) === '');
console.log(`${passed}/${total} passed`);
