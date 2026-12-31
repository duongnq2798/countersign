// One compiler configuration for every script and test.
import fs from 'node:fs';
import solc from 'solc';
export const root = new URL('../', import.meta.url);
export const inputFor = (...paths) => ({
  language: 'Solidity',
  sources: Object.fromEntries(paths.map((p) => [p, { content: fs.readFileSync(new URL(p, root), 'utf8') }])),
  settings: { evmVersion: 'cancun', viaIR: true, optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object', 'evm.deployedBytecode.immutableReferences', 'evm.methodIdentifiers'] } } },
});
export function compile(input) {
  const out = JSON.parse(solc.compile(JSON.stringify(input)));
  for (const e of out.errors || []) if (e.severity === 'error' || process.argv.includes('--warnings')) console.error(e.formattedMessage);
  if ((out.errors || []).some((e) => e.severity === 'error')) process.exit(1);
  return Object.assign({}, ...Object.values(out.contracts));
}
