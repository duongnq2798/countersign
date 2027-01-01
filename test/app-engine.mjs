// Tests the browser demo engine in Node, against live X Layer state (read-only).
import fs from 'node:fs';
import { createDemo, FUNDS } from '../src/demo.js';
import { pq } from '../src/pq.js';
let bad = 0, n = 0;
const is = (label, cond, extra = '') => { n++; if (!cond) bad++; console.log(`${cond ? 'pass' : 'FAIL'}  ${label} ${extra}`); };
const contracts = JSON.parse(fs.readFileSync(new URL('../src/contracts.json', import.meta.url)));
const t = Date.now(), d = await createDemo(contracts, pq);
console.log('ready in', Date.now() - t, 'ms');
let r = await d.steal('drain'); is('unprotected: thief takes everything', r.ok && r.balances.thief === FUNDS && r.balances.safe === 0n);
r = await d.steal('signed'); is('unprotected: signed transfer works', r.ok && r.balances.thief === FUNDS, r.reason);
r = await d.turnOn(); is('turn on', r.ok && r.balances.safe === FUNDS, r.reason);
for (const k of ['drain', 'guard', 'keys']) { r = await d.steal(k); is(`protected: ${k} refused`, !r.ok && r.reason === 'PostQuantumApprovalRequired' && r.balances.safe === FUNDS, r.reason); }
r = await d.steal('signed'); is('protected: signed transfer refused', !r.ok && r.reason === 'TetherToken: invalid signature' && r.balances.thief === 0n, r.reason);
r = await d.payUnapproved(250_000000n); is('unapproved payment refused', !r.ok && r.reason === 'PostQuantumApprovalRequired');
r = await d.pay(250_000000n, 'phone'); is('phone approval pays', r.ok && r.balances.supplier === 250_000000n, `${r.signMs}ms ${r.signatureBytes}B`);
r = await d.pay(100_000000n, 'paper'); is('paper approval pays', r.ok && r.balances.supplier === 350_000000n && r.balances.safe === FUNDS - 350_000000n, `${r.signMs}ms ${r.signatureBytes}B`);
r = await d.steal('drain'); is('still protected afterwards', !r.ok && r.balances.thief === 0n);
console.log(`${n - bad}/${n} passed in ${Date.now() - t} ms`); process.exit(bad ? 1 : 0);
