// The payment order and the phone, shared by the simulation and the mainnet demo.
import { useEffect } from 'react';
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react';
import { short } from './chain.js';
import { Pattern, SIGNS, Sign, Slide, Tick, spring } from './parts.jsx';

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
  useEffect(() => { const c = animate(mv, Number(value) / 1e6, { duration: 0.6, ease: [0.22, 1, 0.36, 1] }); return () => c.stop(); }, [value, mv]);
  return <motion.span className="num">{shown}</motion.span>;
}

export function Cheque({ t, demo, order, on, shake, money: M = Money, unit = 'USDT0' }) {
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
        <div className="c-amt"><small>{change ? t.action : t.amount}</small>{order.label ? <strong className="c-label">{order.label}</strong> : <strong className="big"><M value={order.amount} /> <i>{unit}</i></strong>}</div>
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

export function Phone({ t, demo, view, amount, busy, onApprove, buttonRef, signed, money: M = Money, unit = 'USDT0' }) {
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
                <div className="ask"><M value={amount} /> <i>{unit}</i></div>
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
