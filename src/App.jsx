'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useInView, useMotionValue, useReducedMotion } from 'motion/react';
import { formatEther, pad, slice, toFunctionSelector } from 'viem';
import live from './console/addresses.json';
import { PROOF, SAMPLE_PAGE } from './console/sample.js';
import ledger from '../deployments/ledger.json';
import { CallError, EXPLORER, call, rpc, short } from './chain.js';
import { EOA_POLICY } from '../core/okx-policy.js';
import { OLD_KEY } from './old-key.js';
import { Field, Lines, useSheet, useWeave } from './guard.jsx';
import lines from './sample-lines.json';
import { FUNDS } from './funds.js';
import { Foot, Head, NewTab } from './frame.jsx';
import { FAQ, GUIDE, REPO, SOURCE, TX, X } from './links.js';
import { Cross, SIGNS, inked, once } from './parts.jsx';
import { Attacks, Hand, Keys, Order, Phone, SLOW, TEAR, Words, show, useMedia, workerPq } from './show.jsx';
import { Steal } from './steal.jsx';
import { Find } from './safe/Find.jsx';
import { text } from './text.js';
import { Ticket } from './ticket.jsx';

const PAY = [250_000000n, 100_000000n];
/** X Layer's built-in signature checks live at this address, ending in 0100 for ML-DSA-65 and 0101 for SLH-DSA. */
const VERIFIER = '0x786C61796572000000000000000000000000';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------ demo
const VIEWS = ['', '', '', 'request', 'approved', 'paper', 'paper'], KINDS = ['drain', 'signed', 'guard'];
function Demo({ t }) {
  const quiet = useReducedMotion(), [demo, setDemo] = useState(null), [fail, setFail] = useState(''), [run, setRun] = useState(0);
  const [step, setStep] = useState(0), [busy, setBusy] = useState(''), [log, setLog] = useState([]), [attack, setAttack] = useState('drain'), [tried, setTried] = useState({}), [verdict, setVerdict] = useState(null);
  const [funds, setFunds] = useState({ safe: FUNDS, thief: 0n, supplier: 0n });
  const [order, setOrder] = useState({ id: 0, to: 'thief', amount: FUNDS }), [settled, setSettled] = useState(true);
  const mine = useRef(null), n = useRef(1), ready = useRef(null), stage = useRef(null), goRef = useRef(null), slideRef = useRef(null), moved = useRef(false), pen = useMotionValue(0), still = useReducedMotion();

  // Buttons come and go between steps; keep keyboard focus on the next thing to press.
  useEffect(() => { if (moved.current) (step === 3 ? slideRef : goRef).current?.focus({ preventScroll: true }); moved.current = step > 0; }, [step]);

  /** Also pressed again by the big button after X Layer was away. */
  const connect = () => {
    const pq = mine.current, p = Promise.all([import('./demo.js'), import('./contracts.json')]).then(([m, c]) => m.createDemo(c.default, pq)).then((d) => { if (mine.current === pq) setDemo(d); return d; });
    ready.current = p; p.catch(() => mine.current === pq && setFail('connect'));
  };
  useEffect(() => {
    const pq = workerPq(); mine.current = pq;
    setDemo(null); setFail(''); setStep(0); setLog([]); setTried({}); setVerdict(null); setSettled(true); setAttack('drain'); setBusy(''); setFunds({ safe: FUNDS, thief: 0n, supplier: 0n }); setOrder({ id: n.current++, to: 'thief', amount: FUNDS });
    connect();
    return () => { mine.current = null; pq.stop(); };
  }, [run]);

  // A press from before this code had arrived (app/layout.jsx).
  useEffect(() => { window.awake = true; const d = document.documentElement.dataset; if (d.early) setTimeout(() => { if (!d.early) return; delete d.early; steal('drain'); }); }, []);

  const act = useCallback(async (kind, work) => {
    setBusy(kind); setFail('');
    try { return await work(); } catch (e) { console.error(e); setFail(demo ? 'call' : 'connect'); return null; } finally { setBusy(''); }
  }, [demo]);
  const note = (name, r) => setLog((l) => [{ id: n.current++, name, ...r }, ...l]);

  /** The stamp first. Then, if it was paid, the order tears off and the money goes with it. */
  async function land(o, r) {
    setOrder({ ...o, stamp: r.ok ? 'paid' : 'refused' });
    if (r.ok && o.amount) { await new Promise((next) => setTimeout(next, still ? 0 : TEAR)); setOrder({ ...o, stamp: 'paid', torn: true }); }
    setFunds(r.balances);
  }
  async function steal(kind) {
    if (!demo && fail === 'connect') connect();
    const amount = kind === 'guard' ? 0n : funds.thief ? FUNDS : funds.safe;
    const o = { id: n.current++, to: amount ? 'thief' : 'change', amount, attack: kind, signed: true };
    setSettled(false); setVerdict(null); setOrder(o); show(stage);
    const r = await act('steal', async () => { const x = await inked(ready.current.then((d) => d.steal(kind))); note({ kind }, x); await land(o, x); return x; });
    setSettled(true);
    if (!r) return setOrder({ ...o, signed: false });
    if (step === 0 && r.ok) setStep(1);
    if (step === 2) { setTried((x) => ({ ...x, [kind]: !r.ok })); setVerdict({ kind, ok: r.ok }); }
  }
  async function turnOn() {
    // The rewind is seen at once: the order goes back on its Safe and the money with it.
    const was = [order, funds]; show(stage); setOrder({ id: n.current++, to: 'thief', amount: FUNDS }); setFunds({ safe: FUNDS, thief: 0n, supplier: 0n });
    const r = await act('on', () => demo.turnOn());
    if (r) note({ kind: 'on' }, r);
    if (!r?.ok) { setOrder(was[0]); setFunds(was[1]); return r && setFail('call'); }
    setFunds(r.balances); setStep(2);
  }
  function askPay(i) { pen.set(0); setOrder({ id: n.current++, to: 'supplier', amount: PAY[i], signed: true }); setStep(i ? 5 : 3); show(stage); }
  async function pay(i, key) {
    if (i) show(stage);
    const o = { ...order, counter: true, traced: !i, slow: !!i };
    if (i) setOrder(o); // written while the paper key signs
    const r = await act(key === 'paper' ? 'paper' : 'pay', async () => {
      const [x] = await Promise.all([demo.pay(PAY[i], key), i && !still && new Promise((next) => setTimeout(next, SLOW * 1000))]); note({ kind: key, ms: x.signMs, bytes: x.signatureBytes }, x);
      if (!x.ok) return x;
      await land(o, x); return x;
    });
    if (!r?.ok) { setOrder({ ...order, id: n.current++ }); return r && setFail('call'); }
    setStep(i ? 6 : 4);
  }

  const checkMine = () => { document.getElementById('check').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' }); document.getElementById('safe').focus({ preventScroll: true }); };
  const s = t.steps[step], on = step >= 2;
  const primary = [() => steal('drain'), turnOn, () => (tried.drain || tried.signed || tried.guard ? askPay(0) : steal('drain')), null, () => askPay(1), () => pay(1, 'paper'), live.payer ? null : checkMine][step];
  const shown = order.attack && !order.amount ? { ...order, label: t.attacks[order.attack] } : order;
  const logName = (x) => (typeof t.logNames[x.kind] === 'function' ? t.logNames[x.kind](x.ms, x.bytes.toLocaleString('en-US')) : t.logNames[x.kind]);
  const headline = step === 2 && verdict ? (verdict.ok ? t.accepted : t.heldTitle[verdict.kind]) : s.t;
  const beaten = Object.keys(tried).length > 0, off = (!demo && step > 0) || !!busy || !settled, hand = step < 2 ? 'keys' : step === 2 ? 'attacks' : 'phone', tap = (fn) => () => !off && fn();

  return (
    <section id="demo" className="band demo">
      <div className="intro"><h1><span>{t.h1[0]}</span> <span>{t.h1[1]} <span className="under-pen">{t.h1[2]}<svg viewBox="0 0 240 16" preserveAspectRatio="none" aria-hidden="true"><motion.path d="M4 10C40 4 78 3 118 6s78 5 118-2" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" initial={quiet ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, delay: 0.25, ease: [0.65, 0, 0.35, 1] }} /></svg></span></span></h1><p>{t.lead}</p><p className="note">{t.simShort}</p></div>
      <div className="stage" ref={stage}>
        <Order t={t} demo={demo} order={shown} on={on} funds={funds} pen={step === 3 ? pen : null} />
        <div className="guide">
          <div className="say" aria-live="polite">
            <AnimatePresence mode="popLayout" initial={false}><motion.div key={`${step}${verdict?.kind || ''}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.25, delay: 0.09 }}><h2>{headline}</h2><p>{step === 2 && verdict && !verdict.ok ? t.held[verdict.kind] : s.d}</p></motion.div></AnimatePresence>
            {fail && step !== 3 && <p className="oops" role="alert">{fail === 'connect' ? t.connectFail : t.failed}</p>}
          </div>
          <div className="press"><noscript><p>{t.noScript}</p></noscript>
            {primary && <button type="button" ref={goRef} className="go" data-early={step === 0 || undefined} aria-disabled={off} {...once(tap(primary))}>{busy ? (demo ? t.busy[busy] : t.preparing) : step === 2 && beaten ? t.toPay : s.b}</button>}
            {live.payer && step === 6 && <><a ref={goRef} className="go" href="/live">{t.real}</a><p className="fine">{t.realNote}</p></>}
            {step > 0 && <p className="fine">{live.payer && step === 6 && <button type="button" onClick={checkMine}>{s.b}</button>}<button type="button" aria-disabled={off} onClick={tap(() => setRun((x) => x + 1))}>{t.again}</button></p>}
          </div>
        </div>
        <Hand id={hand}>{hand === 'keys' ? <Keys t={t} owners={demo?.owners} press={order.signed ? order.id : 0} /> : hand === 'attacks' ? <Attacks t={t} kinds={KINDS} chosen={attack} tried={tried} off={off} onPick={(k) => { setAttack(k); steal(k); }} />
          : <Phone t={t} demo={demo} view={VIEWS[step]} amount={PAY[0]} busy={!!busy} error={fail && t.failed} onApprove={() => pay(0, 'phone')} buttonRef={slideRef} pen={pen} />}</Hand>
      </div>
      {demo && log.length > 0 && <div className="answers"><h3>{t.log}</h3><div>
        <ul>{log.map((x) => <motion.li key={x.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}><b className={x.ok ? 'yes' : 'no'}>{x.ok ? t.answers.ok : t.answers.no}</b><span>{logName(x.name)}{x.reason && <code>{x.reason}</code>}</span><i>{x.gas.toLocaleString('en-US')} {t.gas}</i></motion.li>)}</ul>
        {t.sim(demo.block.toLocaleString('en-US')).map((x) => <p key={x} className="fine">{x}</p>)}<p className="fine">{t.simCode} <a href={EXPLORER + live.core} target="_blank" rel="noreferrer">{short(live.core)}<NewTab /></a>.</p></div></div>}
    </section>
  );
}

// ------------------------------------------------------------------ proof
// Safes that somebody else protected, as counted from X Layer by scripts/ledger.mjs. The newest one is shown and asked about.
const OUTSIDE = ledger.outside || [], NEWEST = OUTSIDE.at(-1), THEIRS = ledger.safes[NEWEST], PAID = OUTSIDE.map((a) => ledger.safes[a].last).filter((x) => x && x.signers.length < 4).sort((a, b) => (a.day < b.day ? -1 : 1)).at(-1);

function Proof({ t: all }) {
  const t = all.proof, paid = Object.fromEntries(PROOF.map(([k, tx, fee, when = '2026-12-31']) => [k, { tx, fee, when }])), ours = (k) => { const [what, word, how] = t.items[k]; return <Ticket key={k} no={k === 'theft'} {...{ what, word, how, lines }} tx={paid[k].tx} see={t.see} stub={[t.on, day(paid[k].when), t.fee(paid[k].fee)]} />; };
  return (
    <section id="proof" className="band proof">
      <div className="opening"><div><h2>{t.h}</h2><p className="sub">{t.d}</p></div>{NEWEST && <a className="count" href={`/safe/${NEWEST}`}><b>{OUTSIDE.length}</b><span>{t.others(OUTSIDE.length)}</span></a>}</div>
      <ul>{ours('theft')}
        {PAID && (([what, word, how]) => <Ticket {...{ what, word, how }} tx={PAID.tx} see={t.see} stub={[t.on, day(PAID.day)]} />)(t.theirsPaid(PAID.signers === '0'))}
        {['both', 'paper', 'budget'].map(ours)}</ul>
      <p className="more-jobs"><a className="inline" href="/cases">{t.cases}</a></p>
      <Ask t={t.ask} />
      <div className="acts">{live.payer && <><a className="go" href="/live">{t.real}</a><span className="fine">{all.realNote}</span></>}<p className="fine self">{t.self[0]}<a href={REPO} target="_blank" rel="noreferrer">{t.self[1]}<NewTab /></a>{t.self[2]} <code>npm run verify</code>{t.self[3]}</p></div>
    </section>
  );
}

const day = (d) => new Date(`${d}T00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** Questions that the visitor's own browser puts to X Layer, with the answer it got and the place to look for yourself. */
function Ask({ t }) {
  const [a, setA] = useState({}), [block, setBlock] = useState(0), [busy, setBusy] = useState(false), [told, setTold] = useState(''), box = useRef(null), seen = useInView(box, { once: true, margin: '-80px' }), open = useRef(null);
  const go = useCallback(async () => {
    setBusy(true); setA({}); setBlock(0); open.current?.stop(); const pq = open.current = workerPq(), put = (k) => (v) => open.current === pq && setA((x) => ({ ...x, [k]: v }));
    const one = (k, work) => work().then((v) => { put(k)(v); return true; }, (e) => { console.warn(e); put(k)('fail'); return false; });
    const guarded = (safe) => async () => BigInt(await call(live.core, toFunctionSelector('level(address)') + pad(safe).slice(2))) > 0n;
    const signature = (kind) => async () => { const s = await pq.sample(kind), [good, bad] = await Promise.all([call(s.to, s.good), call(s.to, s.bad)]); if (good === '0x' || bad === '0x') throw new Error('no verifier'); return BigInt(good) === 1n && BigInt(bad) === 0n; };
    // Three facts together: the signature is genuine (worked out here), the account's ordinary key is listed as off, and X Layer's own signature check refuses it.
    const off = async () => {
      const h = slice(OLD_KEY.data, 0, 32), signature = `${slice(OLD_KEY.data, 64)}${OLD_KEY.data.slice(128, 130)}`;
      const [who, listed, refused] = await Promise.all([import('viem').then((v) => v.recoverAddress({ hash: h, signature })), call(EOA_POLICY, toFunctionSelector('isEoaSignDisabled(address)') + pad(OLD_KEY.account).slice(2)), call(pad('0x1', { size: 20 }), OLD_KEY.data).then((x) => x === '0x', (e) => { if (e instanceof CallError) return true; throw e; })]);
      return who === OLD_KEY.account && BigInt(listed) === 1n && refused;
    };
    const all = await Promise.all([one('off', off), rpc('eth_blockNumber', []).then((b) => setBlock(Number(b)), () => {}), ...(NEWEST ? [one('theirs', guarded(NEWEST)), one('held', async () => formatEther(BigInt(await rpc('eth_getBalance', [NEWEST, 'latest']))))] : []), one('pq', async () => (await Promise.all([signature('ml')(), signature('slh')()])).every(Boolean))]);
    pq.stop(); if (open.current === pq) { open.current = null; setBusy(false); }
    return !all.includes(false);
  }, []);
  useEffect(() => { if (seen) go(); return () => { open.current?.stop(); open.current = null; }; }, [seen, go]);
  const links = { off: TX + OLD_KEY.tx, theirs: `/safe/${NEWEST}`, pq: `${EXPLORER}${VERIFIER}0100`, source: SOURCE, tests: `${REPO}/blob/HEAD/test/v2/mutants.mjs` };
  return (
    <div className="asked" ref={box}>
      <div className="asked-top"><div><h3>{t.h}</h3><p>{t.d}</p></div><p className="fine">{block > 0 && t.at(block.toLocaleString('en-US'))} <button type="button" aria-disabled={busy} onClick={async () => { if (busy) return; setTold(''); setTold((await go()) ? t.told : t.fail); }}>{busy ? t.wait : t.again}</button></p></div>
      <p className="unseen" role="status">{told}</p>
      <ul>{Object.entries(t.rows).filter(([k]) => k !== 'theirs' || NEWEST).map(([k, [q, yes, how, see]]) => { const v = a[k], word = v === undefined ? (busy ? t.wait : t.notYet) : v === 'fail' ? '' : v ? yes : t.no; return (
        <li key={k} className={v === true ? 'came' : 'open'}><span>{q}</span><strong key={`${k}${v}`}>{word}</strong><em>{v === 'fail' ? t.fail : v === true ? how + (k === 'theirs' && Number(a.held) > 0 ? t.holds(a.held) : '') : <span aria-hidden="true" className="later-on">{how}</span>}</em><a href={links[k]} {...(links[k][0] === '/' ? {} : { target: '_blank', rel: 'noreferrer' })}>{see}{links[k][0] !== '/' && <NewTab />}</a></li>); })}</ul>
      <h4>{t.before}</h4>
      <ul className="before">{Object.entries(t.earlier).map(([k, [q, found, how, see]]) => <li key={k}><span>{q}</span><strong>{found}</strong><em>{how}</em><a href={links[k]} target="_blank" rel="noreferrer">{see}<NewTab /></a></li>)}</ul>
    </div>
  );
}

// ------------------------------------------------------------------ setting it up, and what it costs
/** A sheet of the same paper as the order, perforated, with the lines of our test Safe's key. */
function Sheet({ stub, children, className = '' }) {
  const root = useRef(null), down = useMedia('(max-width:620px)'), size = useSheet(root, down), sheet = useWeave(size, lines, down);
  return <div className={`order guarded ${className}`} ref={root}><div className="stub"><Lines side="safe" sheet={size?.[0]} lines={sheet} on />{stub}</div><div className="face"><Lines side="order" sheet={size?.[1]} lines={sheet} on />{children}</div></div>;
}
const Ink = ({ i }) => <svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[i]} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

function Setup({ t: all }) {
  const t = all.setup;
  const pictures = [<div className="o-line" key="0"><div className="ink"><b>{t.yours}</b></div><span data-clear className="mono">0x…</span></div>, <div className="o-line third" key="1"><div className="ink"><Cross /><Ink i={2} /></div><span data-clear>{all.counter}</span></div>, <div className="note-slip" key="2"><b>{t.paper}</b><Words /></div>, <div className="o-line pair" key="3"><div className="ink"><Ink i={0} /><Ink i={1} /></div><span data-clear>{t.same}</span></div>];
  return (
    <section id="setup" className="band setup"><div className="opening"><h2>{t.h}</h2><p className="sub">{t.d}</p></div>
      <div className="strip"><Field n={lines} />
        <ol>{t.items.map(([h, d], i) => <li key={h}><div className="on-paper" aria-hidden="true">{pictures[i]}</div><div className="part-note"><h3>{h}</h3><p>{d}</p></div></li>)}</ol></div>
      <div className="acts"><a className="go" href="/app">{t.go}</a><a className="quiet" href={GUIDE} target="_blank" rel="noreferrer">{t.guide}<NewTab /></a></div>
      <div className="up"><div><h3>{t.up[0]}</h3><p>{t.up[1]}</p><a className="inline" href="#check">{t.up[2]}</a></div>
        <div className="roster" aria-hidden="true"><Field n={lines} />{t.upLines.map((x, i) => <div key={i} className={`o-line ${i === 3 ? 'third' : i === 2 ? 'moved' : ''}`}><div className="ink">{i === 3 && <Cross />}<Ink i={[0, 1, 0, 2][i]} /></div><span data-clear>{x}</span></div>)}</div></div>
      <h3 className="keys-h">{t.keysH}</h3>
      <table><thead><tr>{t.head.map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead><tbody>{t.keys.map((r) => <tr key={r[0]}>{r.map((x, i) => (i ? <td key={i} data-l={t.head[i]}>{x}</td> : <th key={i} scope="row">{x}</th>))}</tr>)}</tbody></table>
    </section>
  );
}

/** What works today is on paper and has the button. What is planned stands below it, and says so. */
function Plans({ t: all }) {
  const t = all.plans, [[name, price, , who, list, , fee], ...later] = t.items;
  return (
    <section id="plans" className="band plans"><h2>{t.h}</h2><p className="sub">{t.d}</p>
      <Sheet className="offer" stub={<><h3 data-clear>{name}</h3><div className="held" data-clear><b>{price.split('\u00a0')[0].split(' ')[0]}</b><i>USDT</i></div><p data-clear>{fee}</p></>}>
        <p className="o-title"><b data-clear>{who}</b><span data-clear className="is-on">{t.now}</span></p>
        <ul>{list.map((x) => <li key={x} data-clear>{x}</li>)}</ul>
        <a className="go dark" href="/app" data-clear>{t.go}</a>
      </Sheet>
      <ul className="later">{later.map(([n, cost, per, whom, l]) => <li key={n}><div className="l-top"><h3>{n}</h3><span className="tag-soon">{t.soon}</span></div><p>{whom}</p><ul>{l.map((x) => <li key={x}>{x}</li>)}</ul>{per ? <strong>{cost} <small>{per}</small></strong> : <a className="inline" href={X} target="_blank" rel="noreferrer">{cost}<NewTab /></a>}</li>)}</ul>
    </section>
  );
}

function Fair({ t: all }) {
  const t = all.faq;
  return <section id="faq" className="band faq"><h2>{t.h}</h2><div>{t.items.map(([q, a]) => <details key={q} name="faq"><summary>{q}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M12 4v16" /></svg></summary><p>{a}</p></details>)}<a className="inline" href={FAQ} target="_blank" rel="noreferrer">{t.more}<NewTab /></a></div></section>;
}

// ------------------------------------------------------------------ check
/** Any address goes to its own page, /safe/0x…, and is read there. */
function Check({ t: all }) {
  const t = all.check;
  return (
    <section id="check" className="band check">
      <div className="last"><Field />
        <div className="ask-safe"><h2 data-clear>{t.h}</h2><p data-clear>{t.d}</p>
          <Find id="safe" label={t.label} button={t.b} wait={t.wait} />
          <p className="tries" data-clear><a href={SAMPLE_PAGE}>{t.ex}</a></p></div>
        <div className="answer"><div className="blank" aria-hidden="true">{[0, 1].map((i) => <div key={i} className="o-line"><div className="ink"><svg viewBox="0 0 126 46"><path d={SIGNS[i]} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg></div><span data-clear>{all.key(i + 1)}</span></div>)}<div className="o-line third"><div className="ink"><Cross /></div><span data-clear>{all.counter}</span></div></div></div>
      </div>
    </section>
  );
}

export default function App() {
  const t = text;
  // The sections do not exist yet when the browser looks for the one named in a link.
  useEffect(() => { if (/^#[a-z]+$/.test(location.hash)) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' }); }, []);
  return (
    <MotionConfig reducedMotion="user">
      <Head page="home" />
      <main id="main" tabIndex={-1}><Demo t={t} /><Proof t={t} /><Steal t={t} /><Setup t={t} /><Plans t={t} /><Fair t={t} /><Check t={t} /></main>
      <Foot />
    </MotionConfig>
  );
}
