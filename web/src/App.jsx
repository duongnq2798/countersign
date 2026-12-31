import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, animate, motion, useMotionValue, useTransform } from 'motion/react';
import { getAddress, isAddress } from 'viem';
import contracts from './contracts.json';
import live from './app/addresses.json';
import { PROOF, SAMPLE as PROTECTED } from './app/sample.js';
import { EXPLORER, short } from './chain.js';
import { checkSafe } from './check.js';
import { FUNDS, createDemo } from './demo.js';
import { Pattern, SIGNS, Sign, Slide, Tick, spring } from './parts.jsx';
import { text } from './text.js';

const EXAMPLE = '0x4dFf9b5B0143E642a3F63a5bcf2d1C328e600bf8'.toLowerCase();
const PAY = [250_000000n, 100_000000n];

function workerPq() {
  const w = new Worker(new URL('./pq.worker.js', import.meta.url), { type: 'module' });
  const open = new Map(); let n = 0;
  w.onmessage = ({ data }) => { const p = open.get(data.id); open.delete(data.id); data.error ? p.reject(new Error(data.error)) : p.resolve(data.ok); };
  w.onerror = (e) => { open.forEach((p) => p.reject(new Error(e.message || 'worker'))); open.clear(); };
  const ask = (fn) => (arg) => new Promise((resolve, reject) => { open.set(++n, { resolve, reject }); w.postMessage({ id: n, fn, arg }); });
  return { create: ask('create'), signMl: ask('signMl'), signSlh: ask('signSlh'), stop: () => w.terminate() };
}

// ------------------------------------------------------------------ small parts
function Money({ value, lang }) {
  const mv = useMotionValue(Number(value) / 1e6);
  const shown = useTransform(mv, (v) => Math.round(v).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US'));
  useEffect(() => { const c = animate(mv, Number(value) / 1e6, { duration: 0.6, ease: [0.22, 1, 0.36, 1] }); return () => c.stop(); }, [value, mv]);
  return <motion.span className="num">{shown}</motion.span>;
}

function Cheque({ t, lang, demo, order, on, shake }) {
  const names = { thief: [t.thief, demo && short(demo.thief)], supplier: [t.supplier, demo && short(demo.supplier)], change: [t.thisSafe, demo && short(demo.safe)] };
  const change = order.to === 'change', refused = order.stamp === 'refused';
  const status = !on ? t.none : !order.signed ? '' : !order.stamp ? t.pending : order.attack === 'signed' ? t.offchain : t.waiting;
  const [name, address] = names[order.to];
  return (
    <motion.div className="cheque" key={shake} animate={order.stamp === 'refused' ? { x: [0, 8, -8, 5, 0] } : { x: 0 }} transition={{ duration: 0.3, delay: 0.12 }}>
      <Pattern />
      <div className="c-top"><b>{change ? t.changeOrder : t.order}</b><span>Safe {demo ? short(demo.safe) : '…'}</span></div>
      <div className="c-main">
        <div><small>{change ? t.target : t.payTo}</small><strong>{name}</strong><span className="mono">{address || '…'}</span></div>
        <div className="c-amt"><small>{change ? t.action : t.amount}</small>{order.label ? <strong className="c-label">{order.label}</strong> : <strong className="big"><Money value={order.amount} lang={lang} /> <i>USDT0</i></strong>}</div>
      </div>
      <div className="lines">
        {[1, 2].map((i) => <div key={i} className="line"><div className="ink">{order.signed && <Sign key={order.id} i={i - 1} />}</div><span>{t.key(i)}</span></div>)}
        <div className={`line counter ${on ? 'on' : ''} ${on && refused ? 'bad' : ''}`}>
          <div className="ink">{order.counter ? <Sign key={order.id + 'c'} i={2} ink="#5a1fe0" /> : <em>{status}</em>}</div><span>{t.counter}</span>
        </div>
      </div>
      <AnimatePresence>
        {order.stamp && <motion.div key={order.id + order.stamp} className={`stamp ${order.stamp}`} initial={{ opacity: 0, scale: 1.7, rotate: -16 }} animate={{ opacity: 1, scale: 1, rotate: -8 }} exit={{ opacity: 0 }} transition={{ ...spring, stiffness: 600 }}>{refused ? t.refused : change ? t.accepted : t.paid}</motion.div>}
      </AnimatePresence>
    </motion.div>
  );
}

function Phone({ t, lang, demo, view, amount, busy, onApprove, buttonRef, signed }) {
  const p = t.phone, lost = view === 'lost' || view === 'paper';
  return (
    <div className="device">
      <motion.div className="phone" animate={lost ? { rotate: -9, y: 26, opacity: 0.35 } : { rotate: 0, y: 0, opacity: 1 }} transition={spring}>
        <motion.div layout className="island" transition={spring}>{view === 'approved' && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{p.ok}</motion.span>}{lost && <span>{p.lost}</span>}</motion.div>
        <div className="screen">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={lost ? 'lost' : view} className="card" initial={{ opacity: 0, y: 24, filter: 'blur(3px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
              {view === 'request' ? <>
                <h3>{p.req}</h3>
                <div className="ask"><Money value={amount} lang={lang} /> <i>USDT0</i></div>
                <dl><dt>{p.to}</dt><dd>{t.supplier}<br /><span className="mono">{demo && short(demo.supplier)}</span></dd></dl>
                <p className="match">{p.match}</p>
                <Slide label={busy ? t.busy.pay : p.slide} tapLabel={p.tap} buttonRef={buttonRef} onDone={onApprove} disabled={busy} />
              </> : view === 'approved' ? <div className="center"><Tick /><h3>{p.ok}</h3></div>
                : <div className="center"><span className={`mark ${view}`}><svg viewBox="0 0 126 46"><path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg></span><h3>{view === 'off' ? p.off : view === 'blocked' ? t.refused : lost ? p.lost : p.idle}</h3>{view === 'blocked' && <p>{signed ? p.blockedSigned : p.blocked}</p>}</div>}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
      <AnimatePresence>
        {view === 'paper' && <motion.div className="slip" initial={{ y: 160, rotate: 14, opacity: 0 }} animate={{ y: 0, rotate: 4, opacity: 1 }} exit={{ opacity: 0 }} transition={spring}>
          <b>{p.paper}</b><Grid /><span>SLH-DSA</span>
        </motion.div>}
      </AnimatePresence>
    </div>
  );
}
// Decorative dots for the paper key. Deliberately not a scannable code.
const Grid = () => <svg viewBox="0 0 90 60" aria-hidden="true">{Array.from({ length: 150 }, (_, i) => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1 < 0.55 && <circle key={i} cx={3 + (i % 15) * 6} cy={3 + Math.floor(i / 15) * 6} r="2.1" />)}</svg>;

// ------------------------------------------------------------------ demo
const VIEWS = ['off', 'off', 'idle', 'request', 'approved', 'paper', 'paper'];
function Demo({ t, lang }) {
  const [demo, setDemo] = useState(null), [fail, setFail] = useState(''), [run, setRun] = useState(0);
  const [step, setStep] = useState(0), [busy, setBusy] = useState(''), [log, setLog] = useState([]), [attack, setAttack] = useState('drain'), [tried, setTried] = useState(false), [verdict, setVerdict] = useState(null);
  const [funds, setFunds] = useState({ safe: FUNDS, thief: 0n, supplier: 0n });
  const [order, setOrder] = useState({ id: 0, to: 'thief', amount: FUNDS }), [keys, setKeys] = useState(false), [phone, setPhone] = useState('');
  const n = useRef(1), stage = useRef(null), device = useRef(null), goRef = useRef(null), slideRef = useRef(null), moved = useRef(false);
  // On a phone the order, the buttons and the approval screen do not fit together, so bring the part that changes into view.
  // The delay lets the new step render first, because it changes the page height.
  const show = (ref) => setTimeout(() => (window.innerWidth <= 760 || ref.current?.getBoundingClientRect().top < 0) && ref.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 80);

  // Buttons come and go between steps; keep keyboard focus on the next thing to press.
  useEffect(() => { if (moved.current) (step === 3 ? slideRef : goRef).current?.focus({ preventScroll: true }); moved.current = step > 0; }, [step]);

  useEffect(() => {
    let live = true; const pq = workerPq();
    setDemo(null); setFail(''); setStep(0); setLog([]); setTried(false); setVerdict(null); setPhone(''); setAttack('drain'); setBusy(''); setFunds({ safe: FUNDS, thief: 0n, supplier: 0n }); setOrder({ id: n.current++, to: 'thief', amount: FUNDS });
    createDemo(contracts, pq).then((d) => live && setDemo(d), () => live && setFail('connect'));
    return () => { live = false; pq.stop(); };
  }, [run]);

  const act = useCallback(async (kind, work) => {
    setBusy(kind); setFail('');
    try { return await work(); } catch (e) { console.error(e); setFail('call'); return null; } finally { setBusy(''); }
  }, []);
  const note = (name, r) => setLog((l) => [{ id: n.current++, name, ...r }, ...l]);

  async function steal(kind) {
    const amount = kind === 'drain' || kind === 'signed' ? funds.thief ? FUNDS : funds.safe : 0n;
    const o = { id: n.current++, to: amount ? 'thief' : 'change', amount, attack: kind, signed: true };
    setPhone(''); setVerdict(null); setOrder(o); show(stage);
    const r = await act('steal', () => demo.steal(kind));
    if (!r) return setOrder({ ...o, signed: false });
    note({ kind }, r); setOrder({ ...o, stamp: r.ok ? 'paid' : 'refused' }); setFunds(r.balances);
    if (step === 0 && r.ok) setStep(1);
    if (step === 2) { setTried(true); setVerdict({ kind, ok: r.ok }); setPhone(r.ok ? '' : 'blocked'); }
  }
  async function turnOn() {
    show(stage);
    const r = await act('on', () => demo.turnOn());
    if (!r) return;
    note({ kind: 'on' }, r);
    if (!r.ok) return setFail('call');
    setFunds(r.balances); setOrder({ id: n.current++, to: 'thief', amount: FUNDS }); setStep(2);
  }
  function askPay(i) { setPhone(''); setOrder({ id: n.current++, to: 'supplier', amount: PAY[i], signed: true }); setStep(i ? 5 : 3); show(i ? stage : device); }
  async function pay(i, key) {
    if (i) show(stage);
    const r = await act(key === 'paper' ? 'paper' : 'pay', () => demo.pay(PAY[i], key));
    if (!r) return setOrder((o) => ({ ...o, id: n.current++ }));
    note({ kind: key, ms: r.signMs, bytes: r.signatureBytes }, r);
    if (!r.ok) return setFail('call');
    setOrder((o) => ({ ...o, counter: true, stamp: 'paid' })); setFunds(r.balances); setStep(i ? 6 : 4); if (!i) setTimeout(() => show(stage), 900);
  }

  const s = t.steps[step], on = step >= 2;
  const primary = [() => steal('drain'), turnOn, () => (tried ? askPay(0) : steal(attack)), null, () => askPay(1), () => pay(1, 'paper'), () => document.getElementById('check').scrollIntoView({ behavior: 'smooth' })][step];
  const shown = order.attack && !order.amount ? { ...order, label: t.attacks[order.attack] } : order;
  const logName = (x) => (typeof t.logNames[x.kind] === 'function' ? t.logNames[x.kind](x.ms, x.bytes.toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')) : t.logNames[x.kind]);
  const headline = step === 2 && verdict ? (verdict.ok ? t.accepted : t.refused) : s.t;
  const off = !demo || !!busy, tap = (fn) => () => !off && fn();

  return (
    <section id="demo" className="band demo">
      <div className="intro"><h1>{t.h1}</h1><div><p>{t.lead}</p><p className="live"><i />{t.simShort}</p></div></div>
      <div className="stage" ref={stage}>
        <div className="left">
          <Cheque t={t} lang={lang} demo={demo} order={shown} on={on} shake={order.id} />
          <div className="funds">{[['safe', t.inSafe], ['thief', t.withThief], ['supplier', t.withSupplier]].map(([k, l]) => <div key={k} className={`${k} ${funds[k] ? 'has' : ''}`}><span>{l}</span><b><Money value={funds[k]} lang={lang} /></b></div>)}</div>
          <div className="guide">
            <div className="say" aria-live="polite">
              <AnimatePresence mode="popLayout" initial={false}><motion.div key={`${step}${verdict?.kind || ''}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}><h2>{headline}</h2><p>{step === 2 && verdict && !verdict.ok ? t.held[verdict.kind] : s.d}</p></motion.div></AnimatePresence>
            </div>
            {step === 2 && <div className="chips" role="group" aria-label={t.attackTitle}>{Object.entries(t.attacks).map(([k, l]) => <button key={k} type="button" aria-disabled={off} aria-pressed={attack === k} onClick={tap(() => { setAttack(k); steal(k); })}>{l}</button>)}</div>}
            <div className="acts">
              {primary && <button type="button" ref={goRef} className="go" aria-disabled={off} onClick={tap(primary)}>{busy ? t.busy[busy] : !demo && !fail ? t.preparing : step === 2 && tried ? t.toPay : s.b}</button>}
              {step > 0 && <button type="button" className="quiet" aria-disabled={off} onClick={tap(() => setRun((x) => x + 1))}>{t.again}</button>}
            </div>
            {fail && <p className="oops" role="alert">{fail === 'connect' ? <>{t.connectFail} <button type="button" onClick={() => setRun((x) => x + 1)}>{t.retry}</button></> : t.failed}</p>}
          </div>
        </div>
        <div ref={device} className="device-wrap">{step === 3 && <p className="as-owner">{t.asOwner}</p>}<Phone t={t} lang={lang} demo={demo} view={phone || VIEWS[step]} amount={PAY[0]} busy={!!busy} onApprove={() => pay(0, 'phone')} buttonRef={slideRef} signed={order.attack === 'signed'} /></div>
      </div>
      <div className="under">
        <div className="loot"><p>{step < 3 ? t.stolen : t.stillStolen}</p>{demo ? demo.owners.map((o) => <code key={o.address}>{keys ? o.key : `${o.key.slice(0, 14)}…${o.key.slice(-6)}`}</code>) : <code>…</code>}<p className="fine"><button type="button" aria-expanded={keys} onClick={() => setKeys(!keys)}>{keys ? t.hide : t.show}</button> {t.demoKeys}</p></div>
        <div className="log"><p>{t.log}</p>
          {log.length ? <ul>{log.map((x) => <motion.li key={x.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}><b className={x.ok ? 'yes' : 'no'}>{x.ok ? t.answers.ok : t.answers.no}</b><span>{logName(x.name)}{x.reason && <code>{x.reason}</code>}</span><i>{x.gas.toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')} {t.gas}</i></motion.li>)}</ul> : <p className="fine">{t.logEmpty}</p>}
          <p className="fine">{demo ? t.sim(demo.block.toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US'), live.core) : ''}</p></div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ proof
const TX = 'https://www.oklink.com/x-layer/tx/', REPO = 'https://github.com/duongnq2798/countersign';
function Proof({ t: all }) {
  const t = all.proof;
  return (
    <section id="proof" className="band proof">
      <h2>{t.h}</h2><p>{t.d}</p>
      <ul>{PROOF.map(([k, tx, fee]) => <li key={k} className={k === 'theft' ? 'no' : ''}><a href={TX + tx} target="_blank" rel="noreferrer"><span>{t.items[k][0]}</span><b>{t.items[k][1]}</b><i>{t.fee(fee)}</i></a></li>)}</ul>
      <div className="acts"><a className="go" href={`app.html#/${PROTECTED}/history`}>{t.open}</a><a className="quiet" href={`https://repo.sourcify.dev/196/${live.core}`} target="_blank" rel="noreferrer">{t.source}</a><a className="quiet" href={REPO} target="_blank" rel="noreferrer">{t.repo}</a></div>
    </section>
  );
}
function Plans({ t: all }) {
  const t = all.plans;
  return <section id="plans" className="band plans"><h2>{t.h}</h2><p>{t.d}</p><div className="three">{t.items.map(([name, price, who, list]) => <div key={name}><h3>{name}</h3><strong>{price}</strong><p>{who}</p><ul>{list.map((x) => <li key={x}>{x}</li>)}</ul></div>)}</div></section>;
}

// ------------------------------------------------------------------ check
function Check({ t: all, lang }) {
  const t = all.check, [value, setValue] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [r, setR] = useState(null), turn = useRef(0);
  async function go(raw) {
    const a = raw.trim(); setErr(''); setR(null);
    if (!isAddress(a, { strict: false })) return setErr('bad');
    const mine = ++turn.current; setBusy(true);
    try { const x = await checkSafe(getAddress(a.toLowerCase())); if (mine === turn.current) x ? setR(x) : setErr('not'); } catch { if (mine === turn.current) setErr('net'); } finally { if (mine === turn.current) setBusy(false); }
  }
  const amount = (v, d) => (Number(v) / 10 ** d).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 4 });
  const why = r && [r.modules.length && 'modules', r.guard && 'guard', !r.tested && 'version'].filter(Boolean);
  return (
    <section id="check" className="band check">
      <div className="ask-safe"><h2>{t.h}</h2><p>{t.d}</p>
        <form onSubmit={(e) => { e.preventDefault(); go(value); }}><label htmlFor="safe">{t.label}</label><div className="field"><input id="safe" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0x…" autoComplete="off" spellCheck="false" aria-invalid={err === 'bad'} aria-describedby="safe-err" /><button disabled={busy}>{busy ? t.busy : t.b}</button></div></form>
        <p id="safe-err" className="oops" role="alert">{err && t[err]}</p>
        {[[t.exOn, PROTECTED], [t.ex, EXAMPLE]].map(([label, a]) => <button type="button" key={a} className="quiet" disabled={busy} onClick={() => { setValue(a); go(a); }}>{label}</button>)}</div>
      <div className="answer" aria-live="polite"><AnimatePresence mode="wait">{r && <motion.div key={r.address} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
        <h3>{r.isProtected ? t.on : r.ours ? t.half : r.guard ? t.guarded : r.ordinary >= r.threshold ? t.risk(r.threshold) : r.upgraded ? t.switched : t.mixed}</h3><p>{r.isProtected ? t.onD : r.ours ? t.halfD : r.guard ? t.guardedD(r.threshold) : r.ordinary >= r.threshold ? t.riskD(r.threshold, r.ordinary) : r.upgraded ? t.switchedD(r.threshold, r.ordinary, r.upgraded, r.owners.length - r.ordinary - r.upgraded) : t.mixedD(r.threshold, r.ordinary)}</p>
        <dl><dt>{t.rows.owners}</dt><dd>{t.needs(r.threshold, r.owners.length)}</dd>{r.upgraded > 0 && <><dt>{t.rows.upgraded}</dt><dd>{t.upgraded(r.upgraded)}</dd></>}<dt>{t.rows.version}</dt><dd>{r.version}, {r.tested ? t.tested : t.untested}</dd><dt>{t.rows.modules}</dt><dd>{r.modules.length ? r.modules.map(short).join(', ') : t.none}</dd><dt>{t.rows.guard}</dt><dd>{r.guard ? short(r.guard) : t.none}</dd><dt>{t.rows.usdt}</dt><dd>{amount(r.usdt, 6)}</dd><dt>{t.rows.okb}</dt><dd>{amount(r.okb, 18)}</dd></dl>
        {!r.ours && <div className={`fit ${why.length ? 'no' : 'yes'}`}><b>{why.length ? t.blocked : t.ready}</b>{why.map((w) => <span key={w}>{t.why[w]}</span>)}{!why.length && <span>{t.soon}</span>}</div>}{live.core && !r.ours && !why.length && <a className="go" href={`app.html#/${r.address}/setup`}>{all.protect}</a>}
        <a href={EXPLORER + r.address} target="_blank" rel="noreferrer" className="mono">{short(r.address)} ↗</a>
      </motion.div>}</AnimatePresence></div>
    </section>
  );
}

export default function App() {
  const [lang, setLang] = useState(() => { try { const s = localStorage.getItem('lang'); if (s === 'en' || s === 'vi') return s; } catch {} return navigator.language?.startsWith('vi') ? 'vi' : 'en'; });
  useEffect(() => { document.documentElement.lang = lang; try { localStorage.setItem('lang', lang); } catch {} }, [lang]);
  const t = text[lang];
  // The sections do not exist yet when the browser looks for the one named in a link.
  useEffect(() => { if (/^#[a-z]+$/.test(location.hash)) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' }); }, []);
  return (
    <MotionConfig reducedMotion="user">
      <header className="band"><a className="logo" href="#demo"><svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /></svg>Countersign</a>
        <nav>{['demo', 'proof', 'check', 'how', 'plans'].map((h, i) => <a key={h} href={`#${h}`}>{t.nav[i]}</a>)}{live.core && <a className="app-link" href="app.html">{t.app}</a>}</nav>
        <div className="lang" role="group" aria-label="Language">{['en', 'vi'].map((l) => <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>{l === 'en' ? 'English' : 'Tiếng Việt'}</button>)}</div></header>
      <main><Demo t={t} lang={lang} /><Proof t={t} /><Check t={t} lang={lang} />
        <section id="how" className="band how"><h2>{t.how.h}</h2><div className="three">{t.how.items.map(([h, d]) => <div key={h}><h3>{h}</h3><p>{d}</p></div>)}</div>
          <div className="limits"><h3>{t.how.limitsH}</h3><ul>{t.how.limits.map((x) => <li key={x}>{x}</li>)}</ul></div></section><Plans t={t} /></main>
      <footer className="band"><p>{t.foot}</p></footer>
    </MotionConfig>
  );
}
