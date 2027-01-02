import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useMotionValue } from 'motion/react';
import { renderSVG } from 'uqr';
import { LOAN, SESSION, THEFTS } from '../../core/live.js';
import { REFUSED, SAMPLE } from '../console/sample.js';
import { EXPLORER, net, rpc } from '../console/net.js';
import { short } from '../chain.js';
import { Foot, Head } from '../frame.jsx';
import { REPO } from '../links.js';
import { inked, once } from '../parts.jsx';
import { Attacks, Hand as Held, Keys, Order, Phone, TEAR, show, useMedia, workerPq } from '../show.jsx';
import { locked, makeFar, makeRun, newCode, readCode } from './engine.js';
import { desk, lastRun, madeHere, remember, resultPath, shown } from './keep.js';
import { Lock, Ticket } from './Lock.jsx';
import { Copy, Keep, Okb, ask, calm, devOnly, often, okb, say, t, wordFor } from './site.jsx';

const START = { to: 'thief', amount: LOAN }, PAY = { to: 'supplier', amount: LOAN, signed: true };
const theftOrder = (k) => ({ to: k === 'drain' ? 'thief' : 'change', amount: k === 'drain' ? LOAN : 0n, attack: k, signed: true, ...(k !== 'drain' && { label: t.attacks[k] }) });
/** Two thefts of one Safe differ only in kind. `race`: Safe says GS026 when the payment ran first and used up the number that the owners signed. */
const isTheft = (x) => THEFTS.includes(x.name), race = (x) => x.ok === false && x.reason === 'GS026', height = (x) => (x.block ? Number(x.block) : Infinity);
/** A phone and its signature, in the pen strokes of the order. */
const Drawn = ({ far }) => <svg className="drawn" viewBox={far ? '31 0 34 60' : '4 0 88 60'} aria-hidden="true">{far ? <path d="M35 5c8-1 18-1 26 0 2 0 3 1 3 3 1 15 1 29 0 44 0 2-1 3-3 3-8 1-18 1-26 0-2 0-3-1-3-3-1-15-1-29 0-44 0-2 1-3 3-3M44 11c3 0 5 0 8 0M38 38c3-9 7-8 5-1s4 5 6-1 5-3 4 1 4 3 6-3" /> : <path d="M9 7c26-1 52-1 78 0 2 0 3 1 3 3 1 13 1 25 0 38 0 2-1 3-3 3-26 1-52 1-78 0-2 0-3-1-3-3-1-13-1-25 0-38 0-2 1-3 3-3M6 16c28-1 56-1 84 0M31 39c5-14 11-13 8-1s7 8 10-2 8-5 7 2 6 5 10-5" />}</svg>;

function Desk() {
  const [door, setDoor] = useState(null), [run, setRun] = useState(null), [step, setStep] = useState('start'), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const [kind, setKind] = useState('drain'), [theft, setTheft] = useState(null), [log, setLog] = useState([]), [left, setLeft] = useState(0n); const [tried, setTried] = useState({}), pen = useMotionValue(0), [mute, setMute] = useState(false), [settled, setSettled] = useState(false), [wish, setWish] = useState(''), [copied, setCopied] = useState(false);
  const n = useRef(1), [order, setOrder] = useState({ id: 0, ...START }), pq = useRef(null), stage = useRef(null), paid = useRef(false), goRef = useRef(null), slideRef = useRef(null), pickRef = useRef(null), headRef = useRef(null), moved = useRef(false), back = useRef(null), since = useRef(0), last = useRef(null);
  const wide = useMedia('(min-width:621px)'), far = !!run?.code, shut = door && !door.ready, pick = step === 'start' && wide && !run && !busy && !shut, made = step !== 'start' && step !== 'scan';
  last.current = { order, run, busy, step, theft };
  const look = useCallback(() => { setDoor(null); ask().then(setDoor, () => setDoor({ ready: false, why: 'net' })); }, []);
  useEffect(() => { look(); return () => pq.current?.stop(); }, [look]);
  // Where there is only waiting to do, the heading gets the focus: the way out must not be under a key that is still held.
  useEffect(() => { if (moved.current) (step === 'pay' && !far ? slideRef : pick ? pickRef : far && (step === 'scan' || step === 'pay') ? headRef : goRef).current?.focus({ preventScroll: true }); }, [step, pick, far]);

  const act = async (name, work) => {
    if (busy) return; setBusy(name); setErr(''); moved.current = true;
    try { return await work(); } catch (e) { console.warn(e); const w = wordFor(e); if (['off', 'empty', 'busy', 'price'].includes(w) && step === 'start') setDoor({ ready: false, why: w }); else setErr(w); return null; } finally { setBusy(''); }
  };
  const put = (o) => setOrder({ id: n.current++, ...o });
  /** Newest first. What is learned later about one of them is added to it. */
  const note = (name, r) => setLog((l) => (l.some((x) => x.tx === r.tx) ? l.map((x) => (x.tx === r.tx ? { ...x, ...r } : x)) : [{ name, ...r }, ...l]).sort((a, b) => height(b) - height(a) || 0));

  // ---- one on this page
  const open = (fresh) => act('open', async () => {
    show(stage);
    let mine = fresh ? null : run;
    if (!mine) { pq.current?.stop(); pq.current = workerPq(); mine = await makeRun({ rpc, ask, pq: pq.current, core: net.core, handler: net.handler, payer: door.payer }); setRun(mine); }
    const r = await mine.open(); if (r.tx) note('open', r); setLeft(r.left); put(START); setStep('rob');
  });
  // ---- the visitor's own phone
  const begin = (code) => { const mine = makeFar({ rpc, ask, core: net.core, code }); setRun(mine); setStep('scan'); shown.set(mine.safe); return mine; };
  const useMine = () => { if (busy || !door?.ready) return; moved.current = true; setErr(''); since.current = Date.now(); begin(newCode(door.payer)); show(stage); };
  // A reload goes on with the same code. Its owner keys are in this tab only.
  useEffect(() => { const d = desk.read(SESSION); if (d && readCode(d.code)) { since.current = d.at; back.current = d; setCopied(!!d.copied); begin(d.code); } }, []);
  useEffect(() => { if (far && ['scan', 'rob', 'pay'].includes(step) && !(step === 'scan' && back.current)) desk.write({ code: run.code, at: since.current, step, log, copied }); }, [far, run, step, log, copied]);
  /** X Layer says the Safe is protected. After a reload this also brings back what had happened before. */
  const arrive = (mine, r) => {
    const d = back.current, old = d?.log || [], before = old.find(isTheft); back.current = null;
    if (!d || d.step === 'scan') since.current = Date.now();
    setLog(old); setTried(Object.fromEntries(old.filter(locked).map((x) => [x.name, true])));
    setRun({ ...mine, key: r.key }); setLeft(r.left); setErr('');
    if (r.paid || d?.step === 'pay') { put(PAY); setStep('pay'); }
    else { setStep('rob'); if (before && locked(before)) { setKind(before.name); setTheft({ ...before, kind: before.name }); put({ ...theftOrder(before.name), stamp: 'refused' }); } else put(START); }
    show(stage);
    if (!old.some((x) => x.name === 'open')) mine.opening().then((o) => o && last.current.run?.safe === mine.safe && note('open', o), () => {});
  };

  /** The stamp first. Then, if it was paid, the order tears off and the money goes with it. */
  const land = async (o, r) => { setOrder({ ...o, stamp: r.ok ? 'paid' : 'refused' }); if (r.ok && o.amount) { await new Promise((next) => setTimeout(next, calm() ? 0 : TEAR)); setOrder({ ...o, stamp: 'paid', torn: true }); } const now = await r.left; if (now !== undefined) setLeft(now); };
  const judge = (k, r) => { if (r.ok) setStep('broken'); else { setTried((x) => ({ ...x, [k]: locked(r) })); setTheft({ ...r, kind: k }); } };
  const steal = (k) => {
    if (busy) return;
    const o = { id: n.current++, ...theftOrder(k) };
    setKind(k); setOrder(o); show(stage);
    act('steal', async () => { const r = await inked(run.steal(k, (tx) => note(k, { tx }))); note(k, r); if (race(r)) throw new Error('race'); await land(o, r); judge(k, r); return true; }).then((ok) => ok || setOrder({ ...o, signed: false }));
  };
  // A theft whose answer did not come: X Layer is asked again, a few times. Until then nothing is said about the lock.
  const unread = run && !busy && log.find((x) => isTheft(x) && (x.ok === undefined || (!x.ok && !x.reason)));
  useEffect(() => {
    if (!unread) return; let tries = 0; const k = unread.name;
    return often(async (alive) => {
      const r = await run.read(k, unread.tx, 4000).catch((e) => { if (tries++ > 8) return null; throw e; }); if (!alive()) return true;
      if (!r || (!r.ok && !r.reason)) return !r || tries++ > 8;
      note(k, r); const now = last.current; if (now.step !== 'rob' || now.busy || (now.theft && now.theft.tx !== r.tx)) return true;
      if (race(r)) { setTheft(null); setErr('race'); put(START); return true; }
      setErr(''); setKind(k); if (!now.theft) await land({ id: n.current++, ...theftOrder(k) }, r); judge(k, r); return true;
    }, 3000);
  }, [unread?.tx, !!busy, run?.safe]);
  const askPay = () => { moved.current = true; setTheft(null); pen.set(0); put(PAY); setStep('pay'); show(stage); };
  const finish = useCallback((r) => {
    if (paid.current) return; paid.current = true; desk.clear();
    // Whoever holds the phone may approve before this page asks for it. Then the payment's own order comes up first.
    const o = last.current.order.to === 'supplier' ? last.current.order : { id: n.current++, ...PAY };
    if (r.tx) note('pay', r); setErr(''); setStep('paid'); land({ ...o, counter: true, traced: pen.get() > 0.9 }, r);
  }, []);
  const approve = () => act('pay', async () => finish(await run.approve()));
  // Whoever opens it or approves it, here or on a real phone, the chain says when it is done.
  useEffect(() => {
    setMute(false);
    if (far && step === 'scan') return often(async (alive) => { const r = await run.ready(); if (r && alive()) arrive(run, r); return !!r; }, 600, setMute);
    if (far && (step === 'rob' || step === 'pay')) return often(async (alive) => {
      if (last.current.busy || !(await run.paid())) return false;
      if (!alive() || last.current.busy) return false;
      // The stamp waits for nothing more. The amount left, the transaction's number and the link come when X Layer has given them.
      finish({ ok: true, tx: null, left: run.left().catch(() => undefined) }); show(stage);
      run.approved().then((r) => { if (last.current.run?.safe !== run.safe) return; if (r?.tx) note('pay', r); setSettled(true); }, () => setSettled(true));
      return true;
    }, step === 'pay' ? 600 : 1500, setMute);
    if (step === 'pay') return often(async (alive) => { const r = !last.current.busy && (await run.approved()); if (r && alive()) finish(r); return !!r; }, 2500);
  }, [step, run, far, finish]);

  const clear = () => { desk.clear(); back.current = null; pq.current?.stop(); pq.current = null; paid.current = false; setRun(null); setStep('start'); setTheft(null); setLog([]); setErr(''); setSettled(false); setTried({}); setLeft(0n); setKind('drain'); setWish(''); setCopied(false); put(START); };
  const restart = () => { moved.current = true; clear(); look(); show(stage); };
  const useThis = () => { const ready = door?.ready; if (run) clear(); if (ready) open(true); else look(); };

  /** A press before our server has answered is kept, not lost. */
  const go = { far: useMine, here: () => open() }, choose = (k) => { if (busy || (door && !door.ready)) return; if (door) go[k](); else setWish(k); };
  useEffect(() => { if (!door || !wish) return; setWish(''); if (door.ready) go[wish](); }, [door, wish]);

  const link = far ? `${location.origin}${location.pathname}${devOnly()}#p=${run.code}` : '', qr = useMemo(() => (step === 'scan' && link ? renderSVG(link, { border: 2, ecc: 'M' }) : ''), [step, link]);
  const here = madeHere.is(run?.safe), elsewhere = here || copied, w = elsewhere ? t.tabWait : t.wait, base = t.steps[step], s = pick ? { ...base, t: t.pick.t, d: t.pick.d } : far ? { ...base, ...(step === 'rob' && elsewhere ? (here ? t.far.sameRob : t.far.linkRob) : step === 'pay' && elsewhere ? t.far.tabPay : step === 'paid' && elsewhere ? t.far.tabPaid : t.far[step]) } : base;
  const held = step === 'rob' && theft, off = !!busy, tap = (fn) => () => !off && fn();
  const main = { start: () => choose('here'), rob: theft ? askPay : () => steal(kind), broken: () => window.open(`${REPO}/issues`, '_blank', 'noreferrer'), paid: () => { location.href = '/app#/new'; } }[step];
  const fees = log.reduce((a, x) => a + (x.fee || 0n), 0n), hand = pick ? 'pick' : step === 'scan' ? 'scan' : step === 'pay' && far ? 'wait' : step === 'pay' || step === 'paid' ? 'phone' : step === 'rob' ? 'attacks' : 'keys';
  const label = busy ? t.busy[busy] : wish === 'here' ? t.busy.check : theft && step === 'rob' ? t.next : s.b, people = run && { key: run.key, safe: run.safe, thief: run.thief, supplier: run.payer };
  const funds = { safe: left, thief: step === 'broken' && kind === 'drain' ? LOAN : 0n, supplier: order.torn && order.to === 'supplier' ? LOAN : 0n };
  const refused = log.find((x) => x.name === 'drain' && locked(x)) || log.find((x) => x.name === 'guard' && locked(x)), payment = log.find((x) => x.name === 'pay'), proof = run && (refused || payment) && { safe: run.safe, theft: refused?.tx, paid: payment?.tx };
  useEffect(() => { if (proof && step !== 'broken') remember(proof); }, [proof?.safe, proof?.theft, proof?.paid, step]);
  const before = useMemo(() => (step === 'start' ? lastRun() : null), [step]);
  const waiting = (words) => <p className="wait" role="status"><i />{mute ? t.scan.slow : words}</p>;

  return (
    <div className="live-page">
      <Head page="live" />
      <main id="main" tabIndex={-1}><section className="band demo">
        <div className="intro"><h1><span>{t.h1[0]}</span> <span>{t.h1[1]}</span></h1><p>{t.lead}</p><p className="note">{t.mainnet}<span className="stake-note"> {t.stake}</span></p></div>
        <div className="stage" ref={stage}>
          <Order t={t} demo={people} order={order} on made={made} funds={funds} pen={step === 'pay' && !far ? pen : null} money={Okb} unit="OKB" />
          <Held id={hand}>{hand === 'pick' ? <div className="picks" role="group" aria-label={t.pick.h}>
            {['far', 'here'].map((k) => <button key={k} type="button" ref={k === 'far' ? pickRef : null} aria-busy={wish === k} {...once(() => choose(k))}><Drawn far={k === 'far'} /><span>{t.pick[`${k}D`]}</span><b className="go"><span aria-live="polite">{wish === k ? t.busy.check : t.pick[k]}</span></b></button>)}</div>
            : hand === 'scan' ? <div className="scan"><div className="qr" role="img" aria-label={t.scan.label} dangerouslySetInnerHTML={{ __html: qr }} />{waiting(t.scan.wait)}<p>{t.scan.d}</p><p className="fine"><Copy value={link} label={t.scan.copy} className="" onCopy={() => setCopied(true)} /></p></div>
              : hand === 'wait' ? <div className="scan"><Drawn far={!elsewhere} /><h3>{w.h}</h3><p>{w.d}</p>{waiting(w.wait)}<p className="fine">{w.note}</p></div>
                : hand === 'phone' ? <Phone t={{ ...t, busy: { pay: t.busy.pay } }} demo={people} view={step === 'pay' ? 'request' : 'approved'} amount={LOAN} busy={off} error={err && say(err)} onApprove={approve} buttonRef={slideRef} pen={pen} money={Okb} unit="OKB" />
                  : hand === 'attacks' ? <Attacks t={t} kinds={THEFTS} chosen={kind} tried={tried} off={off} onPick={steal} /> : <Keys t={run ? t : { ...t, stolen: t.soonKeys }} owners={run?.owners} />}</Held>
          <div className="guide">
            <div className="say" aria-live="polite">
              <AnimatePresence mode="popLayout" initial={false}><motion.div key={`${step}${pick ? 'pick' : ''}${held ? theft.kind : ''}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.25, delay: 0.09 }}>
                <h2 ref={headRef} tabIndex={-1}>{held ? t.steps.held.t : s.t}</h2><p>{held ? t.why[locked(theft) ? theft.kind : theft.reason ? 'other' : 'open'] : s.d}</p>
                {held && <p className="why-code">{theft.reason ? <>{t.code}: <code>{theft.reason}</code></> : t.noCode}</p>}
              </motion.div></AnimatePresence>
              {err && (step !== 'pay' || far) && <p className="oops" role="alert">{say(err)}</p>}
              {step === 'start' && before && !busy && <p className="fine before"><a href={resultPath(before, devOnly())}>{t.keep.last}</a> <span>{`Safe ${short(before.safe)}. ${t.keep.lastD}.`}</span></p>}
            </div>
            {step === 'start' && shut ? <div className="shut" role="status"><b>{t.closed[door.why] || t.closed.net}</b><p>{t.closed.then}</p><div className="acts">
              <a className="go" href={`${EXPLORER}tx/${REFUSED[SAMPLE][0].tx}`} target="_blank" rel="noreferrer">{t.closed.proof}</a><a className="quiet" href="/#demo">{t.closed.sim}</a><button type="button" className="quiet" onClick={look}>{t.retry}</button></div></div>
              : !pick && <div className="press">
                {main !== undefined && step !== 'pay' && <button type="button" ref={goRef} className="go" aria-disabled={off || !main} {...once(tap(() => main?.()))}>{label}</button>}
                {far && step === 'scan' && <button type="button" className="go second" {...once(useThis)}>{t.pick.here}</button>}
                {/* Once a Safe is protected, leaving it is a small link, and never where the button before it was. */}
                {(run || step !== 'start') && <p className="fine">{far && step === 'pay' && <button type="button" {...once(useThis)}>{t.pick.here}</button>}<button type="button" aria-disabled={off} {...once(tap(restart))}>{t.again}</button></p>}
                {step === 'start' && !run && !busy && <p className="fine"><button type="button" {...once(() => choose('far'))}><span aria-live="polite">{wish === 'far' ? t.busy.check : t.pick.second}</span></button></p>}
              </div>}
          </div>
        </div>
        {step === 'paid' && proof && (payment || settled) && <Keep run={proof} />}
        {log.length > 0 && <div className="answers"><h3>{t.log}</h3><div>
          <ul className="txs">{log.map((x) => <motion.li key={x.tx} className={x.ok === false ? 'no' : ''} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}><a href={`${EXPLORER}tx/${x.tx}`} target="_blank" rel="noreferrer"><b>{t.names[x.name]}</b><u>{t.open}</u><span>{x.ok === undefined ? t.sent : x.ok ? t.done : race(x) ? t.race : t.failed}{x.ms ? `. ${t.phoneLog(x.bytes.toLocaleString('en-US'), x.ms)}` : ''}</span><i>{x.fee !== undefined && `${okb(x.fee / 10n ** 10n * 10n ** 10n)} OKB`}</i></a></motion.li>)}</ul>
          {run && made && <dl className="facts"><dt>{t.safe}</dt><dd><a className="mono" href={`${EXPLORER}address/${run.safe}`} target="_blank" rel="noreferrer">{run.safe}</a></dd><dt>{t.payer}</dt><dd><a className="mono" href={`${EXPLORER}address/${run.payer}`} target="_blank" rel="noreferrer">{run.payer}</a></dd></dl>}
          <p className="fine">{fees > 0n && <>{t.total(okb(fees / 10n ** 10n * 10n ** 10n))}. </>}{t.honest}</p></div></div>}
      </section></main>
      <Foot />
    </div>
  );
}

export default function Live() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => { const h = () => setHash(location.hash); addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, []);
  const code = hash.slice(3);
  return <MotionConfig reducedMotion="user">{hash.startsWith('#p=') ? <Lock key={code} code={code} /> : hash.startsWith('#a=') ? <Ticket code={code} /> : <Desk />}</MotionConfig>;
}
