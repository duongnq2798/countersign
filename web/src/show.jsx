// The payment order and the phone, shared by the simulation and the mainnet demo.
import { useEffect, useState } from 'react';
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { short } from './chain.js';
import { Pattern, SIGNS, Sign, Slide, Tick, settle, spring } from './parts.jsx';

export function workerPq() {
  const w = new Worker(new URL('./pq.worker.js', import.meta.url), { type: 'module' });
  const open = new Map(); let n = 0;
  w.onmessage = ({ data }) => { const p = open.get(data.id); open.delete(data.id); data.error ? p.reject(new Error(data.error)) : p.resolve(data.ok); };
  w.onerror = (e) => { open.forEach((p) => p.reject(new Error(e.message || 'worker'))); open.clear(); };
  const ask = (fn) => (arg) => new Promise((resolve, reject) => { open.set(++n, { resolve, reject }); w.postMessage({ id: n, fn, arg }); });
  return { create: ask('create'), signMl: ask('signMl'), signSlh: ask('signSlh'), stop: () => w.terminate() };
}

// ------------------------------------------------------------------ small parts
export function Money({ value }) {
  const mv = useMotionValue(Number(value) / 1e6);
  const shown = useTransform(mv, (v) => Math.round(v).toLocaleString('en-US'));
  const calm = useReducedMotion();
  useEffect(() => { const c = animate(mv, Number(value) / 1e6, { duration: calm ? 0 : 0.6, ease: [0.22, 1, 0.36, 1] }); return () => c.stop(); }, [value, mv, calm]);
  return <motion.span className="num">{shown}</motion.span>;
}

const HIT = 0.18; // when the stamp touches the paper, and the paper moves
/** How long the stamp stays alone on the paper before the order tears off and the money moves. */
export const TEAR = 420;
const useNarrow = () => {
  const q = '(max-width:620px)', [on, set] = useState(() => matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q), h = () => set(m.matches); m.addEventListener('change', h); return () => m.removeEventListener('change', h); }, []);
  return on;
};
// A pen ring around the line that stayed empty.
const Ring = () => <svg className="ring" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true"><motion.path d="M22 34C18 12 74 5 116 6s72 8 70 27-52 23-96 22S14 48 17 29 60 8 92 7" fill="none" stroke="#c91c0c" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.45, delay: 0.5, ease: 'easeInOut', opacity: { duration: 0.01, delay: 0.5 } }} /></svg>;
/** Written by the visitor's own thumb: `pen` runs from 0 to 1 with the slide. */
const Traced = ({ pen, word }) => {
  const opacity = useTransform(pen, [0, 0.02], [0, 1]), rest = useTransform(pen, [0, 0.12], [1, 0]);
  return <><motion.em style={{ opacity: rest }}>{word}</motion.em><svg className="traced" viewBox="0 0 126 46" aria-hidden="true"><motion.path d={SIGNS[2]} fill="none" stroke="#5a1fe0" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ pathLength: pen, opacity }} /></svg></>;
};

/**
 * The Safe is the stub; the order hangs on it. Paid: it tears off and leaves. Refused: it pulls, and stays.
 * It is the same sheet through every scene; only what is written on it changes.
 * order: { id, to, amount, label?, attack?, signed?, counter?, stamp?, torn?, traced? }
 */
export function Order({ t, demo, order, on, funds, pen, money: M = Money, unit = 'USDT0' }) {
  const narrow = useNarrow(), names = { thief: [t.thief, demo && short(demo.thief)], supplier: [t.supplier, demo && short(demo.supplier)], change: [t.thisSafe, demo && short(demo.safe)] };
  const change = order.to === 'change', refused = order.stamp === 'refused', pulling = order.signed && !order.stamp && order.to !== 'supplier';
  const status = !order.signed ? '' : !order.stamp ? t.pending : order.attack === 'signed' ? t.offchain : t.waiting, [name, address] = names[order.to];
  const pose = order.torn ? (narrow ? { x: 4, y: 14, rotate: 1.1 } : { x: 32, y: -4, rotate: 1.2 }) : refused ? { x: [5, -5, 3, 0], y: 0, rotate: 0 } : pulling ? { x: narrow ? 0 : 6, y: narrow ? 5 : 0, rotate: narrow ? 0 : 0.35 } : { x: 0, y: 0, rotate: 0 };
  return (
    <div className="order">
      <div className="stub">
        <div className="held"><span>{t.inSafe}</span><b><M value={funds.safe} /></b><i>{unit}</i></div>
        <dl>{[['thief', t.withThief], ['supplier', t.withSupplier]].map(([k, l]) => <div key={k} className={`${k} ${funds[k] ? 'has' : ''}`}><dt>{l}</dt><dd><M value={funds[k]} /></dd></div>)}</dl>
        <span className="mono stub-id">Safe {demo ? short(demo.safe) : '…'}</span>
      </div>
      <motion.div className="face" initial={false} animate={pose} transition={refused ? { duration: 0.22, delay: HIT } : order.torn ? { type: 'spring', bounce: 0.12, duration: 0.6 } : settle}>
        <Pattern />
        <b className="o-title">{change ? t.changeOrder : t.order}</b>
        <div className="o-main">
          <div><small>{change ? t.target : t.payTo}</small><strong>{name}</strong><span className="mono">{address || '…'}</span></div>
          <div className="o-amt"><small>{change ? t.action : t.amount}</small>{order.label ? <strong className="o-label">{order.label}</strong> : <strong className="big"><M value={order.amount} /> <i>{unit}</i></strong>}</div>
        </div>
        <div className="o-lines">
          {[1, 2].map((i) => <div key={i} className="o-line"><div className="ink">{order.signed && <Sign key={order.id} i={i - 1} after={(i - 1) * 0.38} />}</div><span>{t.key(i)}</span></div>)}
          {!on && <p className="no-third">{t.none}</p>}
          <AnimatePresence initial={false}>{on && <motion.div key="third" className={`o-line third ${refused ? 'bad' : ''}`} initial={{ opacity: 0, clipPath: 'inset(0 100% 0 0)' }} animate={{ opacity: 1, clipPath: 'inset(-20px -20px -20px -20px)' }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
            <div className="ink">{order.counter ? order.traced ? <svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[2]} fill="none" stroke="#5a1fe0" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg> : <Sign key={order.id + 'c'} i={2} ink="#5a1fe0" /> : pen && order.to === 'supplier' ? <Traced pen={pen} word={status} /> : <em>{status}</em>}{refused && <Ring key={order.id} />}</div><span>{t.counter}</span>
          </motion.div>}</AnimatePresence>
        </div>
        <AnimatePresence>
          {order.stamp && <motion.div key={order.id + order.stamp} className={`stamp ${order.stamp} ${order.to === 'thief' ? 'taken' : ''}`} initial={{ opacity: 0, scale: 1.8, rotate: -11 }} animate={{ opacity: 1, scale: [1.8, 0.94, 1], rotate: -6 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.4, opacity: { duration: 0.12 }, rotate: { duration: HIT }, scale: { duration: 0.4, times: [0, 0.45, 1], ease: [[0.6, 0, 0.9, 0.5], 'easeOut'] } }}>{refused ? t.refused : change ? t.accepted : t.paid}</motion.div>}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

// ------------------------------------------------------------------ what the visitor holds
/** The two stolen keys. Before they exist (the mainnet demo makes them on the first press) the tags are blank. */
export function Keys({ t, owners }) {
  return (
    <div className="keys">
      <h3>{t.stolen}</h3>
      {[0, 1].map((i) => <div key={i} className="tag"><b>{t.key(i + 1)}</b><code>{owners ? owners[i].key : t.noKey}</code></div>)}
      <p className="fine">{t.demoKeys}</p>
    </div>
  );
}
/** The attacks, each marked once X Layer has refused it. */
export function Attacks({ t, kinds, chosen, tried, off, onPick }) {
  return (
    <div className="attacks" role="group" aria-label={t.attackTitle}>
      <h3>{t.attackTitle}</h3>
      {kinds.map((k) => <button key={k} type="button" aria-disabled={off} aria-pressed={chosen === k} onClick={() => !off && onPick(k)}><b>{t.attacks[k]}</b><span>{t.attackHow[k]}</span>{tried[k] && <motion.i initial={{ opacity: 0, scale: 1.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2, delay: HIT }}>{t.refused}</motion.i>}</button>)}
    </div>
  );
}
/** Swaps what is in the visitor's hand: keys, then attacks, then the owner's phone. */
export const Hand = ({ id, children, refTo }) => <div className={`hand-area is-${id}`} ref={refTo}><AnimatePresence mode="popLayout" initial={false}><motion.div key={id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>{children}</motion.div></AnimatePresence></div>;

export function Phone({ t, demo, view, amount, busy, onApprove, buttonRef, pen, money: M = Money, unit = 'USDT0' }) {
  const p = t.phone, lost = view === 'lost' || view === 'paper';
  return (
    <div className="device">
      <motion.div className="phone" animate={lost ? { rotate: -9, y: 26, opacity: 0.35 } : { rotate: 0, y: 0, opacity: 1 }} transition={settle}>
        <motion.div layout className="island" transition={settle}>{view === 'approved' && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{p.ok}</motion.span>}{lost && <span>{p.lost}</span>}</motion.div>
        <div className="screen">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={lost ? 'lost' : view} className="card" initial={{ opacity: 0, y: 24, filter: 'blur(3px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
              {view === 'request' ? <>
                <h3>{p.req}</h3>
                <div className="ask"><M value={amount} /> <i>{unit}</i></div>
                <dl><dt>{p.to}</dt><dd>{t.supplier}<br /><span className="mono">{demo && short(demo.supplier)}</span></dd></dl>
                <p className="match">{p.match}</p>
                <Slide label={busy ? t.busy.pay : p.slide} tapLabel={p.tap} buttonRef={buttonRef} pen={pen} onDone={onApprove} disabled={busy} />
              </> : view === 'approved' ? <div className="center"><Tick /><h3>{p.ok}</h3></div>
                : <div className="center"><span className={`mark ${view}`}><svg viewBox="0 0 126 46"><path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg></span><h3>{lost ? p.lost : p.idle}</h3></div>}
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
