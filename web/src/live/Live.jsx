import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { renderSVG } from 'uqr';
import { formatEther } from 'viem';
import { LOAN, THEFTS } from '../../../core/live.js';
import { REFUSED, SAMPLE } from '../app/sample.js';
import { EXPLORER, net, rpc } from '../app/net.js';
import { short } from '../chain.js';
import { SIGNS, Slide, Tick } from '../parts.jsx';
import { Cheque, Phone, workerPq } from '../show.jsx';
import { text as common } from '../text.js';
import { Slow, makeRun, openTicket, readTicket } from './engine.js';
import { text as own } from './text.js';

const GITHUB = 'https://github.com/duongnq2798/countersign', okb = formatEther;
const Okb = ({ value }) => <span className="num">{okb(value)}</span>;
const Logo = () => <><svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /></svg>Countersign</>;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One question to our server. Its answer is a word from `err` or `closed`, never text to show as it is. */
async function ask(body) {
  let r, d;
  try { r = await fetch(`/api/live${net.dev ? `?dev=${encodeURIComponent(net.rpc)}` : ''}`, { ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), signal: AbortSignal.timeout(30000) }); d = await r.json(); } catch { throw new Error('net'); }
  if (!r.ok) throw new Error(typeof d?.error === 'string' ? d.error : 'net');
  return d;
}
const wordFor = (e) => (e instanceof Slow ? 'slow' : e.message);
const t = { ...common, ...own, phone: { ...common.phone, blocked: own.blocked } };

function Desk() {
  const [door, setDoor] = useState(null), [run, setRun] = useState(null), [step, setStep] = useState('start'), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const [kind, setKind] = useState('drain'), [theft, setTheft] = useState(null), [log, setLog] = useState([]), [left, setLeft] = useState(0n), [full, setFull] = useState(false), [real, setReal] = useState(false);
  const [order, setOrder] = useState({ id: 0, to: 'thief', amount: LOAN }), n = useRef(1), pq = useRef(null), stage = useRef(null), device = useRef(null), paid = useRef(false), goRef = useRef(null), slideRef = useRef(null), moved = useRef(false);
  const show = (ref) => setTimeout(() => (window.innerWidth <= 760 || ref.current?.getBoundingClientRect().top < 0) && ref.current?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }), 80);
  const look = useCallback(() => { setDoor(null); ask().then(setDoor, () => setDoor({ ready: false, why: 'net' })); }, []);
  useEffect(() => { look(); return () => pq.current?.stop(); }, [look]);
  useEffect(() => { if (moved.current) (step === 'pay' ? slideRef : goRef).current?.focus({ preventScroll: true }); moved.current = step !== 'start'; }, [step]);

  const act = async (name, work) => {
    if (busy) return; setBusy(name); setErr('');
    try { return await work(); } catch (e) { console.warn(e); const w = wordFor(e); if (['off', 'empty', 'busy', 'price'].includes(w) && step === 'start') setDoor({ ready: false, why: w }); else setErr(t.err[w] ? w : t.closed[w] ? w : 'net'); return null; } finally { setBusy(''); }
  };
  const note = (name, r) => setLog((l) => [{ name, ...r }, ...l]);

  const open = () => act('open', async () => {
    show(stage);
    let mine = run;
    if (!mine) { pq.current?.stop(); pq.current = workerPq(); mine = await makeRun({ rpc, ask, pq: pq.current, core: net.core, handler: net.handler, payer: door.payer }); setRun(mine); }
    const r = await mine.open(); if (r.tx) note('open', r); setLeft(r.left); setOrder({ id: n.current++, to: 'thief', amount: LOAN }); setStep('rob');
  });
  const steal = (k) => {
    if (busy) return;
    const o = { id: n.current++, to: k === 'drain' ? 'thief' : 'change', amount: k === 'drain' ? LOAN : 0n, attack: k, signed: true, ...(k !== 'drain' && { label: t.attacks[k] }) };
    setKind(k); setTheft(null); setOrder(o); show(stage);
    act('steal', async () => { const r = await run.steal(k); note(k, r); setTheft(r); setLeft(r.left); setOrder({ ...o, stamp: r.ok ? 'paid' : 'refused' }); if (r.ok) setStep('broken'); return true; }).then((ok) => ok || setOrder({ ...o, signed: false }));
  };
  const askPay = () => { setTheft(null); setOrder({ id: n.current++, to: 'supplier', amount: LOAN, signed: true }); setStep('pay'); show(device); };
  const finish = useCallback((r) => {
    if (paid.current) return; paid.current = true;
    if (r.tx) note('pay', r); setLeft(r.left); setOrder((o) => ({ ...o, counter: true, stamp: 'paid' })); setErr(''); setStep('paid'); setTimeout(() => show(stage), 900);
  }, []);
  const approve = () => act('pay', async () => finish(await run.approve()));
  // Whoever approves it, here or on a real phone, the chain says when it is done.
  useEffect(() => {
    if (step !== 'pay') return; let on = true;
    (async () => { while (on) { await new Promise((r) => setTimeout(r, 2500)); const r = on && !busy && (await run.approved().catch(() => null)); if (on && r) return finish(r); } })();
    return () => { on = false; };
  }, [step, run, busy, finish]);
  const restart = () => { pq.current?.stop(); pq.current = null; paid.current = false; setRun(null); setStep('start'); setTheft(null); setLog([]); setErr(''); setReal(false); setFull(false); setLeft(0n); setKind('drain'); setOrder({ id: n.current++, to: 'thief', amount: LOAN }); look(); show(stage); };

  const qr = useMemo(() => (real && run ? renderSVG(`${location.origin}${location.pathname}${location.search}#a=${run.ticket()}`, { border: 3 }) : ''), [real, run]);
  const s = t.steps[step], held = step === 'rob' && theft, live = step !== 'start', off = !!busy, tap = (fn) => () => !off && fn();
  const main = { start: door?.ready ? open : null, rob: theft ? askPay : () => steal(kind), broken: () => window.open(`${GITHUB}/issues`, '_blank', 'noreferrer'), paid: () => { location.href = 'app.html'; } }[step];
  const view = step === 'paid' ? 'approved' : step === 'pay' ? 'request' : held ? 'blocked' : live ? 'idle' : 'off', fees = log.reduce((a, x) => a + x.fee, 0n);
  const label = busy ? t.busy[busy] : step === 'start' && !door ? t.busy.check : theft && step === 'rob' ? t.next : s.b, people = run && { safe: run.safe, thief: run.thief, supplier: run.payer };
  const funds = [['safe', t.inSafe, left], ['thief', t.withThief, step === 'broken' && kind === 'drain' ? LOAN : 0n], ['supplier', t.withSupplier, step === 'paid' ? LOAN : 0n]];

  return (
    <div className="live-page">
      <header className="band"><a className="logo" href="./"><Logo /></a><a className="back" href="./">{t.back}</a></header>
      <main><section className="band demo">
        <div className="intro"><h1>{t.h1}</h1><div><p className="main">X Layer mainnet</p><p>{t.lead} {t.small(okb(LOAN))}</p></div></div>
        <div className="stage" ref={stage}>
          <div className="left">
            <Cheque t={t} demo={people} order={order} on={live} shake={order.id} money={Okb} unit="OKB" />
            <div className="funds">{funds.map(([k, l, v]) => <div key={k} className={`${k} ${v ? 'has' : ''}`}><span>{l}</span><b><Okb value={v} /></b></div>)}</div>
            <div className="guide">
              <div className="say" aria-live="polite">
                <AnimatePresence mode="popLayout" initial={false}><motion.div key={`${step}${held ? kind : ''}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
                  <h2>{held ? t.steps.held.t : s.t}</h2><p>{held ? t.why[kind] : s.d}</p>
                  {held && <p className="why-code">{theft.reason ? <>{t.code}: <code>{theft.reason}</code></> : t.noCode}</p>}
                </motion.div></AnimatePresence>
              </div>
              {step === 'rob' && <div className="chips" role="group" aria-label={t.attackTitle}>{THEFTS.map((k) => <button key={k} type="button" aria-disabled={off} aria-pressed={kind === k} onClick={tap(() => steal(k))}>{t.attacks[k]}</button>)}</div>}
              {step === 'start' && door && !door.ready ? <div className="shut" role="status"><b>{t.closed[door.why] || t.closed.net}</b><p>{t.closed.then}</p><div className="acts">
                <a className="go" href={`${EXPLORER}tx/${REFUSED[SAMPLE][0].tx}`} target="_blank" rel="noreferrer">{t.closed.proof}</a><a className="quiet" href="./#demo">{t.closed.sim}</a><button type="button" className="quiet" onClick={look}>{t.retry}</button></div></div>
                : <div className="acts">
                  {step !== 'pay' && <button type="button" ref={goRef} className="go" aria-disabled={off || !main} onClick={tap(() => main?.())}>{label}</button>}
                  {step === 'pay' && <button type="button" className="quiet own" aria-disabled={off} onClick={tap(() => { setReal(!real); show(device); })}>{real ? t.here : t.own}</button>}
                  {live && <button type="button" className="quiet" aria-disabled={off} onClick={tap(restart)}>{t.again}</button>}
                </div>}
              {err && <p className="oops" role="alert">{t.err[err] || t.closed[err]}</p>}
            </div>
          </div>
          <div ref={device} className="device-wrap">
            {step === 'pay' && real ? <div className="scan"><h3>{t.scan.h}</h3><div className="qr" dangerouslySetInnerHTML={{ __html: qr }} /><p>{t.scan.d}</p><p className="wait"><i />{t.scan.wait}</p><p>{t.scan.note}</p></div>
              : <>{step === 'pay' && <p className="as-owner">{t.asOwner}</p>}<Phone t={{ ...t, busy: { pay: t.busy.pay } }} demo={people} view={view} amount={LOAN} busy={off} onApprove={approve} buttonRef={slideRef} money={Okb} unit="OKB" /></>}
          </div>
        </div>
        <div className="under">
          <div className="loot">{run && live ? <><p>{step === 'pay' || step === 'paid' ? t.stillStolen : t.stolen}</p>{run.owners.map((o) => <code key={o.address}>{full ? o.key : `${o.key.slice(0, 14)}…${o.key.slice(-6)}`}</code>)}<p className="fine"><button type="button" aria-expanded={full} onClick={() => setFull(!full)}>{full ? t.hide : t.show}</button> {t.demoKeys}</p></> : <p className="fine">{t.honest}</p>}</div>
          <div className="log"><p>{t.log}</p>
            {log.length ? <ul className="txs">{log.map((x) => <motion.li key={x.tx} className={x.ok ? '' : 'no'} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}><a href={`${EXPLORER}tx/${x.tx}`} target="_blank" rel="noreferrer"><b>{t.names[x.name]}</b><u>{t.open}</u><span>{x.ok ? t.done : t.failed}{x.ms ? `. ${t.phoneLog(x.bytes.toLocaleString('en-US'), x.ms)}` : ''}</span><i>{okb(x.fee / 10n ** 10n * 10n ** 10n)} OKB</i></a></motion.li>)}</ul> : <p className="fine">{t.logEmpty}</p>}
            {run && live && <dl className="facts"><dt>{t.safe}</dt><dd><a className="mono" href={`${EXPLORER}address/${run.safe}`} target="_blank" rel="noreferrer">{run.safe}</a></dd><dt>{t.payer}</dt><dd><a className="mono" href={`${EXPLORER}address/${run.payer}`} target="_blank" rel="noreferrer">{run.payer}</a></dd></dl>}
            {fees > 0n && <p className="fine">{t.total(okb(fees / 10n ** 10n * 10n ** 10n))}</p>}{run && live && <p className="fine">{t.honest}</p>}</div>
        </div>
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
