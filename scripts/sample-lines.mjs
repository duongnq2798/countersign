// Reads the post-quantum public key of our test Safe from X Layer mainnet and keeps the numbers its protective lines are drawn from.
//   node scripts/sample-lines.mjs            writes src/sample-lines.json
//   node scripts/sample-lines.mjs --check    compares that file with the chain and changes nothing
import fs from 'node:fs';
import { decodeFunctionResult, encodeFunctionData, parseAbi } from 'viem';
import { readPolicy } from '../core/countersign.js';
import { SAMPLE } from '../src/console/sample.js';
import { rpc } from '../src/chain.js';
import { numbers } from '../src/weave.js';

const { core } = JSON.parse(fs.readFileSync(new URL('../src/console/addresses.json', import.meta.url)));
const abi = parseAbi(['function state(address) view returns (address policy, uint32 a, uint32 b, uint32 c)']);
const raw = await rpc('eth_call', [{ to: core, data: encodeFunctionData({ abi, functionName: 'state', args: [SAMPLE] }) }, 'latest']);
const address = `0x${raw.slice(26, 66)}`, policy = readPolicy(core, address, await rpc('eth_getCode', [address, 'latest']));
if (!policy) throw new Error('The key set could not be read.');
const lines = `[\n${numbers(policy.phones[0].publicKey).map((p) => `  [${p.map((x) => +x.toFixed(3)).join(', ')}]`).join(',\n')}\n]\n`, file = new URL('../src/sample-lines.json', import.meta.url);
if (process.argv.includes('--check')) { const same = fs.readFileSync(file, 'utf8').replaceAll('\r', '') === lines; console.log(same ? 'pass  the lines come from the key on X Layer' : 'FAIL  the lines differ from the key on X Layer'); process.exit(same ? 0 : 1); }
fs.writeFileSync(file, lines); console.log(`Key set ${address}: ${policy.phones.length} approval key. Written.`);
