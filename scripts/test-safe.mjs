// Proves Countersign on a real Safe on X Layer mainnet: owner signatures alone are refused, a post-quantum approval pays.
//   node --env-file=.env scripts/test-safe.mjs            simulates every step and shows the cost. Sends nothing.
//   node --env-file=.env scripts/test-safe.mjs --send     runs it for real, paid by DEPLOYER_KEY. Rerun to continue after a stop.
// The test Safe's keys go to .test-safe.json (git-ignored). Both payments go back to the deployer.
import fs from 'node:fs';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_128s as slh } from '@noble/post-quantum/slh-dsa.js';
import {
  concat, createPublicClient, createWalletClient, decodeErrorResult, decodeFunctionResult, defineChain, encodeFunctionData, formatEther, getAddress,
  hashTypedData, hexToBytes, http, keccak256, pad, parseAbi, size, stringToHex, toHex,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { ZERO, enc, params, word } from '../web/src/chain.js';

process.on('uncaughtException', (e) => { console.error('Stopped: ' + (e.shortMessage || e.message)); process.exit(1); });
const live = process.argv.includes('--send'), root = new URL('../', import.meta.url);
const json = (p) => JSON.parse(fs.readFileSync(new URL(p, root), 'utf8'));
const { Countersign: CS, Driver } = json('web/src/contracts.json'), dep = json('deployments/196.json');
const GUARD = getAddress(dep.countersign.address), HANDLER = getAddress(dep.handler.address);
const FACTORY = '0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67', SINGLETON = '0x29fcB43b46531BcA003ddC8FCB67FFE91900C762';
const MULTISEND = '0x9641d764fc13c8B624c04430C7356C1C7C8102e2', DEFAULT_HANDLER = '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99';
const DRIVER = '0xd0000000000000000000000000000000000000aa', NONE = pad('0x0');
const FUND = 10_000_000_000_000n, PAY = FUND / 2n; // 0.00001 OKB in, two payments of 0.000005 OKB back

const chain = defineChain({ id: 196, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc.xlayer.tech'] } } });
const transport = http(undefined, { retryCount: 6, retryDelay: 500 });
const pub = createPublicClient({ chain, transport }), account = privateKeyToAccount(process.env.DEPLOYER_KEY), wallet = createWalletClient({ account, chain, transport });
if ((await pub.getChainId()) !== 196) throw new Error('Not X Layer mainnet.');

const keyFile = new URL('.test-safe.json', root);
let k = fs.existsSync(keyFile) ? json('.test-safe.json') : null;
if (!k) {
  k = { note: 'Test Safe only. Never store real money behind these keys.', owners: [generatePrivateKey(), generatePrivateKey()], ml: toHex(crypto.getRandomValues(new Uint8Array(32))), slh: toHex(crypto.getRandomValues(new Uint8Array(48))), salt: String(Date.now()), tx: {} };
  fs.writeFileSync(keyFile, JSON.stringify(k, null, 2));
}
const owners = k.owners.map((x) => privateKeyToAccount(x)).sort((a, b) => (BigInt(a.address) < BigInt(b.address) ? -1 : 1));
const ml = ml_dsa65.keygen(hexToBytes(k.ml)), paper = slh.keygen(hexToBytes(k.slh)), mlPk = toHex(ml.publicKey), slhPk = toHex(paper.publicKey), mlHash = keccak256(mlPk);
const sign = { ml: (m) => toHex(ml_dsa65.sign(hexToBytes(m), ml.secretKey)), paper: (m) => toHex(slh.sign(hexToBytes(m), paper.secretKey)) };

const create = enc('createProxyWithNonce', [SINGLETON, enc('setup', [owners.map((o) => o.address), 2n, ZERO, '0x', DEFAULT_HANDLER, ZERO, 0n, ZERO]), BigInt(k.salt)]);
const safe = k.safe || getAddress('0x' + (await pub.call({ to: FACTORY, data: create })).data.slice(-40));
if (!k.safe) { k.safe = safe; fs.writeFileSync(keyFile, JSON.stringify(k, null, 2)); }

const cs = (functionName, args) => encodeFunctionData({ abi: CS.abi, functionName, args });
const id = keccak256(params(['address', 'bytes32', 'bytes32', 'address'], [safe, mlHash, slhPk, ZERO]));
const digest = (action, value) => keccak256(params(['string', 'uint256', 'address', 'address', 'bytes32', 'bytes32', 'bytes32'], ['Countersign/v1', 196n, GUARD, safe, id, keccak256(stringToHex(action)), value]));
const types = { SafeTx: [['address', 'to'], ['uint256', 'value'], ['bytes', 'data'], ['uint8', 'operation'], ['uint256', 'safeTxGas'], ['uint256', 'baseGas'], ['uint256', 'gasPrice'], ['address', 'gasToken'], ['address', 'refundReceiver'], ['uint256', 'nonce']].map(([type, name]) => ({ type, name })) };
const hashOf = (x, nonce) => hashTypedData({ domain: { chainId: 196, verifyingContract: safe }, primaryType: 'SafeTx', types, message: { to: x.to, value: x.value || 0n, data: x.data || '0x', operation: x.op || 0, safeTxGas: 0n, baseGas: 0n, gasPrice: 0n, gasToken: ZERO, refundReceiver: ZERO, nonce } });
const exec = async (x, nonce) => ({ to: safe, data: enc('execTransaction', [x.to, x.value || 0n, x.data || '0x', x.op || 0, 0n, 0n, 0n, ZERO, ZERO, concat(await Promise.all(owners.map((o) => o.sign({ hash: hashOf(x, nonce) }))))]) });
const part = (to, data) => concat(['0x00', to, NONE, word(size(data)), data]);

const enrollDigest = digest('ENROLL', NONE), pay = { to: account.address, value: PAY };
const approve = (nonce, key, sig) => ({ to: GUARD, data: cs('approve', [safe, hashOf(pay, nonce), key, sig(digest('APPROVE', hashOf(pay, nonce)))]) });
const read = (functionName, args) => pub.readContract({ address: GUARD, abi: CS.abi, functionName, args });
const safeNonce = async () => ((await pub.getCode({ address: safe })) ? pub.readContract({ address: safe, abi: parseAbi(['function nonce() view returns (uint256)']), functionName: 'nonce' }) : -1n);

const steps = [
  { name: 'Create the Safe (2 of 2)', to: FACTORY, data: create, done: async () => (await safeNonce()) >= 0n },
  { name: 'Put 0.00001 OKB in', to: safe, data: '0x', value: FUND, done: async () => (await safeNonce()) > 0n || (await pub.getBalance({ address: safe })) >= FUND },
  { name: 'Register the approval keys', to: GUARD, data: cs('enroll', [safe, mlPk, slhPk, sign.ml(enrollDigest), sign.paper(enrollDigest), { account: ZERO, keyHash: NONE, salt: 0n, signature: '0x' }]), done: async () => (await read('configs', [id]))[0] !== ZERO },
  { name: 'Turn on Countersign', ...(await exec({ to: MULTISEND, op: 1, data: enc('multiSend', [concat([part(safe, enc('setFallbackHandler', [HANDLER])), part(safe, enc('setGuard', [GUARD])), part(GUARD, cs('configure', [mlHash, slhPk, ZERO]))])]) }, 0n)), done: () => read('isProtected', [safe]) },
  { name: 'THEFT: both owner signatures, no approval', ...(await exec(pay, 1n)), refused: true, done: async () => !!k.tx['THEFT: both owner signatures, no approval'] || (await safeNonce()) > 1n },
  { name: 'Approve with ML-DSA-65', ...approve(1n, 0, sign.ml), done: async () => (await read('status', [id, hashOf(pay, 1n)])) === 1 },
  { name: 'Pay', ...(await exec(pay, 1n)), done: async () => (await safeNonce()) >= 2n },
  { name: 'Approve with the paper key (SLH-DSA)', ...approve(2n, 1, sign.paper), done: async () => (await read('status', [id, hashOf(pay, 2n)])) === 1 },
  { name: 'Pay again', ...(await exec(pay, 2n)), done: async () => (await safeNonce()) >= 3n },
];
const [gasPrice, balance] = await Promise.all([pub.getGasPrice(), pub.getBalance({ address: account.address })]);
console.log(`Test Safe ${safe}\nPaid by ${account.address}, balance ${formatEther(balance)} OKB, gas price ${gasPrice} wei\n`);

if (!live) {
  if ((await safeNonce()) >= 0n) throw new Error('This Safe already exists on X Layer. The simulation only covers a new one.');
  // The step runner cannot send OKB, so the simulated Safe simply starts with it.
  const run = steps.filter((s) => !s.value);
  const { data } = await pub.call({
    to: DRIVER, gas: 50_000_000n, data: encodeFunctionData({ abi: Driver.abi, functionName: 'run', args: [run.map(({ to, data }) => ({ to, data }))] }),
    stateOverride: [{ address: DRIVER, code: Driver.runtime }, { address: safe, balance: FUND }],
  });
  const res = decodeFunctionResult({ abi: Driver.abi, functionName: 'run', data });
  let total = 0n, bad = false;
  for (const s of steps) {
    const r = res[run.indexOf(s)], bytes = hexToBytes(s.data), zero = BigInt(bytes.filter((b) => !b).length), tokens = zero + (BigInt(bytes.length) - zero) * 4n;
    // Intrinsic cost, or the calldata floor of EIP-7623 when that is higher.
    const a = 21000n + 4n * tokens + (r ? BigInt(r.gas) : 10000n), b = 21000n + 10n * tokens, gas = a > b ? a : b;
    let why = ''; if (r && !r.ok) try { why = decodeErrorResult({ abi: CS.abi, data: r.ret }).errorName; } catch { why = 'other revert'; }
    const ok = !r || (s.refused ? why === 'PostQuantumApprovalRequired' : r.ok);
    bad ||= !ok; total += gas;
    console.log(`${ok ? 'pass' : 'FAIL'}  ${s.name.padEnd(44)} ${String(gas).padStart(9)} gas ${why}`);
  }
  console.log(`\nFees about ${formatEther(total * gasPrice)} OKB, plus ${formatEther(FUND)} OKB that comes back. Nothing was sent.`);
  if (balance < total * gasPrice * 2n + FUND) { console.log('Balance is below twice the estimate.'); bad = true; }
  process.exit(bad ? 1 : 0);
}

const until = async (f) => { for (let i = 0; i < 30; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 1000)); } throw new Error('X Layer did not show the result in time. Run again to continue.'); };
for (const s of steps) {
  if (await s.done()) { console.log(`skip  ${s.name} (already done)`); continue; }
  const req = { account, to: s.to, data: s.data, value: s.value || 0n };
  if (s.refused) {
    const why = await pub.call(req).then(() => 'accepted', (e) => { const d = e.walk?.((x) => typeof x.data === 'string' && x.data.startsWith('0x'))?.data; try { return decodeErrorResult({ abi: CS.abi, data: d }).errorName; } catch { return e.shortMessage; } });
    console.log(`      X Layer's answer before sending: ${why}`);
    if (!/PostQuantumApprovalRequired/.test(why)) throw new Error('The theft was not refused for the expected reason.');
  }
  const gas = s.refused ? 250_000n : ((await pub.estimateGas(req)) * 12n) / 10n;
  if ((await pub.getBalance({ address: account.address })) < gas * gasPrice * 2n + req.value) throw new Error(`Not enough OKB for: ${s.name}`);
  const hash = await wallet.sendTransaction({ ...req, gas });
  const r = await pub.waitForTransactionReceipt({ hash });
  k.tx[s.name] = hash; fs.writeFileSync(keyFile, JSON.stringify(k, null, 2));
  const ok = r.status === (s.refused ? 'reverted' : 'success');
  console.log(`${ok ? 'pass' : 'FAIL'}  ${s.name}: ${s.refused ? 'refused' : r.status}, ${r.gasUsed} gas, ${hash}`);
  if (!ok) throw new Error('Unexpected result. Nothing more was sent.');
  await until(s.done);
}
fs.writeFileSync(new URL('deployments/test-safe-196.json', root), JSON.stringify({ chainId: 196, safe, guard: GUARD, tx: k.tx }, null, 2) + '\n');
console.log(`\nSafe now holds ${formatEther(await pub.getBalance({ address: safe }))} OKB. Wallet: ${formatEther(await pub.getBalance({ address: account.address }))} OKB. Saved deployments/test-safe-196.json`);
