// Proves that two deployment transactions on X Layer created exactly the contracts in this repo.
//   node scripts/check-deployment.mjs [handlerTx guardTx]     with arguments, also writes deployments/. Sends nothing.
import fs from 'node:fs';
import solc from 'solc';
import { createPublicClient, encodeDeployData, formatEther, http } from 'viem';

const root = new URL('../', import.meta.url), file = new URL('deployments/196.json', root);
const input = {
  language: 'Solidity',
  sources: { 'contracts/Countersign.sol': { content: fs.readFileSync(new URL('contracts/Countersign.sol', root), 'utf8') } },
  settings: { evmVersion: 'cancun', viaIR: true, optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
};
const { Countersign, CountersignHandler } = JSON.parse(solc.compile(JSON.stringify(input))).contracts['contracts/Countersign.sol'];
const pub = createPublicClient({ transport: http('https://rpc.xlayer.tech', { retryCount: 5, retryDelay: 500 }) });
const args = process.argv.slice(2), saved = args.length ? null : JSON.parse(fs.readFileSync(file, 'utf8'));
const [ht, gt] = args.length ? args : [saved.handler.tx, saved.countersign.tx];
const must = (name, ok) => { console.log(`${ok ? 'pass' : 'FAIL'}  ${name}`); if (!ok) process.exit(1); };

must('chain is X Layer mainnet', (await pub.getChainId()) === 196);
const get = async (hash) => ({ r: await pub.getTransactionReceipt({ hash }), t: await pub.getTransaction({ hash }) });
const h = await get(ht), g = await get(gt);
must('both transactions succeeded', h.r.status === 'success' && g.r.status === 'success');
must('handler was created from this source', h.t.input === '0x' + CountersignHandler.evm.bytecode.object);
must('guard was created from this source, pointing at that handler', g.t.input.toLowerCase() === encodeDeployData({ abi: Countersign.abi, bytecode: '0x' + Countersign.evm.bytecode.object, args: [h.r.contractAddress] }).toLowerCase());
const [hc, gc, on] = [await pub.getCode({ address: h.r.contractAddress }), await pub.getCode({ address: g.r.contractAddress }), await pub.readContract({ address: g.r.contractAddress, abi: Countersign.abi, functionName: 'HANDLER' })];
must('both addresses hold code', hc?.length > 2 && gc?.length > 2);
must('guard reports the handler', on.toLowerCase() === h.r.contractAddress.toLowerCase());
console.log(`Fee paid: ${formatEther(h.r.gasUsed * h.r.effectiveGasPrice + g.r.gasUsed * g.r.effectiveGasPrice)} OKB. Wallet now: ${formatEther(await pub.getBalance({ address: g.r.from }))} OKB.`);
if (args.length) {
  const rec = (x) => ({ address: x.r.contractAddress, tx: x.t.hash, block: Number(x.r.blockNumber) });
  fs.mkdirSync(new URL('deployments/', root), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ chainId: 196, compiler: solc.version(), handler: rec(h), countersign: rec(g) }, null, 2) + '\n');
  fs.writeFileSync(new URL('deployments/verify-input.json', root), JSON.stringify(input));
  console.log('Saved to deployments/.');
}
