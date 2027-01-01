// A private copy of X Layer for developing the apps. Reads come from the live chain; anything "sent" is only remembered here
// and replayed before each read, against the real Safe, token and post-quantum verifiers. Nothing ever leaves this computer
// except eth_call. Also stands in for Safe's transaction service. Test keys are made at start and live in memory.
// With UPGRADED=1 the third owner is an account that took OKX's post-quantum upgrade: it approves on-chain and signs with ML-DSA.
// With SAFE=1.5.0 as well, the Safe can ask that account about its signature, and OKX's real account code answers.
import http from 'node:http';
import { concat, decodeAbiParameters, decodeFunctionData, encodeAbiParameters, encodeEventTopics, encodeFunctionData, encodeFunctionResult, getAddress, getContractAddress, hashTypedData, keccak256, pad, parseAbi, parseTransaction, recoverTransactionAddress, toFunctionSelector, toHex, zeroAddress, zeroHash } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { compile, inputFor } from './compile.mjs';
import { ownerStorage } from './okx-account.mjs';
import { abi as coreAbi, okxTypedData, readDecision, readExec } from '../core/countersign.js';
import { describe } from '../core/decode.js';
import { safeTxHash, parseTx } from '../core/safe-tx.js';
import { EOA_POLICY, OKX_CODE } from '../core/okx.js';
import { mlDsaKey } from '../core/pqc.js';

const LIVE = 'https://rpc.xlayer.tech', PORT = Number(process.env.PORT || 8545), [FACTORY, SINGLETON] = process.env.SAFE === '1.5.0' ? ['0x14F2982D601c9458F93bd70B218933A6f8165e7b', '0xEdd160fEBBD92E350D4D398fb636302fccd67C7e'] : ['0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67', '0x29fcB43b46531BcA003ddC8FCB67FFE91900C762'], DEFAULT_HANDLER = '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99', USDT0 = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736', EP = '0x0000000071727De22E5E9d8BAf0edAc6f37da032';
const DRIVER = '0xd0000000000000000000000000000000000000aa', PEEK = '0xd0000000000000000000000000000000000000ab', VALVE = '0xd0000000000000000000000000000000000000ad', GASLESS = '0xd000000000000000000000000000000000004337', RUNNER = '0xd0000000000000000000000000000000000000ae';
const live = async (method, params) => {
  for (let i = 0; ; i++) {
    try { const d = await fetch(LIVE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) }).then((r) => r.json()); if ('result' in d) return d.result; if (i > 3 || !/rate|limit|busy/i.test(d.error.message)) throw Object.assign(new Error(d.error.message), { final: true }); } catch (e) { if (e.final || i > 3) throw e; }
    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
  }
};
// The only change to the contract: it asks CLOCK for the time, so that each replayed step keeps the moment it was sent at.
const CLOCK = '0xd0000000000000000000000000000000000000ac', input = inputFor('contracts/v2/Countersign.sol', 'contracts/v2/CountersignGasless.sol', 'contracts/sim/Driver.sol', 'contracts/sim/Clock.sol');
const main = input.sources['contracts/v2/Countersign.sol'], mark = '// --------------------------------------------------------------- internals';
if (!main.content.includes(mark)) throw new Error('internals marker is gone');
main.content = main.content.replaceAll('block.timestamp', '_now()').replace(mark, `function _now() internal view returns (uint256 t) { address k = address(uint160(${CLOCK.replace('0x', '0x00')})); assembly { mstore(0, 0) pop(staticcall(gas(), k, 0, 0, 0, 32)) t := mload(0) } }`);
const c = compile(input);
let skipped = 0; // seconds jumped ahead with dev_advance
const clock = () => Math.floor(Date.now() / 1000) + skipped, tick = (t) => ({ to: CLOCK, data: pad(toHex(t)) });
const patch = (d, value) => { let h = d.object; for (const r of Object.values(d.immutableReferences).flat()) h = h.slice(0, r.start * 2) + pad(value).slice(2) + h.slice((r.start + r.length) * 2); return '0x' + h; };
const from = '0x00000000000000000000000000000000000f1234', CORE = getContractAddress({ from, nonce: 0n }), HANDLER = getContractAddress({ from: CORE, nonce: 1n });
const coreCode = await live('eth_call', [{ from, data: '0x' + c.Countersign.evm.bytecode.object }, 'latest']);
const owners = [1, 2, 3].map(() => generatePrivateKey()).map((k) => ({ key: k, address: privateKeyToAccount(k).address }));
// Every replayed step is sent by DRIVER, so that is the account which can approve on-chain.
const okxKey = process.env.UPGRADED ? mlDsaKey(crypto.getRandomValues(new Uint8Array(32))) : null, until = '0x000000000000';
if (okxKey) owners[2] = { address: getAddress(DRIVER), upgraded: true };
const okxSign = (digest) => concat([keccak256(okxKey.publicKey), until, okxKey.publicKey, okxKey.sign(hashTypedData(okxTypedData(DRIVER, digest, 0, OKX_CODE)))]);
// calldata for run() goes to the replay loop, everything else to OKX's own account code, both as DRIVER itself.
const both = `0x365f5f375f5f365f63${c.Driver.evm.methodIdentifiers['run((address,bytes)[])']}5f3560e01c14602e5773${OKX_CODE.slice(2)}6044565b73${RUNNER.slice(2)}5b5af43d5f5f3e6051573d5ffd5b3d5ff3`;
const safeAbi = parseAbi(['function setup(address[],uint256,address,bytes,address,address,uint256,address)', 'function createProxyWithNonce(address,bytes,uint256) returns (address)', 'function getStorageAt(uint256,uint256) view returns (bytes)', 'function nonce() view returns (uint256)', 'function getOwners() view returns (address[])']);
const enc = (functionName, args = []) => encodeFunctionData({ abi: safeAbi, functionName, args });
const create = enc('createProxyWithNonce', [SINGLETON, enc('setup', [owners.map((o) => o.address), 2n, zeroAddress, '0x', DEFAULT_HANDLER, zeroAddress, 0n, zeroAddress]), BigInt(Date.now())]);
const SAFE = getAddress('0x' + (await live('eth_call', [{ to: FACTORY, data: create }, 'latest'])).slice(-40));
const overrides = {
  [CLOCK]: { code: '0x' + c.Clock.evm.deployedBytecode.object }, [DRIVER]: { code: '0x' + c.Driver.evm.deployedBytecode.object }, [CORE]: { code: coreCode, nonce: '0x2' }, [HANDLER]: { code: patch(c.CountersignHandler.evm.deployedBytecode, CORE) }, [GASLESS]: { code: patch(c.CountersignGasless.evm.deployedBytecode, CORE) },
  ...(okxKey && { [RUNNER]: { code: '0x' + c.Driver.evm.deployedBytecode.object }, [DRIVER]: { code: both, stateDiff: ownerStorage(okxKey.publicKey, '0xb3d185adc428f5d00a7f9dc093c57e824567d750') }, [EOA_POLICY]: { code: `0x60043573${DRIVER.slice(2)}145f5260205ff3` } }), // only DRIVER turned its ordinary key off
  // calldata = address: returns its code
  // calldata = to(32) value(32) data: passes the call on with money, because DRIVER itself sends none
  [VALVE]: { code: '0x604036038060405f375f5f915f6020355f355af13d5f5f3e5f3d91601f57fd5bf3', balance: toHex(10n ** 20n) },
  [PEEK]: { code: '0x5f3560601c80' + '3b80' + '5f5f84' + '3c5ff3' }, [SAFE]: { balance: toHex(5n * 10n ** 18n) }, [USDT0]: { stateDiff: { [keccak256(encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [SAFE, 51n]))]: pad(toHex(48_250_000000n)) } },
};
const step = ({ to, data = '0x', value = 0n }) => (BigInt(value) ? { to: VALVE, data: concat([pad(to), pad(toHex(BigInt(value))), data]) } : { to: getAddress(to), data });
const steps = [{ to: FACTORY, data: create }], txs = new Map(), proposals = new Map();
async function replay(extra) {
  const now = clock(), before = steps.length, all = [...steps, tick(now), ...extra], out = await live('eth_call', [{ from: '0x1111111111111111111111111111111111111111', to: DRIVER, gas: '0x8f0d180', data: encodeFunctionData({ abi: c.Driver.abi, functionName: 'run', args: [all.map(({ to, data }) => ({ to, data }))] }) }, 'latest', overrides, { time: toHex(now) }]);
  const [r] = decodeAbiParameters([{ type: 'tuple[]', components: [{ name: 'ok', type: 'bool' }, { name: 'gas', type: 'uint256' }, { name: 'ret', type: 'bytes' }] }], out);
  return r.slice(before + 1); // others may have added steps meanwhile
}
// Several people watch the same screens, so the same question is answered from memory for a moment, as long as nothing was sent in between.
const said = new Map(), read = (to, data, value) => { const k = [to, data, value, steps.length, skipped].join().toLowerCase(), was = said.get(k); if (was && Date.now() - was.at < 2500) return was.job; if (said.size > 500) said.clear(); const job = readNow(to, data, value); said.set(k, { at: Date.now(), job }); job.catch(() => said.delete(k)); return job; };
const readNow = async (to, data, value) => { const [r] = await replay([step({ to, data, value })]); if (!r.ok) throw Object.assign(new Error('execution reverted'), { code: 3, data: r.ret }); return r.ret; };
const epAbi = parseAbi(['struct Op {address sender;uint256 nonce;bytes initCode;bytes callData;bytes32 accountGasLimits;uint256 preVerificationGas;bytes32 gasFees;bytes paymasterAndData;bytes signature;}', 'function handleOps(Op[] ops,address beneficiary)', 'event UserOperationEvent(bytes32 indexed userOpHash,address indexed sender,address indexed paymaster,uint256 nonce,bool success,uint256 actualGasCost,uint256 actualGasUsed)']);
let height = Number(await live('eth_blockNumber', []));
const height_ = async () => (height = Math.max(height, Number(await live('eth_blockNumber', []))));
/** eth_call shows no events, so those the app reads are made here from the call and from what the contract said before and after it. */
const ran = new Map(), RAN = parseAbi(['event ExecutionSuccess(bytes32 indexed txHash,uint256 payment)']), MOVED = parseAbi(['event Transfer(address indexed from,address indexed to,uint256 value)']);
async function eventsOf(one, go) {
  const event = (address, abi, eventName, args, data = '0x') => ({ address, topics: encodeEventTopics({ abi, eventName, args }), data }), num = (n) => pad(toHex(n));
  const done = (safe, h) => event(safe, RAN, 'ExecutionSuccess', { txHash: h }, num(0n)), ask = async (fn, args) => BigInt(await readNow(CORE, encodeFunctionData({ abi: coreAbi, functionName: fn, args })));
  const moved = (safe, tx) => describe(tx, { safe }).actions.filter((a) => a.kind === 'send' && a.token.address).map((a) => event(a.token.address, MOVED, 'Transfer', { from: safe, to: a.to }, num(a.amount)));
  let d = null; try { if (one.to === CORE) d = decodeFunctionData({ abi: coreAbi, data: one.data }); } catch { /* not a call the app makes */ }
  if (d?.functionName === 'execute') { await go(); const [safe, h, proof] = d.args; return { hash: h, logs: [event(CORE, coreAbi, 'Countersigned', { safe, safeTxHash: h }, num(BigInt(proof.slice(0, 4)))), ...moved(safe, readExec(d.args[3], 0n).tx), done(safe, h)] }; }
  if (!one.data.startsWith('0x6a761202')) { await go(); return { logs: [] }; }
  const x = readExec(one.data, BigInt(await readNow(one.to, enc('nonce')))), h = safeTxHash(one.to, x.tx), was = await ask('level', [one.to]), ok = readDecision(await ask('decision', [one.to, h]), clock()).approved;
  await go(); const now = await ask('level', [one.to]);
  return { hash: h, logs: [...(ok && was ? [event(CORE, coreAbi, 'Countersigned', { safe: one.to, safeTxHash: h }, num(2n ** 256n - 1n))] : was && now ? [event(CORE, coreAbi, 'RuleUsed', { safe: one.to, ruleId: zeroHash }, num(0n))] : was ? [event(CORE, coreAbi, 'EscapeUsed', { safe: one.to, newPolicy: zeroAddress })] : now ? [event(CORE, coreAbi, 'Protected', { safe: one.to, policy: zeroAddress })] : []), ...moved(one.to, x.tx), done(one.to, h)] };
}
async function send({ from: sender, to, data = '0x', value }) {
  let one = step({ to, data, value }), op = null;
  if (one.to === EP) { op = decodeFunctionData({ abi: epAbi, data }).args[0][0]; one = { to: getAddress(op.sender), data: op.callData }; }
  const [r] = await replay([one]), hash = keccak256(concat([toHex(crypto.getRandomValues(new Uint8Array(32))), data.slice(0, 74)]));
  const at = clock(), told = r.ok && !op ? await eventsOf(one, async () => steps.push(tick(at), one)) : { logs: [] };
  if (r.ok && op) steps.push(tick(at), one);
  const logs = op ? [{ address: EP, topics: encodeEventTopics({ abi: epAbi, eventName: 'UserOperationEvent', args: { userOpHash: zeroHash, sender: op.sender, paymaster: zeroAddress } }), data: encodeAbiParameters(['uint256', 'bool', 'uint256', 'uint256'].map((type) => ({ type })), [op.nonce, r.ok, 0n, r.gas]) }] : told.logs;
  await height_(); if (told.hash) ran.set(told.hash, hash);
  txs.set(hash, { transactionHash: hash, blockTimestamp: toHex(at), input: data, status: r.ok || op ? '0x1' : '0x0', gasUsed: toHex(r.gas), blockNumber: toHex(++height), effectiveGasPrice: '0x1312d01', from: sender, to, data, logs, ret: r.ret });
  console.log(r.ok ? 'done   ' : 'FAILED ', op ? 'free' : 'paid', one.data.slice(0, 10), 'to', one.to, String(r.gas), r.ok ? '' : r.ret.slice(0, 10));
  return hash;
}
const funded = new Map(), [ENROLLED] = encodeEventTopics({ abi: parseAbi(['event Enrolled(address indexed safe,address indexed policy)']) }), ENROLL = toFunctionSelector('enroll(bytes,bytes)');
const methods = {
  dev_info: async () => ({ core: CORE, handler: HANDLER, gasless: GASLESS, safe: SAFE, owners }),
  dev_sent: async () => [...txs.keys()],
  dev_okxSign: async ([digest]) => (walletIs === 'other' ? concat([digest, digest, '0x1b']) : okxSign(digest)),
  dev_wallet: async ([state]) => { walletIs = state; return true; }, // 'okx', or 'other': it answers with something that is not an OKX signature
  dev_sign: async ([hash, n]) => { proposals.get(hash).confirmations.push({ signature: await privateKeyToAccount(owners[n - 1].key).sign({ hash }) }); return true; }, // an owner on another device
  dev_service: async ([state]) => { serviceIs = state; return true; }, // 'up', 'down' (answers 503), 'deaf' (takes nothing new) or 'silent' (never answers)
  dev_advance: async ([seconds]) => { skipped += Number(seconds); return clock(); },
  // With `true` it lists what was sent here at that height, so a page can find a transaction that failed and left no event.
  eth_chainId: async () => '0xc4', eth_blockNumber: async () => toHex(await height_()), eth_getBlockByNumber: async (p) => { const mine = [...txs.values()].find((x) => x.blockNumber === p[0]); return { ...(await live('eth_getBlockByNumber', [p[0], false])), timestamp: mine ? mine.blockTimestamp : toHex(clock()), ...(p[1] && { transactions: [...txs.values()].filter((x) => x.blockNumber === p[0]).map((x) => ({ hash: x.transactionHash, from: x.from, to: x.to, input: x.data })) }) }; }, eth_call: async ([t, , o]) => (o ? live('eth_call', [t, 'latest', { ...overrides, ...o }]) : read(t.to, t.data || '0x', t.value)),
  eth_getCode: async ([a]) => read(PEEK, a.toLowerCase()),
  eth_getStorageAt: async ([a, slot]) => (getAddress(a) === SAFE ? decodeAbiParameters([{ type: 'bytes' }], await read(a, enc('getStorageAt', [BigInt(slot), 1n])))[0] : live('eth_getStorageAt', [a, slot, 'latest'])),
  dev_fund: async ([a, n = toHex(2n * 10n ** 14n)]) => { funded.set(a.toLowerCase(), n); return true; }, eth_getTransactionCount: async ([a, at]) => toHex([...txs.values()].filter((x) => x.from?.toLowerCase() === a.toLowerCase() && (!/^0x/.test(at) || Number(x.blockNumber) <= Number(at))).length),
  eth_getBalance: async ([a]) => funded.has(a.toLowerCase()) ? funded.get(a.toLowerCase()) : toHex(BigInt(await read('0xcA11bde05977b3631167028862bE2a173976CA11', encodeFunctionData({ abi: parseAbi(['function getEthBalance(address)']), args: [a] })))),
  eth_estimateGas: async ([t]) => { const [r] = await replay([step(t)]); if (!r.ok) throw Object.assign(new Error('execution reverted'), { code: 3, data: r.ret }); return toHex((r.gas * 5n) / 4n + 100000n); },
  eth_sendTransaction: async ([t]) => send(t), eth_sendRawTransaction: async ([raw]) => { const t = parseTransaction(raw); return send({ ...t, from: await recoverTransactionAddress({ serializedTransaction: raw }) }); },
  eth_getTransactionReceipt: async ([h]) => txs.get(h) || null, eth_getTransactionByHash: async ([h]) => txs.get(h) || null,
  // Enough for the pages that look for the transaction of one Safe: any successful one that mentions it, and what a Safe itself ran.
  eth_getLogs: async ([q]) => (q.address && q.address.toLowerCase() !== CORE.toLowerCase() ? [...txs.values()].filter((x) => BigInt(x.blockNumber) >= BigInt(q.fromBlock)).flatMap((x) => x.logs.filter((l) => l.address.toLowerCase() === q.address.toLowerCase() && [q.topics[0]].flat().includes(l.topics[0])).map((l) => ({ ...l, transactionHash: x.transactionHash, blockNumber: x.blockNumber }))) : q.topics?.[0] === ENROLLED ? [...txs.values()].filter((x) => x.status === '0x1' && x.data.startsWith(ENROLL) && x.data.toLowerCase().includes(q.topics[1].slice(26).toLowerCase())).map((x) => ({ transactionHash: x.transactionHash, blockNumber: x.blockNumber, topics: [ENROLLED, q.topics[1], x.ret] })) : q.address?.toLowerCase() === CORE.toLowerCase() && q.topics?.[1] ? [...txs.values()].filter((x) => x.status === '0x1' && x.data.toLowerCase().includes(q.topics[1].slice(26).toLowerCase())).map((x) => ({ transactionHash: x.transactionHash, blockNumber: x.blockNumber })) : []),
};
// ---- Safe's transaction service, only the parts the app uses
let serviceIs = 'up', walletIs = 'okx';
const made = new Map(), asks = new Map(), known = (a) => (asks.get(a) || 0) > 3; // Safes the app created here, with their owners
/** A record as the service gives it once it has seen the payment run. */
const kept = (p) => { const t = txs.get(ran.get(p.safeTxHash)); return t ? { ...p, isExecuted: true, isSuccessful: true, transactionHash: t.transactionHash, blockNumber: Number(t.blockNumber), executionDate: new Date(Number(t.blockTimestamp) * 1000).toISOString() } : p; };
async function service(req, path, body) {
  let m;
  if (req.method === 'POST' && (m = path.match(/^\/v1\/safes\/(0x\w+)\/multisig-transactions\/$/))) {
    const tx = parseTx(body), hash = safeTxHash(m[1], tx);
    // Safe's real service does not know a new Safe for a while. Here: until the app has asked for its payments three times.
    if (getAddress(m[1]) !== SAFE && !known(getAddress(m[1]))) return [422, {}];
    if (hash !== body.contractTransactionHash || (okxKey && body.signature?.length === 132 && body.signature.endsWith('01'))) return [422, {}]; // the harder case: an on-chain approval is not taken as a first signature
    proposals.set(hash, { ...body, safe: getAddress(m[1]), safeTxHash: hash, nonce: Number(body.nonce), isExecuted: false, confirmations: body.signature ? [{ owner: body.sender, signature: body.signature }] : [] });
    return [201, {}];
  }
  if (req.method === 'POST' && (m = path.match(/^\/v1\/multisig-transactions\/(0x\w+)\/confirmations\/$/))) { if (body.signature.length > 10002) return [400, {}]; proposals.get(m[1])?.confirmations.push({ signature: body.signature }); return [201, {}]; } // the real one is said to take at most 5,000 bytes here, but not for a new payment
  if ((m = path.match(/^\/v2\/multisig-transactions\/(0x\w+)\/$/))) return proposals.has(m[1]) ? [200, kept(proposals.get(m[1]))] : [404, {}];
  if ((m = path.match(/^\/v1\/owners\/(0x\w+)\/safes\/$/))) return [200, { safes: [...(owners.some((o) => o.address.toLowerCase() === m[1].toLowerCase()) ? [SAFE] : []), ...[...made].filter(([, who]) => who.includes(m[1].toLowerCase())).map(([a]) => a)] }];
  if ((m = path.match(/^\/v2\/safes\/(0x\w+)\/multisig-transactions\/\?(.*)$/))) {
    { const a = getAddress(m[1]); if (a !== SAFE) { asks.set(a, (asks.get(a) || 0) + 1); if (!made.has(a)) try { made.set(a, decodeAbiParameters([{ type: 'address[]' }], await read(a, enc('getOwners')))[0].map((x) => x.toLowerCase())); } catch { /* not made yet */ } } }
    const q = new URLSearchParams(m[2]), now = BigInt(await read(m[1], enc('nonce')).catch(() => 0n)), done = q.get('executed') === 'true';
    const results = [...proposals.values()].filter((p) => p.safe === getAddress(m[1]) && (done ? ran.has(p.safeTxHash) : BigInt(p.nonce) >= now) && (!q.has('nonce') || String(p.nonce) === q.get('nonce')) && (!q.has('nonce__gte') || p.nonce >= Number(q.get('nonce__gte')))).map(kept).sort((a, b) => (q.get('ordering') === '-nonce' ? b.nonce - a.nonce : a.nonce - b.nonce));
    return [200, { count: results.length, next: null, results }];
  }
  return [404, {}];
}
http.createServer(async (req, res) => {
  res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', '*'); res.setHeader('content-type', 'application/json');
  if (req.method === 'OPTIONS') return res.end();
  let raw = ''; for await (const x of req) raw += x;
  const big = (_, v) => (typeof v === 'bigint' ? toHex(v) : v), body = raw ? JSON.parse(raw) : null;
  if (req.url.startsWith('/service') && serviceIs !== 'up' && (serviceIs !== 'deaf' || req.method === 'POST')) { if (serviceIs === 'silent') return; res.statusCode = 503; return res.end('{}'); }
  if (req.url.startsWith('/service')) { const [code, out] = await service(req, req.url.slice(8), body).catch((e) => [500, { error: e.message }]); res.statusCode = code; return res.end(JSON.stringify(out, big)); }
  try { res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: await (methods[body.method] ? methods[body.method](body.params || []) : live(body.method, body.params)) }, big)); } catch (e) { res.end(JSON.stringify({ jsonrpc: '2.0', id: body?.id, error: { code: e.code || -32000, message: e.message, data: e.data } })); }
}).listen(PORT, '127.0.0.1', () => console.log(`private X Layer copy on http://127.0.0.1:${PORT}\nSafe ${SAFE}\nCountersign ${CORE}`));
