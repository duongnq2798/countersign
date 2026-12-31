// Compiles the contracts that the website's demo runs into web/src/contracts.json.
import fs from 'node:fs';
import { getContractAddress, pad } from 'viem';
import { compile, inputFor, root } from './compile.mjs';
const c = compile(inputFor('contracts/v2/Countersign.sol', 'contracts/sim/Driver.sol'));
// The demo's Countersign lives at the address this account would create first, so its handler's address is known too.
const from = '0x00000000000000000000000000000000000f1234', core = getContractAddress({ from, nonce: 0n }), handler = getContractAddress({ from: core, nonce: 1n });
const { object, immutableReferences } = c.CountersignHandler.evm.deployedBytecode;
let runtime = object;
for (const r of Object.values(immutableReferences).flat()) runtime = runtime.slice(0, r.start * 2) + pad(core).slice(2) + runtime.slice((r.start + r.length) * 2);
fs.writeFileSync(new URL('web/src/contracts.json', root), JSON.stringify({ from, core, handler, coreCreation: '0x' + c.Countersign.evm.bytecode.object, handlerRuntime: '0x' + runtime, driver: { abi: c.Driver.abi, runtime: '0x' + c.Driver.evm.deployedBytecode.object } }));
console.log('web/src/contracts.json written');
