// The mainnet demo on the visitor's own phone. Lock: the phone makes the approval key and keeps it. Ticket: an older code, which carried one.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EXPLORER, net, rpc } from '../console/net.js';
import { Logo } from '../frame.jsx';
import { SIGNS, Slide, Tick } from '../parts.jsx';
import { workerPq } from '../show.jsx';
import { newSeeds, openLock, openTicket, readCode, readTicket } from './engine.js';
import { madeHere, phoneKey, remember, shown } from './keep.js';
import { Keep, Okb, ask, devOnly, often, say, t, wordFor } from './site.jsx';

/** A link can also be opened on a computer. Then the page must not call itself a phone. */
const hand = matchMedia('(pointer: coarse)').matches, honest = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/\b([Tt])his phone\b/g, '$1his device') : honest(v)])), words = hand ? t.lock : honest(t.lock);
const PAPER = '#f6f2ec';
/** The page is paper, the rest of the site is dark. Without this a phone draws its bars dark above and below the paper. */
const usePaperBars = () => useEffect(() => { const m = document.querySelector('meta[name="theme-color"]'), was = m?.content; if (!m) return; m.content = PAPER; return () => { m.content = was; }; }, []);
const Page = ({ children }) => { usePaperBars(); return <main className="real-phone" id="main"><p className="logo"><Logo /></p><div className="card">{children}</div></main>; };
const Tx = ({ tx, children }) => <a href={`${EXPLORER}tx/${tx}`} target="_blank" rel="noreferrer">{children}</a>;
/** What is about to be signed, as both kinds of page show it. */
const Asked = ({ job, busy, error, onDone }) => <>
  <div className="ask"><Okb value={job.amount} /> <i>OKB</i></div>
  <dl><dt>{t.phone.to}</dt><dd>{t.supplier}<br /><span className="mono">{job.payer}</span></dd><dt>{t.phonePage.from}</dt><dd><span className="mono">{job.safe}</span></dd></dl><p className="match">{t.phone.match}</p><p className="note">{t.stake}</p>{error}
  <Slide label={busy ? t.busy.pay : t.phone.slide} press={t.phone.press} tapLabel={t.phone.tap} onDone={onDone} disabled={busy} /></>;

export function Lock({ code }) {
  const p = words, it = useMemo(() => readCode(code), [code]), [job, setJob] = useState(null), [at, setAt] = useState(null), [door, setDoor] = useState(null), [key, setKey] = useState(() => phoneKey.read(code));
  const [busy, setBusy] = useState(''), [err, setErr] = useState(''), [mute, setMute] = useState(false), [theft, setTheft] = useState(key?.theft || null), [asked, setAsked] = useState(false), [tx, setTx] = useState(key?.paid || null), head = useRef(null), gate = useRef(null), same = it && shown.is(it.safe);
  const fail = (w) => setErr(p.err[w] || say(w) || p[w]);

  /** What is learned later is kept beside the key, so a reload shows it again. */
  const keepKey = (more) => { const k = { ...phoneKey.read(code), ...more }; if (k.ml) { phoneKey.write(k); setKey(k); } };
  /** Our server names the wallet that pays. The code must name the same one before a key is made or anything is signed. */
  const enter = () => { setErr(''); setDoor(null); gate.current = ask().catch(() => ({ ready: false, why: 'net' })).then((d) => { setDoor(d); return d; }); };
  /** X Layer answers from several machines, and one may be behind. Once the Safe was seen open with this key, only "paid" comes after it. */
  const heard = useCallback((s) => setAt((was) => (s !== 'paid' && (was === 'mine' || was === 'paid') ? was : s === 'none' && phoneKey.read(code)?.opened ? 'mine' : s)), [code]);
  useEffect(() => {
    if (!it) return; enter();
    let on = true; const pq = workerPq(), j = openLock({ rpc, ask, pq, core: net.core, handler: net.handler, code });
    (async () => { if (key) await j.use(key); if (on) setJob(j); })().catch((e) => { console.warn(e); if (on) { setJob(j); fail('cannot'); } });
    return () => { on = false; pq.stop(); };
  }, [it, code]);
  // Everything below follows from what X Layer says, so a reload, a second phone or a lost answer all end up in the right place.
  useEffect(() => {
    if (!job || at === 'paid' || at === 'other') return;
    return often(async (alive) => { const s = await job.look(); if (alive()) { heard(s); if (s !== 'none') setErr((e) => (at === 'mine' ? e : '')); } return s === 'paid' || s === 'other'; }, busy === 'open' ? 800 : at === 'mine' ? 4000 : 2500, setMute);
  }, [job, at, busy]);
  useEffect(() => {
    if (!job || at !== 'mine' || theft) return;
    const seek = job.thefts(key?.from); return often(async (alive) => { const h = await seek(); if (h && alive()) { setTheft(h); keepKey({ theft: h }); } return !!h; }, 1000);
  }, [job, at, theft]);
  // A screen that goes dark would miss the theft. Where a phone does not allow this, the button still works.
  useEffect(() => { if (at !== 'mine') return; let lock; const hold = () => document.visibilityState === 'visible' && navigator.wakeLock?.request('screen').then((l) => { lock = l; }, () => {}); hold(); document.addEventListener('visibilitychange', hold); return () => { document.removeEventListener('visibilitychange', hold); lock?.release().catch(() => {}); }; }, [at]);

  const open = async () => {
    setBusy('open'); setErr('');
    // A good receipt, or our server's word that the Safe is open with exactly this key: both mean that this key is the lock.
    try { await job.open(); keepKey({ opened: true }); heard('mine'); } catch (e) { console.warn(e); const s = await job.look().catch(() => 'none'); if (s === 'none') fail(wordFor(e)); else heard(s); } finally { setBusy(''); }
  };
  const make = async () => {
    if (busy) return; setBusy('check'); setErr('');
    const d = await gate.current; if (!d.ready || d.payer !== it.payer) return setBusy(''); // the page shows why
    setBusy('keys');
    try {
      const k = phoneKey.read(code) || { code, ...newSeeds(), from: await rpc('eth_blockNumber') };
      try { await job.use(k); } catch (e) { console.warn(e); setBusy(''); return fail('cannot'); }
      phoneKey.write(k); setKey(k); madeHere.set(it.safe);
    } catch (e) { console.warn(e); setBusy(''); return fail(wordFor(e)); }
    await open();
  };
  const pay = async () => {
    setBusy('pay'); setErr('');
    try { const r = await job.approve(); setTx(r.tx); setAt('paid'); keepKey({ paid: r.tx }); } catch (e) { console.warn(e); if ((await job.look().catch(() => '')) === 'paid') setAt('paid'); else fail(wordFor(e)); } finally { setBusy(''); }
  };

  const wrong = !it || (door?.payer && door.payer !== it.payer), closed = door && !door.ready;
  const view = wrong ? 'bad' : at === 'paid' || at === 'other' ? at : at === 'mine' ? (theft || asked ? 'pay' : 'holds') : !job || !at ? 'load' : busy ? 'ask' : key ? 'made' : closed ? 'closed' : 'ask';
  const shownAs = useRef(view); useEffect(() => { if (shownAs.current !== view && ['holds', 'pay', 'paid', 'other'].includes(view)) head.current?.focus({ preventScroll: true }); shownAs.current = view; }, [view]);
  useEffect(() => { if (at === 'paid' && (tx || theft)) remember({ safe: it.safe, theft, paid: tx }); }, [at, tx, theft]);
  const error = err && <p className="oops" role="alert">{err}</p>, quiet = mute && <p className="note" role="status">{p.slow}</p>;
  const away = <a className="quiet" href={`${location.pathname}${devOnly()}`}>{same ? t.pick.here : p.here}</a>, title = (words) => <h3 ref={head} tabIndex={-1}>{words}</h3>;
  return (
    <Page>
      {view === 'ask' || view === 'made' || view === 'closed' ? <>{title(view === 'made' ? p.made : same ? p.same : p.h)}<p className="intro-line">{view === 'made' ? p.madeD : same ? p.sameD : p.d}</p>
        <dl><dt>{p.safe}</dt><dd><span className="mono">{it.safe}</span></dd></dl><p className="match">{p.note}</p>{!hand && !same && <p className="note">{p.big}</p>}{quiet}
        <div className="foot-acts">{view === 'closed' ? <><p className="oops" role="alert">{t.closed[door.why] || t.closed.net}</p><button type="button" className="go" onClick={enter}>{t.retry}</button></>
          : <>{error}<button type="button" className="go" aria-disabled={!!busy} onClick={() => !busy && (view === 'made' ? open() : make())}><span aria-live="polite">{busy ? p.busy[busy] : view === 'made' ? p.madeB : same ? p.sameB : p.b}</span></button></>}{!busy && away}</div></>
        : view === 'holds' ? <><div className="center" role="status"><span className="mark"><svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg></span>{title(same ? p.sameHolds : p.holds)}<p>{same ? p.sameHoldsD : p.holdsD}</p>{quiet}</div>
          <div className="foot-acts"><p className="note">{p.kept}</p><button type="button" className="quiet" onClick={() => setAsked(true)}>{p.show}</button></div></>
          : view === 'pay' ? <>{title(theft ? p.felt : p.ask)}<p className="intro-line" role="status">{theft ? (same ? p.sameFelt : p.feltD) : p.askD} {theft && <Tx tx={theft}>{t.closed.proof}</Tx>}</p><Asked job={job} busy={!!busy} error={error} onDone={pay} /></>
            : <div className="center" role="status">{view === 'paid' && <Tick />}{title(view === 'paid' ? (tx ? t.phonePage.done : t.phonePage.already) : view === 'other' ? p.other : t.phonePage[view])}{view === 'other' && <p>{p.otherD}</p>}{tx && <p><Tx tx={tx}>{t.phonePage.see}</Tx></p>}{error || (view === 'load' && quiet)}
              {(view === 'other' || view === 'bad' || (view === 'load' && (mute || err))) && away}</div>}
      {view === 'paid' && (tx || theft) && <Keep run={{ safe: it.safe, theft, paid: tx }} />}
    </Page>
  );
}

export function Ticket({ code }) {
  const p = t.phonePage, [job, setJob] = useState(null), [state, setState] = useState('load'), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [tx, setTx] = useState(null), [turn, setTurn] = useState(0);
  useEffect(() => {
    const ticket = readTicket(code); if (!ticket) return setState('bad');
    let on = true; const pq = workerPq(); setErr('');
    (async () => { const j = await openTicket({ rpc, ask, pq, core: net.core }, ticket), done = await j.done(); if (on) { setJob(j); setState(done ? 'already' : 'ask'); } })().catch((e) => { console.warn(e); if (on) setErr('net'); });
    return () => { on = false; pq.stop(); };
  }, [code, turn]);
  const go = async () => { setBusy(true); setErr(''); try { const r = await job.approve(); setTx(r.tx); setState('done'); } catch (e) { console.warn(e); const w = wordFor(e); if (w === 'done' || (await job.done().catch(() => false))) setState('already'); else setErr(w); } finally { setBusy(false); } };
  return (
    <Page>
      {state === 'ask' ? <><h3>{p.h}</h3><p className="intro-line">{p.d}</p><Asked job={job} busy={busy} error={err && <p className="oops" role="alert">{say(err)}</p>} onDone={go} /></>
        : <div className="center" aria-live="polite">{(state === 'done' || state === 'already') && <Tick />}<h3>{p[state]}</h3>{tx && <Tx tx={tx}>{p.see}</Tx>}{err && <p className="oops" role="alert">{say(err)} <button type="button" onClick={() => setTurn(turn + 1)}>{t.retry}</button></p>}</div>}
    </Page>
  );
}
