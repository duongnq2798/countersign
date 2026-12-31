import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useMotionValue } from 'motion/react';
import { renderSVG } from 'uqr';
import { formatEther } from 'viem';
import { LOAN, THEFTS } from '../../../core/live.js';
import { REFUSED, SAMPLE } from '../app/sample.js';
import { EXPLORER, net, rpc } from '../app/net.js';
import { short } from '../chain.js';
import { SIGNS, Slide, Tick, inked } from '../parts.jsx';
import { Attacks, Hand as Held, Keys, Order, Phone, TEAR, workerPq } from '../show.jsx';
import { text as common } from '../text.js';
import { Slow, makeRun, openTicket, readTicket } from './engine.js';
import { text as own } from './text.js';

const GITHUB = 'https://github.com/duongnq2798/countersign', okb = formatEther;
const Okb = ({ value }) => <span className="num">{okb(value)}</span>;
const Logo = () => <><svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" /></svg>Countersign</>;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One question to our server. Its answer is a word from `err` or `closed`, never text to show as it is. */
async function ask(body) {
  let r, d;
  try { r = await fetch(`/api/live${net.dev ? `?dev=${encodeURIComponent(net.rpc)}` : ''}`, { ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), signal: AbortSignal.timeout(30000) }); d = await r.json(); } catch { throw new Error('net'); }
  if (!r.ok) throw new Error(typeof d?.error === 'string' ? d.error : 'net');
  return d;
}
const wordFor = (e) => (e instanceof Slow ? 'slow' : e.message);
const t = { ...common, ...own };

function Desk() {
  const [door, setDoor] = useState(null), [run, setRun] = useState(null), [step, setStep] = useState('start'), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const [kind, setKind] = useState('drain'), [theft, setTheft] = useState(null), [log, setLog] = useState([]), [left, setLeft] = useState(0n); const [tried, setTried] = useState({}), pen = useMotionValue(0), [real, setReal] = useState(false);
  const [order, setOrder] = useState({ id: 0, to: 'thief', amount: LOAN }), n = useRef(1), pq = useRef(null), stage = useRef(null), paid = useRef(false), goRef = useRef(null), slideRef = useRef(null), moved = useRef(false);
  const show = (ref) => setTimeout(() => (window.innerWidth <= 900 || ref.current?.getBoundingClientRect().top < 0) && ref.current?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }), 80);
  const look = useCallback(() => { setDoor(null); ask().then(setDoor, () => setDoor({ ready: false, why: 'net' })); }, []);
  useEffect(() => { look(); return () => pq.current?.stop(); }, [look]);
  useEffect(() => { if (moved.current) (step === 'pay' ? slideRef : goRef).current?.focus({ preventScroll: true }); moved.current = step !== 'start'; }, [step]);

  const act = async (name, work) => {
    if (busy) return; setBusy(name); setErr('');
    try { return await work(); } catch (e) { console.warn(e); const w = wordFor(e); if (['off', 'empty', 'busy', 'price'].includes(w) && step === 'start') setDoor({ ready: false, why: w }); else setErr(t.err[w] ? w : t.closed[w] ? w : 'net'); return null; } finally { setBusy(''); }
  };
  const last = useRef(order); last.current = order;
  const note = (name, r) => setLog((l) => [{ name, ...r }, ...l]);

  const open = () => act('open', async () => {
    show(stage);
    let mine = run;
    if (!mine) { pq.current?.stop(); pq.current = workerPq(); mine = await makeRun({ rpc, ask, pq: pq.current, core: net.core, handler: net.handler, payer: door.payer }); setRun(mine); }
    const r = await mine.open(); if (r.tx) note('open', r); setLeft(r.left); setOrder({ id: n.current++, to: 'thief', amount: LOAN }); setStep('rob');
  });
  /** The stamp first. Then, if it was paid, the order tears off and the money goes with it. */
  const land = async (o, r) => { setOrder({ ...o, stamp: r.ok ? 'paid' : 'refused' }); if (r.ok && o.amount) { await new Promise((next) => setTimeout(next, calm() ? 0 : TEAR)); setOrder({ ...o, stamp: 'paid', torn: true }); } setLeft(r.left); };
  const steal = (k) => {
    if (busy) return;
    const o = { id: n.current++, to: k === 'drain' ? 'thief' : 'change', amount: k === 'drain' ? LOAN : 0n, attack: k, signed: true, ...(k !== 'drain' && { label: t.attacks[k] }) };
    setKind(k); setTheft(null); setOrder(o); show(stage);
    act('steal', async () => { const r = await inked(run.steal(k)); note(k, r); await land(o, r); setTheft(r); setTried((x) => ({ ...x, [k]: !r.ok })); if (r.ok) setStep('broken'); return true; }).then((ok) => ok || setOrder({ ...o, signed: false }));
  };
  const askPay = () => { setTheft(null); pen.set(0); setOrder({ id: n.current++, to: 'supplier', amount: LOAN, signed: true }); setStep('pay'); show(stage); };
  const finish = useCallback((r) => {
    if (paid.current) return; paid.current = true;
    if (r.tx) note('pay', r); setErr(''); setStep('paid'); land({ ...last.current, counter: true, traced: pen.get() > 0.9 }, r);
  }, []);
  const approve = () => act('pay', async () => finish(await run.approve()));
  // Whoever approves it, here or on a real phone, the chain says when it is done.
  useEffect(() => {
    if (step !== 'pay') return; let on = true;
    (async () => { while (on) { await new Promise((r) => setTimeout(r, 2500)); const r = on && !busy && (await run.approved().catch(() => null)); if (on && r) return finish(r); } })();
    return () => { on = false; };
  }, [step, run, busy, finish]);
  const restart = () => { pq.current?.stop(); pq.current = null; paid.current = false; setRun(null); setStep('start'); setTheft(null); setLog([]); setErr(''); setReal(false); setTried({}); setLeft(0n); setKind('drain'); setOrder({ id: n.current++, to: 'thief', amount: LOAN }); look(); show(stage); };

  const qr = useMemo(() => (real && run ? renderSVG(`${location.origin}${location.pathname}${location.search}#a=${run.ticket()}`, { border: 3 }) : ''), [real, run]);
  const s = t.steps[step], held = step === 'rob' && theft, live = step !== 'start', off = !!busy, tap = (fn) => () => !off && fn();
  const main = { start: door?.ready ? open : null, rob: theft ? askPay : () => steal(kind), broken: () => window.open(`${GITHUB}/issues`, '_blank', 'noreferrer'), paid: () => { location.href = 'app.html'; } }[step];
  const fees = log.reduce((a, x) => a + x.fee, 0n), hand = step === 'pay' && real ? 'scan' : step === 'pay' || step === 'paid' ? 'phone' : step === 'rob' ? 'attacks' : 'keys';
  const label = busy ? t.busy[busy] : step === 'start' && !door ? t.busy.check : theft && step === 'rob' ? t.next : s.b, people = run && { safe: run.safe, thief: run.thief, supplier: run.payer };
  const funds = { safe: left, thief: step === 'broken' && kind === 'drain' ? LOAN : 0n, supplier: order.torn && order.to === 'supplier' ? LOAN : 0n };

  return (
    <div className="live-page">
      <header className="band"><a className="logo" href="./"><Logo /></a><a className="back" href="./">{t.back}</a></header>
      <main><section className="band demo">
        <div className="intro"><h1><span>{t.h1[0]}</span> <span>{t.h1[1]}</span></h1><p>{t.lead}</p><p className="note">{t.mainnet}</p></div>
        <div className="stage" ref={stage}>
          <Order t={t} demo={people} order={order} on={live} funds={funds} pen={step === 'pay' ? pen : null} money={Okb} unit="OKB" />
          <Held id={hand}>{hand === 'scan' ? <div className="scan"><h3>{t.scan.h}</h3><div className="qr" dangerouslySetInnerHTML={{ __html: qr }} /><p>{t.scan.d}</p><p className="wait"><i />{t.scan.wait}</p><p>{t.scan.note}</p></div>
            : hand === 'phone' ? <Phone t={{ ...t, busy: { pay: t.busy.pay } }} demo={people} view={step === 'pay' ? 'request' : 'approved'} amount={LOAN} busy={off} onApprove={approve} buttonRef={slideRef} pen={pen} money={Okb} unit="OKB" />
              : hand === 'attacks' ? <Attacks t={t} kinds={THEFTS} chosen={kind} tried={tried} off={off} onPick={steal} /> : <Keys t={run ? t : { ...t, stolen: t.soonKeys }} owners={run?.owners} />}</Held>
          <div className="guide">
            <div className="say" aria-live="polite">
              <AnimatePresence mode="popLayout" initial={false}><motion.div key={`${step}${held ? kind : ''}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
                <h2>{held ? t.steps.held.t : s.t}</h2><p>{held ? t.why[kind] : s.d}</p>
                {held && <p className="why-code">{theft.reason ? <>{t.code}: <code>{theft.reason}</code></> : t.noCode}</p>}
              </motion.div></AnimatePresence>
              {err && <p className="oops" role="alert">{t.err[err] || t.closed[err]}</p>}
            </div>
            {step === 'start' && door && !door.ready ? <div className="shut" role="status"><b>{t.closed[door.why] || t.closed.net}</b><p>{t.closed.then}</p><div className="acts">
              <a className="go" href={`${EXPLORER}tx/${REFUSED[SAMPLE][0].tx}`} target="_blank" rel="noreferrer">{t.closed.proof}</a><a className="quiet" href="./#demo">{t.closed.sim}</a><button type="button" className="quiet" onClick={look}>{t.retry}</button></div></div>
              : <div className="press">
                {step !== 'pay' && <button type="button" ref={goRef} className="go" aria-disabled={off || !main} onClick={tap(() => main?.())}>{label}</button>}
                {step === 'pay' && <button type="button" className="go second" aria-disabled={off} onClick={tap(() => setReal(!real))}>{real ? t.here : t.own}</button>}
                {live && <p className="fine"><button type="button" aria-disabled={off} onClick={tap(restart)}>{t.again}</button></p>}
              </div>}
          </div>
        </div>
        {log.length > 0 && <div className="answers"><h3>{t.log}</h3><div>
          <ul className="txs">{log.map((x) => <motion.li key={x.tx} className={x.ok ? '' : 'no'} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}><a href={`${EXPLORER}tx/${x.tx}`} target="_blank" rel="noreferrer"><b>{t.names[x.name]}</b><u>{t.open}</u><span>{x.ok ? t.done : t.failed}{x.ms ? `. ${t.phoneLog(x.bytes.toLocaleString('en-US'), x.ms)}` : ''}</span><i>{okb(x.fee / 10n ** 10n * 10n ** 10n)} OKB</i></a></motion.li>)}</ul>
          {run && live && <dl className="facts"><dt>{t.safe}</dt><dd><a className="mono" href={`${EXPLORER}address/${run.safe}`} target="_blank" rel="noreferrer">{run.safe}</a></dd><dt>{t.payer}</dt><dd><a className="mono" href={`${EXPLORER}address/${run.payer}`} target="_blank" rel="noreferrer">{run.payer}</a></dd></dl>}
          <p className="fine">{fees > 0n && <>{t.total(okb(fees / 10n ** 10n * 10n ** 10n))}. </>}{t.honest}</p></div></div>}
      </section></main>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ on the visitor's phone
function Hand({ code }) {
  const p = t.phonePage, [job, setJob] = useState(null), [state, setState] = useState('load'), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [tx, setTx] = useState(null), [turn, setTurn] = useState(0);
  useEffect(() => {
    const ticket = readTicket(code); if (!ticket) return setState('bad');
    let on = true; const pq = workerPq(); setErr('');
    (async () => { const j = await openTicket({ rpc, ask, pq, core: net.core }, ticket), done = await j.done(); if (on) { setJob(j); setState(done ? 'already' : 'ask'); } })().catch((e) => { console.warn(e); if (on) setErr('net'); });
    return () => { on = false; pq.stop(); };
  }, [code, turn]);
  const go = async () => { setBusy(true); setErr(''); try { const r = await job.approve(); setTx(r.tx); setState('done'); } catch (e) { console.warn(e); const w = wordFor(e); if (w === 'done' || (await job.done().catch(() => false))) setState('already'); else setErr(t.err[w] || t.closed[w] ? w : 'net'); } finally { setBusy(false); } };
  return (
    <main className="real-phone"><p className="logo"><Logo /></p><div className="card">
      {state === 'ask' ? <><h3>{p.h}</h3><p className="intro-line">{p.d}</p><div className="ask"><Okb value={job.amount} /> <i>OKB</i></div>
        <dl><dt>{t.phone.to}</dt><dd>{t.supplier}<br /><span className="mono">{job.payer}</span></dd><dt>{p.from}</dt><dd><span className="mono">{job.safe}</span></dd></dl><p className="match">{t.phone.match}</p>{err && <p className="oops" role="alert">{t.err[err] || t.closed[err]}</p>}
        <Slide label={busy ? t.busy.pay : t.phone.slide} tapLabel={t.phone.tap} onDone={go} disabled={busy} /></>
        : <div className="center" aria-live="polite">{(state === 'done' || state === 'already') && <Tick />}<h3>{p[state]}</h3>{tx && <a href={`${EXPLORER}tx/${tx}`} target="_blank" rel="noreferrer">{p.see}</a>}{err && <p className="oops" role="alert">{t.err[err]} <button type="button" onClick={() => setTurn(turn + 1)}>{t.retry}</button></p>}</div>}
    </div></main>
  );
}

export default function Live() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => { const h = () => setHash(location.hash); addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, []);
  return <MotionConfig reducedMotion="user">{hash.startsWith('#a=') ? <Hand code={hash.slice(3)} /> : <Desk />}</MotionConfig>;
}
