// "What if they steal…?" on the front page: all 64 answers, asked from X Layer, against the rules in plain words.
import fs from 'node:fs';
import { createBench } from '../src/bench.js';
import { pq } from '../src/pq.js';
const t0 = Date.now(), { steal } = await createBench(JSON.parse(fs.readFileSync(new URL('../src/contracts.json', import.meta.url))), pq), cases = [];
for (let i = 0; i < 32; i++) for (const both of [false, true]) cases.push([{ owners: [!!(i & 1), !!(i & 2)], phones: [!!(i & 4), !!(i & 8)], paper: !!(i & 16) }, both]);
let bad = 0; const why = new Map();
for (let i = 0; i < cases.length; i += 8) await Promise.all(cases.slice(i, i + 8).map(async ([h, both]) => {
  const approved = h.paper || h.phones.filter(Boolean).length >= (both ? 2 : 1), want = h.owners.every(Boolean) && approved, r = await steal(h, both);
  why.set(r.reason, (why.get(r.reason) || 0) + 1); if (r.taken !== want) { bad++; console.log('FAIL', JSON.stringify(h), both, r); }
}));
console.log([...why].map(([k, n]) => `${k || 'taken'}: ${n}`).join(', '));
console.log(`what if they steal ${cases.length - bad}/${cases.length} passed in ${Date.now() - t0} ms`); process.exit(bad ? 1 : 0);
