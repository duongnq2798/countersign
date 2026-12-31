// Saves the list of what our own test Safe has done, for the example in the app (src/console/sample-history.json), so that it
// opens even when Safe's service is busy. The app checks every line against its hash and its receipt, saved or not.
// Run it again after the test Safe has sent something: node scripts/sample-history.mjs
import { writeFileSync } from 'node:fs';
import { SERVICE, checkRecord } from '../core/safe-service.js';
import { SAMPLE } from '../src/console/sample.js';

const FIELDS = ['safe', 'to', 'value', 'data', 'operation', 'gasToken', 'safeTxGas', 'baseGas', 'gasPrice', 'refundReceiver', 'nonce', 'executionDate', 'transactionHash', 'safeTxHash'];
const { results, next } = await (await fetch(`${SERVICE}/v2/safes/${SAMPLE}/multisig-transactions/?executed=true&ordering=-nonce&limit=100`)).json();
if (next) throw new Error('more than 100 transactions: keep only the newest, and say so in the app');
const out = [];
for (const r of results) { await checkRecord(SAMPLE, r, []); out.push(Object.fromEntries(FIELDS.map((k) => [k, r[k]]))); }
writeFileSync(new URL('../src/console/sample-history.json', import.meta.url), `${JSON.stringify(out)}\n`);
console.log(`${out.length} transactions, newest number ${out[0].nonce}`);
