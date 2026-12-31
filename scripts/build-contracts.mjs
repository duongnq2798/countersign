// Compiles the contracts into web/src/contracts.json for the app. Same compiler settings as scripts/deploy.mjs.
import fs from 'node:fs';
import solc from 'solc';
const root = new URL('../', import.meta.url);
const read = (p) => ({ content: fs.readFileSync(new URL(p, root), 'utf8') });
const out = JSON.parse(solc.compile(JSON.stringify({
  language: 'Solidity',
  sources: { 'contracts/Countersign.sol': read('contracts/Countersign.sol'), 'contracts/sim/Driver.sol': read('contracts/sim/Driver.sol') },
  settings: { evmVersion: 'cancun', viaIR: true, optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } } },
})));
const errors = (out.errors || []).filter((e) => e.severity === 'error');
if (errors.length) { console.error(errors.map((e) => e.formattedMessage).join('\n')); process.exit(1); }
const c = out.contracts['contracts/Countersign.sol'], d = out.contracts['contracts/sim/Driver.sol'].Driver;
const pick = (x) => ({ abi: x.abi, bytecode: '0x' + x.evm.bytecode.object, runtime: '0x' + x.evm.deployedBytecode.object });
fs.writeFileSync(new URL('web/src/contracts.json', root), JSON.stringify({ Countersign: pick(c.Countersign), Handler: pick(c.CountersignHandler), Driver: pick(d) }));
console.log('web/src/contracts.json written');
