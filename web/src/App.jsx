import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { getAddress, isAddress } from 'viem';
import contracts from './contracts.json';
import live from './app/addresses.json';
import { PROOF, SAMPLE as PROTECTED } from './app/sample.js';
import { EXPLORER, short } from './chain.js';
import { checkSafe } from './check.js';
import { FUNDS, createDemo } from './demo.js';
import { SIGNS, inked } from './parts.jsx';
import { Attacks, Hand, Keys, Order, Phone, TEAR, workerPq } from './show.jsx';
import { text } from './text.js';

const EXAMPLE = '0x4dFf9b5B0143E642a3F63a5bcf2d1C328e600bf8'.toLowerCase();
const PAY = [250_000000n, 100_000000n];
const TX = 'https://www.oklink.com/x-layer/tx/', REPO = 'https://github.com/duongnq2798/countersign', MODEL = `${REPO}/blob/HEAD/docs/SECURITY.md`;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const Logo = () => <><svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" /></svg>Countersign</>;

// ------------------------------------------------------------------ demo
const VIEWS = ['', '', '', 'request', 'approved', 'paper', 'paper'], KINDS = ['drain', 'signed', 'guard'];
function Demo({ t }) {
  const [demo, setDemo] = useState(null), [fail, setFail] = useState(''), [run, setRun] = useState(0);
  const [step, setStep] = useState(0), [busy, setBusy] = useState(''), [log, setLog] = useState([]), [attack, setAttack] = useState('drain'), [tried, setTried] = useState({}), [verdict, setVerdict] = useState(null);
  const [funds, setFunds] = useState({ safe: FUNDS, thief: 0n, supplier: 0n });
  const [order, setOrder] = useState({ id: 0, to: 'thief', amount: FUNDS }), [settled, setSettled] = useState(true);
  const n = useRef(1), ready = useRef(null), stage = useRef(null), goRef = useRef(null), slideRef = useRef(null), moved = useRef(false), pen = useMotionValue(0), still = useReducedMotion();
  // On a small screen, bring the order back into view when it changes. The delay lets the new step render first, because it changes the page height.
  const show = (ref) => setTimeout(() => (window.innerWidth <= 900 || ref.current?.getBoundingClientRect().top < 0) && ref.current?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }), 80);

  // Buttons come and go between steps; keep keyboard focus on the next thing to press.
  useEffect(() => { if (moved.current) (step === 3 ? slideRef : goRef).current?.focus({ preventScroll: true }); moved.current = step > 0; }, [step]);

  useEffect(() => {
    let live = true; const pq = workerPq();
    setDemo(null); setFail(''); setStep(0); setLog([]); setTried({}); setVerdict(null); setSettled(true); setAttack('drain'); setBusy(''); setFunds({ safe: FUNDS, thief: 0n, supplier: 0n }); setOrder({ id: n.current++, to: 'thief', amount: FUNDS });
    ready.current = createDemo(contracts, pq).then((d) => { if (live) setDemo(d); return d; }); ready.current.catch(() => live && setFail('connect'));
    return () => { live = false; pq.stop(); };
  }, [run]);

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
    const amount = kind === 'guard' ? 0n : funds.thief ? FUNDS : funds.safe;
    const o = { id: n.current++, to: amount ? 'thief' : 'change', amount, attack: kind, signed: true };
    setVerdict(null); setSettled(false); setOrder(o); show(stage);
    const r = await act('steal', async () => { const x = await inked(ready.current.then((d) => d.steal(kind))); note({ kind }, x); await land(o, x); return x; });
    setSettled(true);
    if (!r) return setOrder({ ...o, signed: false });
    if (step === 0 && r.ok) setStep(1);
    if (step === 2) { setTried((x) => ({ ...x, [kind]: !r.ok })); setVerdict({ kind, ok: r.ok }); }
  }
  async function turnOn() {
    show(stage);
    const r = await act('on', () => demo.turnOn());
    if (!r) return;
    note({ kind: 'on' }, r);
    if (!r.ok) return setFail('call');
    setFunds(r.balances); setOrder({ id: n.current++, to: 'thief', amount: FUNDS }); setStep(2);
  }
  function askPay(i) { pen.set(0); setOrder({ id: n.current++, to: 'supplier', amount: PAY[i], signed: true }); setStep(i ? 5 : 3); show(stage); }
  async function pay(i, key) {
    if (i) show(stage);
    const o = { ...order, counter: true, traced: !i };
    const r = await act(key === 'paper' ? 'paper' : 'pay', async () => {
      const x = await demo.pay(PAY[i], key); note({ kind: key, ms: x.signMs, bytes: x.signatureBytes }, x);
      if (!x.ok) return x;
      if (i && !still) { setOrder(o); await new Promise((next) => setTimeout(next, 700)); } // the ink first, then the stamp
      await land(o, x); return x;
    });
    if (!r) return setOrder((x) => ({ ...x, id: n.current++ }));
    if (!r.ok) return setFail('call');
    setStep(i ? 6 : 4);
  }

  const s = t.steps[step], on = step >= 2;
  const primary = [() => steal('drain'), turnOn, () => (tried.drain || tried.signed || tried.guard ? askPay(0) : steal('drain')), null, () => askPay(1), () => pay(1, 'paper'), () => document.getElementById('check').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' })][step];
  const shown = order.attack && !order.amount ? { ...order, label: t.attacks[order.attack] } : order;
  const logName = (x) => (typeof t.logNames[x.kind] === 'function' ? t.logNames[x.kind](x.ms, x.bytes.toLocaleString('en-US')) : t.logNames[x.kind]);
  const headline = step === 2 && verdict ? (verdict.ok ? t.accepted : t.heldTitle[verdict.kind]) : s.t;
  const beaten = Object.keys(tried).length > 0, off = (!demo && step > 0) || !!busy || !settled, hand = step < 2 ? 'keys' : step === 2 ? 'attacks' : 'phone', tap = (fn) => () => !off && fn();

  return (
    <section id="demo" className="band demo">
      <div className="intro"><h1><span>{t.h1[0]}</span> <span>{t.h1[1]} <span className="under-pen">{t.h1[2]}<svg viewBox="0 0 240 16" preserveAspectRatio="none" aria-hidden="true"><motion.path d="M4 10C40 4 78 3 118 6s78 5 118-2" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke" initial={still ? false : { pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.6, delay: 0.35, ease: [0.77, 0, 0.175, 1], opacity: { duration: 0.01, delay: 0.35 } }} /></svg></span></span></h1><p>{t.lead}</p><p className="note">{t.simShort}</p></div>
      <div className="stage" ref={stage}>
        <Order t={t} demo={demo} order={shown} on={on} funds={funds} pen={step === 3 ? pen : null} />
        <Hand id={hand}>{hand === 'keys' ? <Keys t={t} owners={demo?.owners} /> : hand === 'attacks' ? <Attacks t={t} kinds={KINDS} chosen={attack} tried={tried} off={off} onPick={(k) => { setAttack(k); steal(k); }} />
          : <Phone t={t} demo={demo} view={VIEWS[step]} amount={PAY[0]} busy={!!busy} onApprove={() => pay(0, 'phone')} buttonRef={slideRef} pen={pen} />}</Hand>
        <div className="guide">
          <div className="say" aria-live="polite">
            <AnimatePresence mode="popLayout" initial={false}><motion.div key={`${step}${verdict?.kind || ''}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}><h2>{headline}</h2><p>{step === 2 && verdict && !verdict.ok ? t.held[verdict.kind] : s.d}</p></motion.div></AnimatePresence>
            {fail && <p className="oops" role="alert">{fail === 'connect' ? <>{t.connectFail} <button type="button" onClick={() => setRun((x) => x + 1)}>{t.retry}</button></> : t.failed}</p>}
          </div>
          <div className="press">
            {primary && <button type="button" ref={goRef} className="go" aria-disabled={off} onClick={tap(primary)}>{busy ? (demo ? t.busy[busy] : t.preparing) : step === 2 && beaten ? t.toPay : s.b}</button>}
            {step > 0 && <p className="fine">{live.payer && step === 6 && <a href="live.html">{t.real}</a>}<button type="button" aria-disabled={off} onClick={tap(() => setRun((x) => x + 1))}>{t.again}</button></p>}
          </div>
        </div>
      </div>
      {demo && <div className="answers"><h3>{t.log}</h3><div>
        {log.length > 0 && <ul>{log.map((x) => <motion.li key={x.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}><b className={x.ok ? 'yes' : 'no'}>{x.ok ? t.answers.ok : t.answers.no}</b><span>{logName(x.name)}{x.reason && <code>{x.reason}</code>}</span><i>{x.gas.toLocaleString('en-US')} {t.gas}</i></motion.li>)}</ul>}
        <p className="fine">{t.sim(demo.block.toLocaleString('en-US'), live.core)}</p></div></div>}
    </section>
  );
}

// ------------------------------------------------------------------ proof
/** The same paper as above: what was paid is torn off, what was refused still hangs on its Safe. */
function Proof({ t: all }) {
  const t = all.proof;
  return (
    <section id="proof" className="band proof">
      <h2>{t.h}</h2><p className="sub">{t.d}</p>
      <ul>{PROOF.map(([k, tx, fee]) => { const [what, word, how] = t.items[k], no = k === 'theft'; return (
        <li key={k} className={no ? 'no' : ''}><a href={TX + tx} target="_blank" rel="noreferrer">
          <span className="p-stub">{t.fee(fee)}</span>
          <span className="p-face"><strong>{what}</strong>{no && <span className="p-lines" aria-hidden="true">{[0, 1].map((i) => <svg key={i} viewBox="0 0 126 46"><path d={SIGNS[i]} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>)}<i /></span>}
            <span className="p-word"><b>{word}</b><em>{how}</em></span><u>{t.see}</u></span></a></li>); })}</ul>
      <div className="acts">{live.payer && <a className="go" href="live.html">{t.real}</a>}<a className={live.payer ? 'quiet' : 'go'} href={`app.html#/${PROTECTED}/history`}>{t.open}</a><a className="quiet" href={`https://repo.sourcify.dev/196/${live.core}`} target="_blank" rel="noreferrer">{t.source}</a><a className="quiet" href={REPO} target="_blank" rel="noreferrer">{t.repo}</a></div><p className="fine self">{t.self[0]} <code>npm run verify</code>{t.self[1]}</p>
    </section>
  );
}

// ------------------------------------------------------------------ how it works: the bottom of the same order, close up
function How({ t: all }) {
  const t = all.how, Ink = ({ i }) => <svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[i]} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  return (
    <section id="how" className="band how"><h2>{t.h}</h2>
      <div className="close-up">
        {t.items.map(([h, d], i) => <div key={h} className={`part p${i}`}>
          <div className="on-paper" aria-hidden="true">{i === 0 ? [0, 1].map((k) => <div key={k} className="o-line"><div className="ink"><Ink i={k} /></div><span>{all.key(k + 1)}</span></div>) : i === 1 ? <div className="o-line third"><div className="ink"><Ink i={2} /></div><span>{all.counter}</span></div> : <div className="note-slip"><b>{t.paper}</b><span>SLH-DSA</span></div>}</div>
          <div className="part-note"><h3>{h}</h3><p>{d}</p></div></div>)}
      </div>
      <table><thead><tr>{t.head.map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead><tbody>{t.keys.map((r) => <tr key={r[0]}>{r.map((x, i) => (i ? <td key={i} data-l={t.head[i]}>{x}</td> : <th key={i} scope="row">{x}</th>))}</tr>)}</tbody></table>
    </section>
  );
}

function Plans({ t: all }) {
  const t = all.plans;
  return <section id="plans" className="band plans"><h2>{t.h}</h2><p className="sub">{t.d}</p><ul className="tariff">{t.items.map(([name, price, per, who, list, now]) => <li key={name}><div><h3>{name}</h3><span className={now ? 'tag-now' : 'tag-soon'}>{now ? t.now : t.soon}</span></div><div><p>{who}</p><ul>{list.map((x) => <li key={x}>{x}</li>)}</ul></div><strong>{price}{per && <small>{per}</small>}</strong></li>)}</ul></section>;
}

// ------------------------------------------------------------------ check
function Check({ t: all }) {
  const t = all.check, [value, setValue] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [r, setR] = useState(null), turn = useRef(0);
  async function go(raw) {
    const a = raw.trim(); setErr(''); setR(null);
    if (!isAddress(a, { strict: false })) return setErr('bad');
    const mine = ++turn.current; setBusy(true);
    try { const x = await checkSafe(getAddress(a.toLowerCase())); if (mine === turn.current) x ? setR(x) : setErr('not'); } catch { if (mine === turn.current) setErr('net'); } finally { if (mine === turn.current) setBusy(false); }
  }
  const amount = (v, d) => (Number(v) / 10 ** d).toLocaleString('en-US', { maximumFractionDigits: 4 });
  const why = r && [r.modules.length && 'modules', r.guard && 'guard', !r.tested && 'version'].filter(Boolean);
  return (
    <section id="check" className="band check">
      <div className="last">
        <div className="ask-safe"><h2>{t.h}</h2><p>{t.d}</p>
          <form onSubmit={(e) => { e.preventDefault(); go(value); }}><label htmlFor="safe">{t.label}</label><div className="written"><input id="safe" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0x…" autoComplete="off" autoCapitalize="off" spellCheck="false" aria-invalid={err === 'bad'} aria-describedby="safe-err" /><button className="go dark" disabled={busy}>{busy ? t.busy : t.b}</button></div></form>
          <p id="safe-err" className="oops" role="alert">{err && t[err]}</p>
          <p className="tries">{[[t.exOn, PROTECTED], [t.ex, EXAMPLE]].map(([label, a]) => <button type="button" key={a} disabled={busy} onClick={() => { setValue(a); go(a); }}>{label}</button>)}</p></div>
        <div className="answer" aria-live="polite"><AnimatePresence mode="wait" initial={false}>{r ? <motion.div key={r.address} className="doc" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
          <h3>{r.isProtected ? t.on : r.ours ? t.half : r.guard ? t.guarded : r.ordinary >= r.threshold ? t.risk(r.threshold) : r.upgraded ? t.switched : t.mixed}</h3><p>{r.isProtected ? t.onD : r.ours ? t.halfD : r.guard ? t.guardedD(r.threshold) : r.ordinary >= r.threshold ? t.riskD(r.threshold, r.ordinary) : r.upgraded ? t.switchedD(r.threshold, r.ordinary, r.upgraded, r.owners.length - r.ordinary - r.upgraded) : t.mixedD(r.threshold, r.ordinary)}</p>
          <dl><dt>{t.rows.owners}</dt><dd>{t.needs(r.threshold, r.owners.length)}</dd>{r.upgraded > 0 && <><dt>{t.rows.upgraded}</dt><dd>{t.upgraded(r.upgraded)}</dd></>}<dt>{t.rows.version}</dt><dd>{r.version}, {r.tested ? t.tested : t.untested}</dd><dt>{t.rows.modules}</dt><dd>{r.modules.length ? r.modules.map(short).join(', ') : t.none}</dd><dt>{t.rows.guard}</dt><dd>{r.guard ? short(r.guard) : t.none}</dd><dt>{t.rows.usdt}</dt><dd>{amount(r.usdt, 6)}</dd><dt>{t.rows.okb}</dt><dd>{amount(r.okb, 18)}</dd></dl>
          {!r.ours && <div className={`fit ${why.length ? 'no' : 'yes'}`}><b>{why.length ? t.blocked : t.ready}</b>{why.map((w) => <span key={w}>{t.why[w]}</span>)}{!why.length && <span>{t.soon}</span>}</div>}
          <div className="doc-acts">{live.core && !r.ours && !why.length && <a className="go dark" href={`app.html#/${r.address}/setup`}>{all.protect}</a>}<a href={MODEL} target="_blank" rel="noreferrer">{all.model}</a><a href={EXPLORER + r.address} target="_blank" rel="noreferrer" className="mono">{short(r.address)}</a></div>
        </motion.div> : <motion.div key="blank" className="blank" exit={{ opacity: 0 }} aria-hidden="true">{[0, 1].map((i) => <div key={i} className="o-line"><div className="ink"><svg viewBox="0 0 126 46"><path d={SIGNS[i]} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg></div><span>{all.key(i + 1)}</span></div>)}<div className="o-line third"><div className="ink"><em>?</em></div><span>{all.counter}</span></div></motion.div>}</AnimatePresence></div>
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
      <header className="band"><a className="logo" href="#demo"><Logo /></a>
        <nav>{t.nav.map(([id, l]) => <a key={id} href={`#${id}`}>{l}</a>)}</nav>{live.core && <a className="app-link" href="app.html">{t.app}</a>}</header>
      <main><Demo t={t} /><Proof t={t} /><How t={t} /><Plans t={t} /><Check t={t} /></main>
      <footer className="band"><p>{t.foot}</p><nav>{t.nav.map(([id, l]) => <a key={id} href={`#${id}`}>{l}</a>)}<a href={MODEL} target="_blank" rel="noreferrer">{t.model}</a><a href={REPO} target="_blank" rel="noreferrer">{t.proof.repo}</a><a href="app.html">{t.app}</a></nav></footer>
    </MotionConfig>
  );
}
