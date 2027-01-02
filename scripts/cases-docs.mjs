// Writes the section of README.md about the eight use cases, from what was run (deployments/cases-196.json) and the words of the page (src/cases/text.js),
// so that the README, the site and the chain cannot say different things.
//   node scripts/cases-docs.mjs           writes it        node scripts/cases-docs.mjs --check      says whether it is up to date
import fs from 'node:fs';
import { PROOF } from '../src/console/sample.js';
import { SETUP, jobs, lineOf, text as t } from '../src/cases/text.js';

const FILE = new URL('../README.md', import.meta.url), FROM = '<!-- use cases: written by scripts/cases-docs.mjs -->', TO = '<!-- use cases: end -->', SITE = 'https://countersignpq.com';
const d = JSON.parse(fs.readFileSync(new URL('../deployments/cases-196.json', import.meta.url))), all = Object.values(d.cases).flatMap((c) => Object.values(c.steps)), no = all.filter((s) => s.refused).length;
const tx = (h) => `[\`${h.slice(0, 10)}…${h.slice(-6)}\`](https://www.oklink.com/x-layer/tx/${h})`, safe = (a) => `[\`${a.slice(0, 6)}…${a.slice(-4)}\`](${SITE}/safe/${a})`, at = (s) => new Date(s * 1000).toISOString().slice(11, 19);
const mark = (s) => (s.refused ? '❌' : '✅'), fees = all.reduce((n, s) => n + Number(s.fee), 0);

const body = `
We ran eight everyday situations of a shared Safe on X Layer mainnet: **${all.length} real transactions, ${all.length - no} went through and ${no} were refused by the contract, as they should be.** These are our own test Safes and our own money, not users'. A script held all the keys: the owners', the phone's and the thief's. All network fees together were ${fees.toFixed(6)} OKB.

**[Open the page](${SITE}/cases)** to check it yourself: one button plays all ${all.length} transactions through again on X Layer, from your browser, and in three of the Safes you can try a payment as if two owners had signed. Nothing is sent, and no wallet is needed. In the terminal: \`npm run test:cases\`.

[![The eight use cases. Each tick is a transaction that went through, each cross one that was refused. The line below says that X Layer decides it the same way again](docs/images/cases.webp)](${SITE}/cases)

✅ went through, ❌ refused by the contract. The first two of each are making the Safe and putting money in.

| Use case | What was tried | What it proves | Its Safe |
|---|---|---|---|
${jobs.map((j) => `| **[${j.h}](${SITE}/cases#${j.id})** | ${Object.values(d.cases[j.id].steps).map(mark).join('')} | ${j.proves} | ${safe(d.cases[j.id].safe)} |`).join('\n')}

Open a use case for its goal, every step with its transaction, and a picture of the result.

${jobs.map((j) => {
  const c = d.cases[j.id], row = (k, what, word, sign) => `| ${at(c.steps[k].at)} | ${what} | ${sign} | ${mark(c.steps[k])} ${word}${c.steps[k].refused ? `<br>\`${c.steps[k].refused}\`` : ''} | ${tx(c.steps[k].tx)} |`;
  return `<details>
<summary><b>${j.h}</b>: ${j.goal}</summary>

| UTC, ${new Date(c.steps.open.at * 1000).toISOString().slice(0, 10)} | Step | Approval | Result | Transaction |
|---|---|---|---|---|
${[...SETUP.map((k, i) => row(k, [t.made, t.put][i], 'Done', '')), ...Object.entries(j.steps).map(([k, [what, word, by]]) => row(k, what, word, t.sign[lineOf(j.id, k, by, c.steps[k].refused)] || ''))].join('\n')}

${j.more ? `${j.more[0]} ${j.more.slice(1).map(([label, h]) => `${label}, ${tx(h)}`).join('; ')}.\n\n` : ''}![${j.h}: the steps on the page, each played through on X Layer once more](docs/images/case-${j.id}.webp)

</details>`;
}).join('\n\n')}

How to read a refused transaction: it is on X Layer with the status "failed", because the contract stopped it. No money moved, and only the network fee was paid. \`PostQuantumApprovalRequired\` means that no approval was there, \`BadSignature\` that not enough of the right keys had signed, \`Refused\` that an approver had said no before. The full list with blocks, fees and addresses is in [deployments/cases-196.json](deployments/cases-196.json), and [scripts/cases.mjs](scripts/cases.mjs) is the script that ran it.
`.replaceAll('\u00a0', ' ');

const was = fs.readFileSync(FILE, 'utf8'), crlf = was.includes('\r\n'), plain = was.replaceAll('\r\n', '\n'), [a, b] = [plain.indexOf(FROM), plain.indexOf(TO)];
if (a < 0 || b < a) throw new Error('README.md has no place for the use cases');
if (!PROOF.some(([, h]) => h === jobs.find((j) => j.more).more[2][1])) throw new Error('the two-device payment is not the one the site shows');
const now = plain.slice(0, a + FROM.length) + '\n' + body + '\n' + plain.slice(b), same = now === plain;
if (process.argv.includes('--check')) { console.log(same ? 'pass the README says what was run' : 'FAIL README.md is out of date: node scripts/cases-docs.mjs'); process.exit(same ? 0 : 1); }
fs.writeFileSync(FILE, crlf ? now.replaceAll('\n', '\r\n') : now); console.log(same ? 'README.md was up to date' : 'README.md written');
