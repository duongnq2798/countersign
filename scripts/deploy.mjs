// Deploys CountersignHandler and Countersign to X Layer mainnet.
//   node scripts/deploy.mjs                                  dry run: compiles, simulates, shows the cost. Sends nothing.
//   node --env-file=.env.deploy scripts/deploy.mjs --send           deploys. DEPLOYER_KEY must be set in .env.deploy (never commit it).
import fs from 'node:fs';
import solc from 'solc';
import { createPublicClient, createWalletClient, defineChain, encodeDeployData, formatEther, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

process.on('uncaughtException', (e) => { console.error('Error: ' + (e.shortMessage || e.message)); process.exit(1); });
const send = process.argv.includes('--send');
const root = new URL('../', import.meta.url);
const input = {
  language: 'Solidity',
  sources: { 'contracts/Countersign.sol': { content: fs.readFileSync(new URL('contracts/Countersign.sol', root), 'utf8') } },
  settings: { evmVersion: 'cancun', viaIR: true, optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
};
const out = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (out.errors || []).filter((e) => e.severity === 'error');
if (errors.length) { console.error(errors.map((e) => e.formattedMessage).join('\n')); process.exit(1); }
const { Countersign, CountersignHandler } = out.contracts['contracts/Countersign.sol'];

const chain = defineChain({ id: 196, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc.xlayer.tech'] } } });
const pub = createPublicClient({ chain, transport: http(process.env.XLAYER_RPC, { retryCount: 4 }) });
if ((await pub.getChainId()) !== 196) throw new Error('This RPC is not X Layer mainnet.');

if (send && !/^0x[0-9a-fA-F]{64}$/.test(process.env.DEPLOYER_KEY || '')) throw new Error('DEPLOYER_KEY is missing or malformed in .env.deploy.');
const account = send ? privateKeyToAccount(process.env.DEPLOYER_KEY) : null;
const from = account?.address || '0x1111111111111111111111111111111111111111';

const handlerData = '0x' + CountersignHandler.evm.bytecode.object;
const guardData = (handler) => encodeDeployData({ abi: Countersign.abi, bytecode: '0x' + Countersign.evm.bytecode.object, args: [handler] });
// Our handler does not exist yet, so the estimate uses another live contract (OKX's factory) in its place.
const STAND_IN = '0x44bCF038Bd03138dF5BF3C04A668eb750493753e';
const [gasPrice, balance, handlerGas, guardGas] = await Promise.all([
  pub.getGasPrice(), pub.getBalance({ address: from }),
  pub.estimateGas({ account: from, data: handlerData }),
  pub.estimateGas({ account: from, data: guardData(STAND_IN) }),
]);
const cost = (handlerGas + guardGas) * gasPrice;
console.log(`Gas: ${handlerGas + guardGas}. Estimated cost: ${formatEther(cost)} OKB.`);
if (!send) { console.log('Dry run only. Nothing was sent.'); process.exit(0); }
console.log(`Deployer ${from}, balance ${formatEther(balance)} OKB.`);
if (balance < cost * 2n) throw new Error('Balance too low. Keep at least twice the estimated cost.');

const wallet = createWalletClient({ account, chain, transport: http(process.env.XLAYER_RPC) });
async function deploy(name, data) {
  const hash = await wallet.sendTransaction({ data });
  console.log(`${name}: ${hash}`);
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== 'success' || !r.contractAddress) throw new Error(`${name} failed`);
  console.log(`${name} at ${r.contractAddress}`);
  return { address: r.contractAddress, tx: hash, block: Number(r.blockNumber) };
}
const h = await deploy('CountersignHandler', handlerData);
const g = await deploy('Countersign', guardData(h.address));
const onchain = await pub.readContract({ address: g.address, abi: Countersign.abi, functionName: 'HANDLER', blockNumber: BigInt(g.block) });
if (onchain.toLowerCase() !== h.address.toLowerCase()) throw new Error('HANDLER mismatch. Do not use this deployment.');

fs.mkdirSync(new URL('deployments/', root), { recursive: true });
fs.writeFileSync(new URL('deployments/196.json', root), JSON.stringify({ chainId: 196, compiler: solc.version(), handler: h, countersign: g }, null, 2) + '\n');
fs.writeFileSync(new URL('deployments/verify-input.json', root), JSON.stringify(input));
console.log('Saved to deployments/196.json. Use deployments/verify-input.json to verify the source on the explorer.');
