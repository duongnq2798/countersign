// Moves our own test Safe from version 1 to version 2 on X Layer mainnet, then uses every way to pay.
//   node --env-file=.env.deploy scripts/test-safe-v2.mjs           simulates every step and shows the cost. Sends nothing.
//   node --env-file=.env.deploy scripts/test-safe-v2.mjs --send    runs it for real. Rerun to continue after a stop.
// Each step first tries X Layer's zero-fee route; DEPLOYER_KEY pays only if that is declined. All payments go back to the deployer.
// The keys are in .test-safe.json (git-ignored), made for version 1. They hold no one's money but ours.
import fs from 'node:fs';
import { createPublicClient, createWalletClient, decodeErrorResult, decodeFunctionResult, defineChain, encodeFunctionData, formatEther, getAddress, hexToBytes, http, keccak256, parseAbi, stringToHex, zeroAddress, zeroHash } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import * as C from '../core/countersign.js';
import { freeSucceeded, sendFree } from '../core/gasless.js';
import { mlDsaKey, slhDsaKey } from '../core/pqc.js';
import { ownerSignatures, packSignatures, plainTx, safeTxHash } from '../core/safe-tx.js';
import { params } from '../src/chain.js';

process.on('uncaughtException', (e) => { console.error('Stopped: ' + (e.shortMessage || e.message)); process.exit(1); });
const live = process.argv.includes('--send'), root = new URL('../', import.meta.url), json = (p) => JSON.parse(fs.readFileSync(new URL(p, root), 'utf8'));
const deployed = fs.existsSync(new URL('deployments/v2-196.json', root)) ? json('deployments/v2-196.json') : null, demo = json('src/contracts.json');
if (live && !deployed) throw new Error('Version 2 is not deployed.');
const CORE = deployed?.countersign.address || demo.core, HANDLER = deployed?.handler.address || demo.handler, FREE = deployed?.gasless.address, V1 = getAddress(json('deployments/196.json').countersign.address);
const chain = defineChain({ id: 196, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc.xlayer.tech'] } } }), transport = http(undefined, { retryCount: 6, retryDelay: 500 });
const pub = createPublicClient({ chain, transport }), account = privateKeyToAccount(process.env.DEPLOYER_KEY), wallet = createWalletClient({ account, chain, transport });
if ((await pub.getChainId()) !== 196) throw new Error('Not X Layer mainnet.');

const k = json('.test-safe.json'), safe = getAddress(k.safe), owners = k.owners.map((x) => privateKeyToAccount(x)), phone = mlDsaKey(hexToBytes(k.ml)), paper = slhDsaKey(hexToBytes(k.slh));
const policy = C.makePolicy(CORE, { safe, threshold: 1, phones: [{ publicKey: phone.publicKey }], paper: paper.publicKey });
const outFile = new URL('deployments/test-safe-v2-196.json', root), log = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : { chainId: 196, safe, countersign: CORE, note: 'Our own test Safe, not a user’s.', steps: {} };
const sabi = parseAbi(['function nonce() view returns (uint256)']), v1abi = parseAbi(['function approve(address,bytes32,uint8,bytes)', 'function status(bytes32,bytes32) view returns (uint8)']);
const nonceNow = () => pub.readContract({ address: safe, abi: sabi, functionName: 'nonce' }), until = Number((await pub.getBlock()).timestamp) + 3 * 86400;
const start = BigInt(log.firstNonce ?? await nonceNow()); log.firstNonce = String(start);
const signed = async (calls, i) => { const tx = plainTx({ ...C.batch(calls), nonce: start + BigInt(i) }), h = safeTxHash(safe, tx), s = await ownerSignatures(h, await Promise.all(owners.map(async (o) => ({ signature: await o.sign({ hash: h }) }))), owners.map((o) => o.address)); return { hash: h, call: C.execCall(tx, packSignatures(s, 2)) }; };
const execute = async (calls, i, key) => { const { hash, call } = await signed(calls, i), d = C.decisionDigest(CORE, { safe, policy: policy.address, generation: 0, action: 'transaction', subject: hash, validUntil: until }); return { to: CORE, data: C.encode('execute', [safe, hash, key === 'paper' ? C.makeProof(policy, until, 'paper', paper.sign(d)) : C.makeProof(policy, until, 'phones', [{ publicKey: phone.publicKey, signature: phone.sign(d) }]), call]) }; };
const ran = (i) => async () => (await nonceNow()) > start + BigInt(i);

const FUND = 10_000_000_000_000n, PAY = FUND / 5n, pay = [{ to: account.address, value: PAY }], ed = C.enrollDigest(CORE, policy);
const move = await signed(C.installCalls(CORE, HANDLER, safe, policy.address, '1.4.1'), 0), id1 = keccak256(params(['address', 'bytes32', 'bytes32', 'address'], [safe, keccak256(phone.publicKey), paper.publicKey, zeroAddress]));
const d1 = keccak256(params(['string', 'uint256', 'address', 'address', 'bytes32', 'bytes32', 'bytes32'], ['Countersign/v1', 196n, V1, safe, id1, keccak256(stringToHex('APPROVE')), move.hash]));
const today = Math.floor(Date.now() / 864e5), plain = await signed(pay, 1);
const steps = [
  { name: 'Put 0.00001 OKB in', to: safe, data: '0x', value: FUND },
  { name: 'Publish the approval keys for version 2', to: CORE, data: C.enrollCall(policy, paper.sign(ed), { [policy.phones[0].publicKey]: phone.sign(ed) }), done: async () => (await pub.getCode({ address: policy.address }))?.length > 2 },
  { name: 'Version 1 approves the move', to: V1, data: encodeFunctionData({ abi: v1abi, functionName: 'approve', args: [safe, move.hash, 0, phone.sign(d1)] }), paid: true, done: async () => (await pub.readContract({ address: V1, abi: v1abi, functionName: 'status', args: [id1, move.hash] })) === 1 },
  { name: 'Move from version 1 to version 2', to: safe, data: move.call, done: ran(0) },
  { name: 'THEFT: both owner signatures, no approval', to: safe, data: plain.call, refused: true, paid: true },
  { name: 'Approve with ML-DSA-65 and pay, one transaction', ...(await execute(pay, 1, 'phone')), done: ran(1) },
  { name: 'Approve with SLH-DSA (paper key) and pay, one transaction', ...(await execute(pay, 2, 'paper')), done: ran(2) },
  { name: 'Approve a weekly budget with ML-DSA-65', ...(await execute([{ to: CORE, data: C.encode('setPayee', [zeroAddress, account.address, PAY * 2n, 1, today + 30]) }], 3, 'phone')), done: ran(3) },
  { name: 'Pay inside the budget, no new approval', to: safe, data: (await signed(pay, 4)).call, done: ran(4) },
];
const [gasPrice, balance] = await Promise.all([pub.getGasPrice(), pub.getBalance({ address: account.address })]);
console.log(`Test Safe ${safe}, Countersign ${CORE}${deployed ? '' : ' (not deployed: simulated in place)'}\nWallet ${account.address}, ${formatEther(balance)} OKB\n`);
const why = (data) => { try { return decodeErrorResult({ abi: C.abi, data }).errorName; } catch { return 'other revert'; } };

if (!live) {
  const run = steps.filter((s) => !s.value), over = [{ address: demo.driver && '0xd0000000000000000000000000000000000000aa', code: demo.driver.runtime }, { address: safe, balance: FUND }];
  if (!deployed) over.push({ address: CORE, code: (await pub.call({ account: demo.from, data: demo.coreCreation })).data, nonce: 2 }, { address: HANDLER, code: demo.handlerRuntime });
  const { data } = await pub.call({ to: over[0].address, gas: 50_000_000n, data: encodeFunctionData({ abi: demo.driver.abi, functionName: 'run', args: [run.map(({ to, data: x }) => ({ to, data: x }))] }), stateOverride: over });
  const res = decodeFunctionResult({ abi: demo.driver.abi, functionName: 'run', data });
  let total = 0n, bad = false;
  for (const s of steps) {
    const r = res[run.indexOf(s)], bytes = hexToBytes(s.data), zero = BigInt(bytes.filter((b) => !b).length), tokens = zero + (BigInt(bytes.length) - zero) * 4n, a = 21000n + 4n * tokens + (r ? BigInt(r.gas) : 10000n), b = 21000n + 10n * tokens, gas = a > b ? a : b;
    const reason = r && !r.ok ? why(r.ret) : '', ok = !r || (s.refused ? reason === 'PostQuantumApprovalRequired' : r.ok);
    bad ||= !ok; total += gas; console.log(`${ok ? 'pass' : 'FAIL'}  ${s.name.padEnd(60)} ${String(gas).padStart(8)} gas ${reason}`);
  }
  console.log(`\nAt most ${formatEther(total * gasPrice)} OKB in fees if nothing is free, plus ${formatEther(FUND)} OKB for the Safe, most of which comes back. Nothing was sent.`);
  process.exit(bad ? 1 : 0);
}

const rpc = (method, p) => pub.request({ method, params: p }), save = () => fs.writeFileSync(outFile, JSON.stringify(log, null, 2) + '\n'), run = parseAbi(['function run(address safe,bytes call_)']);
// One node may not have the block yet that another one already announced.
const receipt = async (hash) => { for (let i = 0; ; i++) try { return await pub.waitForTransactionReceipt({ hash }); } catch (e) { if (i > 20) throw e; await new Promise((r) => setTimeout(r, 1500)); } };
for (const s of steps) {
  if (log.steps[s.name] || (s.done && (await s.done()))) { console.log(`skip  ${s.name} (already done)`); continue; }
  const req = { account, to: s.to, data: s.data, value: s.value || 0n };
  if (s.refused) { const e = await pub.call(req).then(() => 'accepted', (x) => why(x.walk?.((y) => typeof y.data === 'string' && y.data.startsWith('0x'))?.data)); if (e !== 'PostQuantumApprovalRequired') throw new Error(`The theft was not refused for the expected reason: ${e}`); }
  let hash, free = false;
  if (!s.paid && !s.value) try { const inner = s.to === CORE ? s.data : encodeFunctionData({ abi: run, functionName: 'run', args: [safe, s.data] }), g = await pub.estimateGas({ to: FREE, data: inner }); hash = await sendFree(rpc, FREE, inner, (g * 13n) / 10n); free = true; } catch (e) { console.log(`      zero-fee route declined: ${(e.shortMessage || e.message).slice(0, 120)}`); }
  if (!hash) { const gas = s.refused ? 250_000n : ((await pub.estimateGas(req)) * 12n) / 10n; if ((await pub.getBalance({ address: account.address })) < gas * gasPrice + req.value) throw new Error(`Not enough OKB for: ${s.name}`); hash = await wallet.sendTransaction({ ...req, gas }); }
  const r = await receipt(hash), ok = r.status === (s.refused ? 'reverted' : 'success') && (!free || freeSucceeded(r));
  console.log(`${ok ? 'pass' : 'FAIL'}  ${s.name}: ${s.refused ? 'refused' : r.status}, ${r.gasUsed} gas${free ? ', zero fee' : ''}, ${hash}`);
  if (!ok) throw new Error('Unexpected result. Nothing more was sent.');
  log.steps[s.name] = { tx: hash, gas: Number(r.gasUsed), fee: formatEther(r.gasUsed * r.effectiveGasPrice) }; save();
  for (let i = 0; s.done && i < 30 && !(await s.done()); i++) await new Promise((x) => setTimeout(x, 1000));
}
console.log(`\nSafe: ${formatEther(await pub.getBalance({ address: safe }))} OKB. Wallet: ${formatEther(await pub.getBalance({ address: account.address }))} OKB. Saved deployments/test-safe-v2-196.json`);
