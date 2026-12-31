// Tests the browser demo engine and the Safe check in Node, against live X Layer state (read-only).
import fs from 'node:fs';
import { createDemo, FUNDS } from '../web/src/demo.js';
import { COUNTERSIGN, checkSafe } from '../web/src/check.js';
import { pq } from '../web/src/pq.js';
let bad = 0, n = 0;
const is = (label, cond, extra = '') => { n++; if (!cond) bad++; console.log(`${cond ? 'pass' : 'FAIL'}  ${label} ${extra}`); };
const contracts = JSON.parse(fs.readFileSync(new URL('../web/src/contracts.json', import.meta.url)));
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
const s = await checkSafe('0x4dff9b5b0143e642a3f63a5bcf2d1c328e600bf8');
is('real Safe is read', s?.threshold === 3 && s.owners.length === 5, JSON.stringify(s, (_, v) => (typeof v === 'bigint' ? String(v) : v)));
is('token contract is not a Safe', (await checkSafe('0x779Ded0c9e1022225f8E0630b35a9b54bE713736')) === null);
is('Safe implementation contract is not a Safe', (await checkSafe('0x29fcB43b46531BcA003ddC8FCB67FFE91900C762')) === null);
is('empty address is not a Safe', (await checkSafe('0x00000000000000000000000000000000000bad99')) === null);
// No real Safe uses Countersign yet, so pretend this one has it switched on. The answer still comes from the live contract unless replaced.
const real = globalThis.fetch, SAFE = "0x4dff9b5b0143e642a3f63a5bcf2d1c328e600bf8";
const pretend = (answer) => { globalThis.fetch = async (u, o) => { const q = JSON.parse(o.body); const say = (result) => new Response(JSON.stringify({ jsonrpc: "2.0", id: q.id, result }));
  if (q.method === "eth_getStorageAt" && q.params[1].startsWith("0x4a20")) return say("0x" + COUNTERSIGN.slice(2).padStart(64, "0"));
  if (answer && q.method === "eth_call" && q.params[0].to === COUNTERSIGN) return say(answer);
  return real(u, o); }; };
is("Safe without Countersign is not claimed", s.ours === false && s.isProtected === false);
pretend(); let c = await checkSafe(SAFE); is("guard on without keys: live contract says not protected", c.ours && !c.isProtected);
pretend("0x" + "1".padStart(64, "0")); c = await checkSafe(SAFE); is("protected Safe is recognised", c.ours && c.isProtected);
globalThis.fetch = real;
c = await checkSafe('0x0fd93e1e27B2599207726e59456E13b76645c4da'); is('our live test Safe is protected (nothing replaced)', c.ours && c.isProtected && c.tested && !c.modules.length);
console.log(`${n - bad}/${n} passed in ${Date.now() - t} ms`); process.exit(bad ? 1 : 0);
