// Deploys Countersign version 2 (which creates its handler) and the free route to X Layer mainnet.
//   node scripts/deploy-v2.mjs                              dry run: compiles, simulates, shows the cost. Sends nothing.
//   node --env-file=.env.deploy scripts/deploy-v2.mjs --send       deploys. DEPLOYER_KEY must be set in .env.deploy (never commit it).
//   node scripts/deploy-v2.mjs --check                      proves that what is live was created from this source.
import fs from 'node:fs';
import solc from 'solc';
import { createPublicClient, createWalletClient, defineChain, encodeDeployData, formatEther, getAddress, getContractAddress, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { compile, inputFor, root } from './compile.mjs';

process.on('uncaughtException', (e) => { console.error('Error: ' + (e.shortMessage || e.message)); process.exit(1); });
const send = process.argv.includes('--send'), check = process.argv.includes('--check'), file = new URL('deployments/v2-196.json', root);
const input = inputFor('contracts/v2/Countersign.sol', 'contracts/v2/CountersignGasless.sol'), { Countersign, CountersignGasless } = compile(input);
const chain = defineChain({ id: 196, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc.xlayer.tech'] } } });
const pub = createPublicClient({ chain, transport: http(process.env.XLAYER_RPC, { retryCount: 5, retryDelay: 500 }) });
if ((await pub.getChainId()) !== 196) throw new Error('This RPC is not X Layer mainnet.');
const coreData = '0x' + Countersign.evm.bytecode.object, freeData = (core) => encodeDeployData({ abi: CountersignGasless.abi, bytecode: '0x' + CountersignGasless.evm.bytecode.object, args: [core] });
const must = (name, ok) => { console.log(`${ok ? 'pass' : 'FAIL'}  ${name}`); if (!ok) process.exit(1); };

async function prove(d) {
  const [ct, ft, cr, fr] = await Promise.all([pub.getTransaction({ hash: d.countersign.tx }), pub.getTransaction({ hash: d.gasless.tx }), pub.getTransactionReceipt({ hash: d.countersign.tx }), pub.getTransactionReceipt({ hash: d.gasless.tx })]);
  must('both transactions succeeded', cr.status === 'success' && fr.status === 'success');
  must('Countersign was created from this source', ct.input === coreData && getAddress(cr.contractAddress) === d.countersign.address);
  must('the free route was created from this source, for that Countersign', ft.input.toLowerCase() === freeData(d.countersign.address).toLowerCase() && getAddress(fr.contractAddress) === d.gasless.address);
  const handler = await pub.readContract({ address: d.countersign.address, abi: Countersign.abi, functionName: 'HANDLER' });
  must('the handler is the one Countersign created', getAddress(handler) === d.handler.address && d.handler.address === getContractAddress({ from: d.countersign.address, nonce: 1n }) && (await pub.getCode({ address: handler }))?.length > 2);
  console.log(`Fee paid: ${formatEther(cr.gasUsed * cr.effectiveGasPrice + fr.gasUsed * fr.effectiveGasPrice)} OKB.`);
}
if (check) { await prove(JSON.parse(fs.readFileSync(file, 'utf8'))); process.exit(0); }
if (fs.existsSync(file)) throw new Error('deployments/v2-196.json already exists: version 2 is live. Use --check.');

if (send && !/^0x[0-9a-fA-F]{64}$/.test(process.env.DEPLOYER_KEY || '')) throw new Error('DEPLOYER_KEY is missing or malformed in .env.deploy.');
const account = send ? privateKeyToAccount(process.env.DEPLOYER_KEY) : null, from = account?.address || '0xcA7425F218566a7823a7967EE23eE6E0F7c14F2D';
// Countersign does not exist yet, so the free route is estimated against version 1 in its place.
const [gasPrice, balance, a, b] = await Promise.all([pub.getGasPrice(), pub.getBalance({ address: from }), pub.estimateGas({ account: from, data: coreData }), pub.estimateGas({ account: from, data: freeData('0x6107ADE0C3179612F175A7c323131B4d1afE3a05') })]);
const cost = (a + b) * gasPrice;
console.log(`Gas: ${a} + ${b}. Estimated cost: ${formatEther(cost)} OKB. Balance of ${from}: ${formatEther(balance)} OKB.`);
if (!send) { console.log('Dry run only. Nothing was sent.'); process.exit(0); }
if (balance < (cost * 3n) / 2n) throw new Error('Balance too low. Keep at least one and a half times the estimated cost.');

const wallet = createWalletClient({ account, chain, transport: http(process.env.XLAYER_RPC) });
// One node may not have the block yet that another one already announced.
const receipt = async (hash) => { for (let i = 0; ; i++) try { return await pub.waitForTransactionReceipt({ hash }); } catch (e) { if (i > 20) throw e; await new Promise((r) => setTimeout(r, 1500)); } };
async function deploy(name, data) {
  const hash = await wallet.sendTransaction({ data });
  console.log(`${name}: ${hash}`);
  const r = await receipt(hash);
  if (r.status !== 'success' || !r.contractAddress) throw new Error(`${name} failed`);
  return { address: getAddress(r.contractAddress), tx: hash, block: Number(r.blockNumber) };
}
const core = await deploy('Countersign', coreData), free = await deploy('CountersignGasless', freeData(core.address)), handler = { address: getContractAddress({ from: core.address, nonce: 1n }) };
const d = { chainId: 196, version: 2, compiler: solc.version(), countersign: core, handler, gasless: free };
fs.writeFileSync(file, JSON.stringify(d, null, 2) + '\n');
fs.writeFileSync(new URL('deployments/v2-verify-input.json', root), JSON.stringify(input));
await prove(d);
const app = new URL('src/console/addresses.json', root), old = JSON.parse(fs.readFileSync(app, 'utf8'));
fs.writeFileSync(app, JSON.stringify({ ...old, core: core.address, handler: handler.address }) + '\n');
console.log('Saved to deployments/ and to the app.');
