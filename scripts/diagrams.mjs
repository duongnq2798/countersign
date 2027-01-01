// Draws the pictures in docs/diagrams from the descriptions below: npm run diagrams
// They are written by hand-placed coordinates and not by a layout engine, because each one explains one idea and has to read
// well at the width of a GitHub page. Fonts are inside each file: GitHub shows a picture without loading anything for it.
// Same rules as the site (docs/DESIGN_SYSTEM.md): a dark desk, paper only for a payment order and the Safe, violet and red
// only together with a word, and the lines on the paper come from a real ML-DSA-65 public key.
import fs from 'node:fs';
import { weave } from '../src/weave.js';

const at = (p) => new URL(`../${p}`, import.meta.url), font = (p) => fs.readFileSync(at(`node_modules/@fontsource-variable/${p}`)).toString('base64');
const DISPLAY = font('funnel-display/files/funnel-display-latin-wght-normal.woff2'), TEXT = font('geist/files/geist-latin-wght-normal.woff2');
const LINES = JSON.parse(fs.readFileSync(at('src/sample-lines.json'), 'utf8'));
const SIGNS = [...fs.readFileSync(at('src/parts.jsx'), 'utf8').match(/SIGNS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const W = 1080, C = { desk: '#131211', up: '#1e1c1a', up2: '#2a2724', line: '#4a443d', ink: '#f6f2ec', dim: '#b0a89e', lilac: '#c9b6ff', red: '#ff6a55', dark: '#17130f', violet: '#4a17bf', stamp: '#5a1fe0', refused: '#c91c0c', onPaper: '#3d362f' };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Text. A string, or a list of lines. */
const t = (x, y, s, o = {}) => [s].flat().map((l, i) => `<text x="${x}" y="${y + i * (o.lh || (o.size || 17) * 1.38)}" class="${o.c || 'b'}" font-size="${o.size || 17}" fill="${o.fill || C.ink}"${o.mid ? ' text-anchor="middle"' : o.end ? ' text-anchor="end"' : ''}${o.w ? ` font-weight="${o.w}"` : ''}>${esc(l)}</text>`).join('');
const h = (x, y, s, o = {}) => t(x, y, s, { c: 'h', size: 21, ...o });
const m = (x, y, s, o = {}) => t(x, y, s, { c: 'm', size: 15, ...o });
const box = (x, y, w, hh, o = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="${o.r ?? 16}" fill="${o.fill || C.up}" stroke="${o.stroke || C.line}" stroke-width="1.5"${o.dash ? ' stroke-dasharray="6 6"' : ''}/>`;
/** A card: heading, then lines of text. */
const card = (x, y, w, hh, head, lines = [], o = {}) => box(x, y, w, hh, o) + h(x + 20, y + 34, head, { fill: o.ink }) + t(x + 20, y + 62, lines, { fill: o.sub || C.dim, size: o.size || 16 });
let uid = 0;
/** Paper with the lines of a real key. `clear` lists the places with words: [x, y, w, h] from the paper's corner, where no line is drawn. */
function paper(x, y, w, hh, clear = [], r = 6) {
  const id = `p${++uid}`, holes = clear.map(([a, b, c, d]) => `<rect x="${a}" y="${b}" width="${c}" height="${d}" rx="8" fill="#000" filter="url(#soft)"/>`).join('');
  return `<g transform="translate(${x} ${y})"><defs><clipPath id="${id}c"><rect width="${w}" height="${hh}" rx="${r}"/></clipPath><mask id="${id}m"><rect width="${w}" height="${hh}" fill="#fff"/>${holes}</mask></defs><g clip-path="url(#${id}c)"><rect width="${w}" height="${hh}" fill="url(#paper)"/><g mask="url(#${id}m)" fill="none" stroke="${C.stamp}" stroke-opacity=".34" stroke-width="1.1">${weave(LINES, { cut: 0, length: w, across: hh }).map((l) => `<path d="${l.order}"/>`).join('')}</g></g></g>`;
}
/** An arrow along straight runs with round corners. kind: pq, plain, read, no */
const KIND = { pq: [C.lilac, 3], plain: [C.ink, 2], read: [C.dim, 2], no: [C.red, 2.5], ink: [C.dark, 2], violet: [C.violet, 3] };
function arrow(pts, kind = 'plain', o = {}) {
  const [color, width] = KIND[kind], R = 12; let d = `M${pts[0]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i], n = pts[i + 1];
    if (!n) { d += `L${x} ${y}`; break; }
    const [px, py] = pts[i - 1], back = Math.min(R, Math.hypot(x - px, y - py) / 2), on = Math.min(R, Math.hypot(n[0] - x, n[1] - y) / 2);
    d += `L${x - Math.sign(x - px) * back} ${y - Math.sign(y - py) * back}Q${x} ${y} ${x + Math.sign(n[0] - x) * on} ${y + Math.sign(n[1] - y) * on}`;
  }
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"${kind === 'read' ? ' stroke-dasharray="5 6"' : ''} marker-end="url(#${kind})"${o.both ? ` marker-start="url(#${kind})"` : ''}/>`;
}
const sign = (x, y, i, color, s = 1) => `<path d="${SIGNS[i]}" transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${color}" stroke-width="${3.4 / s}" stroke-linecap="round" stroke-linejoin="round"/>`;
const stamp = (x, y, s, color, turn = -5) => { const w = s.length * 15 + 34; return `<g transform="translate(${x} ${y}) rotate(${turn})"><rect x="${-w / 2}" y="-22" width="${w}" height="44" rx="5" fill="${color}"/>${t(0, 9, s, { c: 'h', size: 25, fill: '#fff', mid: 1 })}</g>`; };
/** What the kinds of arrow mean. */
const legend = (y, items, x0 = 40) => { let x = x0; return items.map(([kind, s]) => { const g = arrow([[x, y - 5], [x + 42, y - 5]], kind) + t(x + 54, y, s, { size: 15, fill: C.dim }); x += 54 + s.length * 7.45 + 34; return g; }).join(''); };

function save(name, height, title, desc, body) {
  const marker = Object.entries(KIND).map(([k, [c]]) => `<marker id="${k}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="${k === 'pq' || k === 'violet' ? 5 : 6.5}" markerHeight="${k === 'pq' || k === 'violet' ? 5 : 6.5}" orient="auto-start-reverse"><path d="M0 .8 9 5 0 9.200z" fill="${c}"/></marker>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" width="${W}" height="${height}" role="img" aria-labelledby="title desc"><title id="title">${esc(title)}</title><desc id="desc">${esc(desc)}</desc>
<defs><style>@font-face{font-family:F;src:url(data:font/woff2;base64,${DISPLAY}) format("woff2");font-weight:300 800}@font-face{font-family:G;src:url(data:font/woff2;base64,${TEXT}) format("woff2");font-weight:100 900}.b{font-family:G,"Segoe UI",Helvetica,Arial,sans-serif}.h{font-family:F,G,"Segoe UI",Helvetica,Arial,sans-serif;font-weight:600}.m{font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",Menlo,monospace}</style>
<linearGradient id="paper" x1="0" y1="0" x2="1" y2=".4"><stop offset=".08" stop-color="#d6c7ff"/><stop offset=".92" stop-color="#ffd3bd"/></linearGradient><filter id="soft" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="5"/></filter>${marker}</defs>
<rect width="${W}" height="${height}" rx="20" fill="${C.desk}"/>
${body.flat(9).join('\n')}
</svg>
`;
  fs.mkdirSync(at('docs/diagrams/'), { recursive: true }); fs.writeFileSync(at(`docs/diagrams/${name}.svg`), svg); console.log(`${name}.svg`, `${W} x ${height}`, `${Math.round(svg.length / 1024)} KB`);
}

// ------------------------------------------------------------------------------------------------ one payment, four moments
{
  const y = 268, w = 232, g = 24, hh = 250, X = (i) => 40 + i * (w + g), line = (x, yy, c = C.dark) => `<path d="M${x} ${yy}h196" stroke="${c}" stroke-width="2"/>`;
  const order = (i, o) => { const x = X(i), s = x + 18; return [paper(x, y, w, hh, [[10, 10, 170, 74], [10, 104, 212, 126]]), t(s, y + 30, 'Payment order', { size: 15, w: 600, fill: C.dark }), h(s, y + 66, '250 USDT0', { size: 27, fill: C.dark }),
    line(s, y + 150), t(s, y + 169, o.owners ? 'Both owners signed' : 'Owners', { size: 15, fill: C.dark }), o.owners ? [sign(s + 2, y + 112, 0, C.dark, 0.72), sign(s + 98, y + 112, 1, C.dark, 0.72)] : '',
    line(s, y + 214, C.violet), t(s, y + 233, o.pq ? 'Countersignature, valid' : 'Countersignature', { size: 15, w: 600, fill: C.violet }), `<path d="M${s} ${y + 192}l12 13m0-13l-12 13" stroke="${C.violet}" stroke-width="2.4" stroke-linecap="round"/>`, o.pq ? sign(s + 24, y + 174, 2, C.violet, 0.8) : '', o.stamp ? stamp(x + w - 62, y + 92, ...o.stamp) : '']; };
  const say = (i, n, a, lines) => [h(X(i), 560, `${n}. ${a}`), t(X(i), 588, lines, { size: 16, fill: C.dim })];
  save('user-flow', 828, 'How a team uses Countersign', 'Setting up once takes four steps. After that every payment is entered by an owner, signed by the owners, countersigned with a post-quantum key and paid. With stolen owner keys alone it stops before the countersignature and X Layer refuses it.', [
    h(40, 56, 'Set up once', { size: 26 }), t(1040, 56, 'one signature, one transaction', { end: 1, fill: C.dim }),
    [['Choose the owners', 'and how many must sign'], ['Write a paper key', '24 words, for a lost device'], ['Lock the approval key', 'with your passphrase'], ['Sign and create', 'protected from its first block']].map(([a, b], i) => [box(X(i), 80, w, 96), h(X(i) + 18, 118, a, { size: 19 }), t(X(i) + 18, 146, b, { size: 15, fill: C.dim, lh: 20 }), i < 3 ? arrow([[X(i) + w + 3, 128], [X(i) + w + g - 3, 128]]) : '']),
    h(40, 236, 'Then, for every payment', { size: 26 }),
    order(0, {}), order(1, { owners: 1 }), order(2, { owners: 1, pq: 1 }), order(3, { owners: 1, pq: 1, stamp: ['Paid', C.stamp] }),
    [0, 1, 2].map((i) => arrow([[X(i) + w + 3, y + 125], [X(i) + w + g - 3, y + 125]])),
    say(0, 1, 'Enter it', ['Paste a payee and', 'an amount, or a list.']), say(1, 2, 'Owners sign', ['With the wallets they', 'already have.']), say(2, 3, 'Approve it', ['Slide on your device. It', 'signs this exact payment.']), say(3, 4, 'Paid', ['X Layer checks both', 'kinds of key, then pays.']),
    box(40, 646, 1000, 146, { stroke: C.red }), stamp(150, 718, 'Refused', C.refused), h(262, 692, 'Someone stole every owner key?', { size: 21 }), t(262, 722, ['They reach step 2 and no further. Without the countersignature X Layer refuses', 'the payment, whichever site or script sends it. All they can do is announce an exit, which', 'waits 7 to 30 days in public. You object, and move the money with an approved payment.'], { size: 16, fill: C.dim }),
  ]);
}

// ------------------------------------------------------------------------------------------------------ the whole system
save('system-architecture', 1120, 'The parts of Countersign and how they talk', 'Owners and the approver use the app in their own browser. Owner signatures travel through the Safe transaction service, which is not trusted. The app sends one transaction to the Countersign contract on X Layer. Countersign asks the precompiles whether the post-quantum signature is valid and makes the Safe pay; the Safe asks Countersign before it does.', [
  h(40, 54, 'People and their keys', { size: 24 }),
  card(40, 74, 484, 112, 'Owners', ['Their usual wallets, secp256k1.', 'As many must sign as the Safe says.']),
  card(556, 74, 484, 112, 'Approver', ['A key locked on a device, ML-DSA-65.', 'For a lost device: 24 words on paper, SLH-DSA.']),
  arrow([[282, 188], [282, 268]]), t(298, 234, 'sign the payment', { size: 16 }),
  arrow([[798, 188], [798, 268]], 'pq'), t(814, 234, 'unlocks the key and approves', { size: 16, fill: C.lilac }),

  box(40, 272, 1000, 214, { r: 20 }), h(64, 310, 'The app, inside the visitor’s browser', { size: 24 }), t(1016, 310, 'countersignpq.com/app', { end: 1, size: 16, fill: C.dim }),
  card(64, 332, 300, 130, 'Screens', ['Show what a payment really', 'does. Refuse to approve what', 'cannot be fully explained.'], { fill: C.up2 }),
  card(390, 332, 300, 130, 'Checks', ['Every payment’s hash and', 'every owner signature is', 'worked out again here.'], { fill: C.up2 }),
  card(716, 332, 300, 130, 'Key worker', ['Signs with X Layer’s own', 'post-quantum SDK, in a', 'separate thread.'], { fill: C.up2 }),

  arrow([[200, 488], [200, 582]], 'plain', { both: 1 }), t(216, 532, ['payments and', 'owner signatures'], { size: 16, lh: 21 }),
  box(40, 586, 320, 116, { dash: 1 }), h(60, 620, 'Safe’s transaction service'), t(60, 648, ['Passes signatures between owners.', 'It can hide or delay, not change.'], { size: 16, fill: C.dim }),
  box(720, 586, 320, 116), h(740, 620, 'Our web server'), t(740, 648, ['Sends the app to the browser. Pays', 'fees in the public demo only.'], { size: 16, fill: C.dim }),
  arrow([[880, 584], [880, 490]], 'read'), t(896, 543, 'the app’s code', { size: 16, fill: C.dim }),

  paper(40, 738, 1000, 300, [[14, 10, 200, 40], [22, 54, 956, 226]], 20), h(64, 778, 'X Layer mainnet', { size: 24, fill: C.dark }),
  `<path d="M540 488V738" stroke="${C.lilac}" stroke-width="3"/><rect x="456" y="572" width="168" height="98" fill="${C.desk}"/>`, arrow([[540, 738], [540, 797]], 'violet'), t(540, 594, ['one transaction:', 'owner signatures', 'and the ML-DSA-65', 'approval'], { mid: 1, size: 16, fill: C.lilac, lh: 22 }),
  card(64, 800, 250, 212, 'X Layer precompiles', [], { fill: '#fffaf6', stroke: '#bda6d8', ink: C.dark }), t(84, 862, ['Built into the chain.', 'They check the signature:'], { size: 16, fill: C.onPaper }), m(84, 918, ['0x…0100 ML-DSA-65', '0x…0101 SLH-DSA'], { fill: C.dark, lh: 24 }), t(84, 984, 'No cryptography of ours.', { size: 16, fill: C.onPaper }),
  card(410, 800, 260, 212, 'Countersign', ['The guard of the Safe.', 'No owner, no upgrade switch,', 'no pause, no charge.', '', 'Source verified on Sourcify.'], { fill: C.dark, stroke: C.dark, size: 16 }),
  card(776, 800, 240, 212, 'The team’s Safe', ['Holds the money and', 'counts its owners’', 'signatures. Before it pays,', 'it asks its guard.', '', 'An existing Safe keeps its', 'address, owners and funds.'].slice(0, 4), { fill: '#fffaf6', stroke: '#bda6d8', ink: C.dark, sub: C.onPaper, size: 16 }), t(796, 972, ['A Safe you have keeps', 'its address and owners.'], { size: 16, fill: C.onPaper, lh: 22 }),
  arrow([[408, 884], [318, 884]], 'violet', { both: 1 }), t(363, 870, 'valid?', { mid: 1, size: 16, fill: C.violet, w: 600 }),
  arrow([[672, 870], [772, 870]], 'ink'), t(722, 859, 'run this', { mid: 1, size: 16, fill: C.dark }),
  arrow([[772, 934], [672, 934]], 'ink'), t(722, 923, 'may I?', { mid: 1, size: 16, fill: C.dark }),
  legend(1084, [['plain', 'ordinary signatures'], ['pq', 'post-quantum approval'], ['read', 'code']]), t(1040, 1084, 'dashed box: not trusted', { end: 1, size: 15, fill: C.dim }),
]);

// --------------------------------------------------------------------------------------------- one approval, step by step
{
  const who = [['Owner’s wallet', 104], ['Safe’s service', 282], ['Approver’s device', 452], ['Countersign', 652], ['X Layer precompile', 822], ['The Safe', 974]], [O, S, D, K, P, F] = who.map((w) => w[1]), top = 124, end = 1004;
  let y = 174; const out = [];
  const msg = (a, b, s, kind, o = {}) => { const gap = o.lines ? 20 * (o.lines.length - 1) : 0; y += gap; const x = (a + b) / 2 - (b === K && a === D ? 12 : 0); out.push(...(o.lines || [s]).map((l, i) => label(x, y - 11 - gap + i * 20, l, kind)), arrow([[a + Math.sign(b - a) * 6, y], [b - Math.sign(b - a) * 6, y]], kind)); y += o.next || 52; };
  const label = (x, yy, s, kind) => { const w = s.length * 7.1 + 10; return `<rect x="${x - w / 2}" y="${yy - 15}" width="${w}" height="20" fill="${x > 612 ? '#1b1822' : C.desk}"/>` + t(x, yy, s, { mid: 1, size: 15, fill: kind === 'pq' ? C.lilac : kind === 'read' ? C.dim : C.ink }); };
  const self = (x, lines, w, o = {}) => { const hh = 20 + lines.length * 21; out.push(box(x - w / 2, y - 22, w, hh, { r: 10, fill: o.fill || C.up2, stroke: o.stroke }), t(x, y + 1, lines, { mid: 1, size: 15, lh: 21 })); y += hh + (o.next ?? 24); };
  msg(O, S, 'payment + signature', 'plain'); msg(S, D, 'waiting payments', 'read', { next: 46 });
  self(D, ['Works out the payment’s', 'hash again, checks who', 'signed, shows what it does'], 220); self(D, ['Signs this payment, this', 'key set, for 7 days'], 220, { stroke: C.lilac, next: 42 });
  msg(D, K, '', 'pq', { lines: ['payment, owner', 'signatures, proof'] }); msg(K, P, '', 'pq', { lines: ['3,309-byte', 'signature'] }); msg(P, K, 'valid', 'read', { next: 54 });
  msg(K, F, 'run this payment', 'plain', { next: 46 }); self(F, ['Counts the', 'owners’ signatures'], 152, { next: 32 }); msg(F, K, 'guard: may this exact payment run?', 'plain'); msg(K, F, 'yes, it is the one that was approved', 'pq', { next: 48 }); self(F, ['Pays'], 110, { stroke: C.lilac, next: 30 });
  save('approval-sequence', end + 92, 'One approved payment, from signature to money', 'An owner signs in their wallet and the signature goes to Safe’s service. The approver’s device reads it, works out the hash again, shows the payment and signs it with ML-DSA-65. Countersign asks X Layer’s precompile whether that signature is valid, tells the Safe to run the payment, and the Safe asks Countersign, its guard, before it pays. All of it is one transaction.', [
    h(40, 52, 'One approved payment', { size: 26 }), t(1040, 52, 'from execute to paid: one transaction, all or nothing', { end: 1, fill: C.dim }),
    `<rect x="612" y="438" width="450" height="${end - 438 + 4}" rx="16" fill="#1b1822" stroke="#4b4266" stroke-width="1.5"/>`, t(626, end - 10, 'on X Layer', { size: 15, fill: C.lilac }),
    who.map(([n, x]) => [`<path d="M${x} ${top}V${end}" stroke="${C.line}" stroke-width="1.5" stroke-dasharray="3 6"/>`, t(x, 104, n, { mid: 1, size: 16, w: 600 }), `<circle cx="${x}" cy="${top}" r="4" fill="${C.dim}"/>`]), out,
    t(40, end + 48, ['If any answer is no, the whole transaction is undone and nothing moves. When owners still have to sign, the', 'approval can be recorded first, and the payment follows later.'], { size: 16, fill: C.dim }),
  ]);
}

// --------------------------------------------------------------------------------------------------- how the guard decides
{
  const gate = (y, n, q, lines, yes) => [box(300, y, 440, 116), h(322, y + 36, q, { size: 20 }), t(322, y + 64, lines, { size: 16, fill: C.dim, lh: 23 }), arrow([[742, y + 58], [806, y + 58]], n === 1 ? 'pq' : 'plain'), t(773, y + 46, 'yes', { mid: 1, size: 15 }), paper(810, y + 14, 230, 88, [[8, 10, 212, 66]]), h(828, y + 50, yes[0], { size: 20, fill: C.dark }), t(828, y + 76, yes[1], { size: 15, fill: C.onPaper })];
  save('decision-rules', 920, 'How Countersign decides about a transaction', 'The Safe first counts the owner signatures. Countersign then asks: was this exact transaction approved with a post-quantum key? Does it fit a rule that was approved that way earlier? Is it an exit that waited in public and nobody objected to? If none is true it refuses. Modules on Safe 1.5.0 are refused, and signed messages need both kinds of key.', [
    h(40, 56, 'A transaction reaches the Safe', { size: 26 }), t(1040, 56, 'decided by the contract, not by our app', { end: 1, fill: C.dim }),
    box(40, 92, 220, 116), h(60, 128, 'The Safe', { size: 20 }), t(60, 156, ['counts its owners’', 'signatures first'], { size: 16, fill: C.dim, lh: 23 }), arrow([[262, 150], [296, 150]]),
    gate(92, 1, 'Approved with a post-quantum key?', ['Exactly this transaction, by the approval', 'keys or the paper key, and not refused.'], ['It runs', 'and cancels any exit']),
    arrow([[520, 210], [520, 248]]), t(534, 234, 'no', { size: 15 }),
    gate(252, 2, 'Inside a rule approved earlier?', ['A budget for one payee, or the same', 'payroll again. Frozen after an objection.'], ['It runs', 'owners are enough']),
    arrow([[520, 370], [520, 408]]), t(534, 394, 'no', { size: 15 }),
    gate(412, 3, 'An exit that waited in public?', ['7 to 30 days, and nobody with a post-', 'quantum key objected in time.'], ['It runs', 'new keys, or leave']),
    arrow([[520, 530], [520, 568]], 'no'), t(534, 554, 'no', { size: 15 }),
    box(300, 572, 740, 88, { stroke: C.red }), stamp(394, 616, 'Refused', C.refused), m(500, 611, 'PostQuantumApprovalRequired', { size: 17 }), t(500, 637, 'The transaction is undone. The money stays in the Safe.', { size: 16, fill: C.dim }),
    h(40, 722, 'The two other ways out of a Safe', { size: 22 }),
    card(40, 744, 488, 136, 'Modules', ['On Safe 1.5.0 they ask Countersign too, and are', 'refused while it is on, hidden ones included. New', 'Safes made in the app are 1.5.0.']),
    card(552, 744, 488, 136, 'Signed messages', ['A signature can move tokens without a transaction.', 'With Countersign on, a message counts only with the', 'owners and a post-quantum key together.']),
  ]);
}

// ------------------------------------------------------------------------------------------------------ where the data goes
{
  const row = (x, y, a, b, color = C.ink) => t(x, y, a, { size: 17, w: 600, fill: color }) + t(x, y + 22, b, { size: 15, fill: C.dim });
  save('data-flow', 906, 'Where keys and data are kept, and what leaves the device', 'Secrets stay in the browser: the approval key encrypted, the paper words only on paper. Payments from Safe’s service are checked again before anyone signs. Payments, signatures and public keys go out, and no key does. Nothing from the app goes to our server.', [
    h(40, 56, 'What stays, what comes in, what goes out', { size: 26 }),
    box(40, 84, 1000, 352, { r: 20, stroke: C.lilac }), h(64, 124, 'In the browser, on a person’s own device', { size: 23, fill: C.lilac }),
    h(64, 166, 'Kept here', { size: 19 }), row(64, 198, 'Approval key', 'encrypted: AES-GCM, under'), t(64, 241, 'a passphrase or a passkey', { size: 15, fill: C.dim }), row(64, 280, 'Fee purse', 'a little OKB, no say over a Safe'), row(64, 338, 'New payments', 'until Safe’s service has them'), row(64, 396, 'The 24 words', 'never kept. On paper only', C.lilac),
    box(352, 148, 376, 264, { fill: C.up2 }), h(374, 186, 'Checked before anyone signs', { size: 19 }), t(374, 220, ['1. The payment’s hash, from its parts', '2. Which owner made each signature', '3. Meaning: payee, token, amount, rules', '4. Anything unclear: no approval'], { size: 16, lh: 29 }), t(374, 350, ['A payment that was changed on the', 'way is noticed here, not signed.'], { size: 16, fill: C.dim }),
    h(764, 166, 'Signed here', { size: 19 }), row(764, 198, 'Owner’s signature', 'in the owner’s own wallet'), row(764, 256, 'ML-DSA-65 approval', 'in a separate thread', C.lilac), t(764, 314, ['bound to this payment, this', 'Safe, this key set, chain 196', 'and an end date'], { size: 15, fill: C.dim, lh: 21 }),
    arrow([[170, 558], [170, 440]], 'read'), t(186, 504, 'waiting payments', { size: 16, fill: C.dim }),
    arrow([[360, 438], [360, 556]]), t(376, 494, ['payments and', 'owner signatures'], { size: 16, lh: 22 }),
    arrow([[650, 558], [650, 440]], 'read'), t(666, 494, ['balances, rules,', 'receipts'], { size: 16, fill: C.dim, lh: 22 }),
    arrow([[846, 438], [846, 556]], 'pq'), t(862, 494, ['payments, signatures', 'and public keys'], { size: 16, fill: C.lilac, lh: 22 }),
    box(40, 560, 484, 134, { dash: 1 }), h(62, 596, 'Safe’s transaction service'), t(62, 624, ['Keeps waiting payments and owner signatures.', 'It can hide or delay them. It cannot change', 'what the device shows or signs.'], { size: 16, fill: C.dim }),
    paper(556, 560, 484, 134, [[10, 12, 464, 110]], 16), h(578, 596, 'X Layer', { fill: C.dark }), t(578, 624, ['Keeps the key set, recorded approvals, rules and', 'exits. Public, and read through two OKX nodes.', 'The app’s history is read from its receipts.'], { size: 16, fill: C.onPaper }),
    box(40, 728, 1000, 138), h(62, 766, 'Our own server gets none of this'), t(62, 796, ['It sends the app to the browser, and that is all. What stands after # in a payment link never reaches it. Only', 'the public demo sends it something: a demo Safe’s public keys and signatures, so that it can pay the fee. It', 'stores nothing about visitors. A count for each address stays in memory for about an hour.'], { size: 16, fill: C.dim }),
  ]);
}

// ---------------------------------------------------------------------------------------------------------- the code's parts
{
  const part = (x, y, w, hh, name, lines, o = {}) => [box(x, y, w, hh, { fill: o.fill || C.up, r: 12, stroke: o.stroke }), m(x + 16, y + 29, name, { size: 16, fill: o.ink || C.ink, w: 600 }), t(x + 16, y + 51, lines, { size: 15, fill: o.sub || C.dim, lh: 19.5 })];
  const band = (y, hh, s, sub) => [`<path d="M40 ${y}H1040" stroke="${C.line}" stroke-width="1.5"/>`, h(40, y + 34, s, { size: 20 }), t(40, y + 58, sub, { size: 15, fill: C.dim, lh: 20 })];
  save('component-architecture', 1010, 'The parts of the code and what uses what', 'Pages in app use the screens in src. Screens call actions, which use net, vault and wallet. Everything that decides or encodes is in core, which is shared by the site, the relay, the alert service and the tests. Core uses X Layer’s own SDK. The contracts are below.', [
    h(40, 54, 'What uses what', { size: 26 }), t(1040, 54, 'the main arrows: each points to the code that is used', { end: 1, fill: C.dim }),
    band(80, 0, 'Pages', ['Next.js routes']),
    part(250, 96, 240, 82, 'app/page.jsx', ['the site, and the robbery', 'simulated in the browser']), part(516, 96, 240, 82, 'app/app', ['the app']), part(782, 96, 258, 82, 'app/live', ['the demo on mainnet']),
    band(206, 0, 'Screens', ['collect input,', 'show progress']),
    part(250, 222, 240, 82, 'src/App.jsx', ['guard.jsx and weave.js', 'draw the paper']), part(516, 222, 240, 82, 'src/console/*.jsx', ['App, Create, Fund, Order,', 'Wallets']), part(782, 222, 258, 82, 'src/live', ['Live.jsx, engine.js']),
    arrow([[370, 180], [370, 218]]), arrow([[636, 180], [636, 218]]), arrow([[911, 180], [911, 218]]),
    band(332, 0, 'Actions', ['one function for each', 'thing a person can do']),
    part(250, 348, 240, 82, 'src/demo.js, check.js', ['the robbery, and “Check', 'a Safe”, both read-only']), arrow([[370, 306], [370, 344]]), arrow([[248, 389], [236, 389], [236, 652], [246, 652]]),
    part(516, 348, 240, 82, 'console/actions.js', ['sign, approve, refuse,', 'object, create, put money in']), arrow([[636, 306], [636, 344]]),
    part(782, 348, 258, 82, 'relay/live.js', ['our server: pays the demo’s', 'fees, builds every call itself'], { stroke: C.line }), arrow([[911, 306], [911, 344]], 'read'), t(926, 330, '/api/live', { size: 15, fill: C.dim }),
    band(458, 0, 'Edges', ['network, keys,', 'wallets, storage']),
    part(250, 474, 240, 82, 'console/net.js', ['X Layer and Safe’s service,', 'both treated as untrusted']), part(516, 474, 240, 82, 'console/vault.js', ['the encrypted key;', 'keys.worker.js signs'], { stroke: C.lilac }), part(782, 474, 258, 82, 'console/wallet.js', ['owners’ wallets,', 'found by EIP-6963']),
    arrow([[576, 432], [576, 452], [370, 452], [370, 470]]), arrow([[636, 432], [636, 470]]),
    arrow([[758, 263], [769, 263], [769, 440], [870, 440], [870, 470]]),
    band(584, 0, 'Rules', ['the same answers', 'wherever they run']),
    part(250, 600, 790, 104, 'core/', ['countersign.js, create.js, live.js: every call to the contract   ·   safe-tx.js: hashes and signatures', 'decode.js, payments.js, tokens.js: what a payment means   ·   pqc.js, paper.js, okx.js: its keys', 'Shared by the app, the site, the relay, the alert service and the tests.'], { fill: C.up2 }),
    arrow([[370, 558], [370, 596]]), arrow([[636, 558], [636, 596]]), arrow([[1016, 432], [1016, 444], [1054, 444], [1054, 640], [1043, 640]]),
    band(732, 0, 'Foundation', ['not ours, and', 'the contracts']),
    part(250, 748, 380, 82, 'vendor/xlayer-pqc', ['X Layer’s post-quantum SDK, unchanged.', 'The only code that signs with these keys.'], { stroke: C.lilac }), arrow([[440, 706], [440, 744]], 'pq'),
    paper(656, 748, 384, 82, [[6, 6, 372, 70]], 12), m(672, 777, 'contracts/v2', { size: 16, fill: C.dark, w: 600 }), t(672, 799, ['Countersign.sol and its handler. test/v2', 'checks that core builds what they accept.'], { size: 15, fill: C.onPaper, lh: 20 }), arrow([[848, 706], [848, 744]]),
    band(858, 0, 'Beside it', ['same rules, other', 'programs']),
    part(250, 874, 240, 82, 'alerts/', ['Telegram, as a Worker.', 'Written, not running yet.'], { stroke: C.line }), part(516, 874, 240, 82, 'scripts/', ['build, deploy, verify,', 'ledger, these pictures']), part(782, 874, 258, 82, 'test/', ['attacks, rules, timing,', 'mutants, real screens']),
  ]);
}
