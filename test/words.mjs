// The second of two equal keys silently wins in JavaScript. Once that hid a warning behind the footer's link text, so this looks for it.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { parse } = createRequire(import.meta.url)('next/dist/compiled/babel/parser');
let bad = 0;
for (const f of ['../src/text.js', '../src/console/text.js', '../src/safe/text.js', '../src/live/text.js', '../src/cases/text.js', '../alerts/words.js']) {
  const walk = (x) => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) return x.forEach(walk); if (x.type === 'ObjectExpression') { const seen = new Set(); for (const p of x.properties) { const k = p.key?.name ?? p.key?.value; if (k !== undefined && seen.has(k)) { console.log(`FAIL  ${f}: "${k}" is there twice, line ${p.loc.start.line}`); bad++; } seen.add(k); } } for (const k in x) if (k !== 'loc') walk(x[k]); };
  walk(parse(readFileSync(new URL(f, import.meta.url), 'utf8'), { sourceType: 'module' }).program);
}
console.log(bad ? `${bad} doubled` : 'pass  no text is written over by another with the same name'); process.exitCode = bad ? 1 : 0;
