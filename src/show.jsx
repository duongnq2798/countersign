// The payment order and the phone, shared by the simulation and the mainnet demo.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from 'motion/react';
import { short } from './chain.js';
import { Lines, Seal, Threads, useSheet, useWeave } from './guard.jsx';
import { Cross, SIGNS, Sign, Slide, Tick, settle, spring } from './parts.jsx';

export function workerPq() {
  const w = new Worker(new URL('./pq.worker.js', import.meta.url), { type: 'module' });
  const open = new Map(); let n = 0;
  w.onmessage = ({ data }) => { const p = open.get(data.id); open.delete(data.id); data.error ? p.reject(new Error(data.error)) : p.resolve(data.ok); };
  w.onerror = (e) => { open.forEach((p) => p.reject(new Error(e.message || 'worker'))); open.clear(); };
  const ask = (fn) => (arg) => new Promise((resolve, reject) => { open.set(++n, { resolve, reject }); w.postMessage({ id: n, fn, arg }); });
  return { create: ask('create'), signMl: ask('signMl'), signSlh: ask('signSlh'), second: ask('second'), signMl2: ask('signMl2'), sample: ask('sample'), stop: () => w.terminate() };
}

/**
 * Brings the order back into view when it changes, if it is not already there. The delay lets the new step render first, because it changes the page height.
 * When the slider would then be below the screen, the phone's lower edge wins: it is the only thing to press.
 */
export const show = (stage) => setTimeout(() => {
  const s = stage.current, slide = s?.querySelector('.slide')?.closest('.device'), behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; if (!s) return;
  const wide = window.innerWidth > 900, // there the header, 68 px high, stays on the screen
    { top } = s.getBoundingClientRect(), end = slide ? slide.getBoundingClientRect().bottom + 16 : 0;
  if (wide && top >= 68 && end <= window.innerHeight) return;
  if (slide && (wide ? end : end - top + 8) > window.innerHeight) slide.scrollIntoView({ block: 'end', behavior }); else s.scrollIntoView({ block: 'start', behavior });
}, 80);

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
/** The paper key needs a few seconds to sign, so its line is written that slowly. In seconds. */
export const SLOW = 2.4;
/** The server does not know the screen, so it draws the wide one; the browser corrects it before the first paint it controls. */
export const useMedia = (q) => useSyncExternalStore((changed) => { const m = matchMedia(q); m.addEventListener('change', changed); return () => m.removeEventListener('change', changed); }, () => matchMedia(q).matches, () => false);
/** Written by the visitor's own thumb: `pen` runs from 0 to 1 with the slide. */
const Traced = ({ pen, word }) => {
  const opacity = useTransform(pen, [0, 0.02], [0, 1]), [begun, setBegun] = useState(false);
  useMotionValueEvent(pen, 'change', (v) => setBegun(v > 0.04));
  return <>{!begun && <em data-clear>{word}</em>}<svg className="traced" viewBox="0 0 126 46" aria-hidden="true"><motion.path d={SIGNS[2]} fill="none" stroke="#5a1fe0" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ pathLength: pen, opacity }} /></svg></>;
};

/** Said once X Layer has checked it. A signed USDT0 transfer is refused before the Safe looks at its owners' signatures, so nothing is said there. */
const Valid = ({ when, t }) => when && <motion.b initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, delay: HIT }}>{t.valid}</motion.b>;

/**
 * The Safe is the stub; the order hangs on it. Paid: it tears off and leaves. Refused: it pulls, and stays.
 * It is the same sheet through every scene; only what is written on it changes.
 * `made` is false while the Safe itself does not exist yet (the mainnet demo makes it on the first press).
 * order: { id, to, amount, label?, attack?, signed?, counter?, stamp?, torn?, traced?, slow? }
 * `signers`: what stands under the owners' lines, when there are not exactly two. `rows`: who can have the money.
 */
export function Order({ t, demo, order, on: turned, made = true, funds, pen, money: M = Money, unit = 'USDT0', signers = [t.key(1), t.key(2)], rows = ['thief', 'supplier'] }) {
  const root = useRef(null), on = turned && made, third = turned;
  const narrow = useMedia('(max-width:620px)'), tight = useMedia('(max-width:900px)'), names = { thief: [t.thief, demo && short(demo.thief)], supplier: [t.supplier, demo?.supplier && short(demo.supplier)], change: [t.thisSafe, demo && short(demo.safe)] };
  const change = order.to === 'change', refused = order.stamp === 'refused', pulling = order.signed && !order.stamp && order.to !== 'supplier';
  const status = !order.signed ? '' : !order.stamp ? t.pending : t.waiting, [name, address] = names[order.to];
  const pose = order.torn ? (narrow ? { x: 4, y: 12, rotate: 0.9 } : tight ? { x: 11, y: -2, rotate: 0.5 } : { x: 17, y: -3, rotate: 0.7 }) : refused ? { x: [5, -5, 3, 0], y: 0, rotate: 0 } : pulling ? { x: narrow ? 0 : 9, y: narrow ? 7 : 0, rotate: narrow ? 0 : 0.4 } : { x: 0, y: 0, rotate: 0 };
  const size = useSheet(root, narrow), lines = useWeave(size, demo?.key, narrow), own = on && lines?.own, hold = order.torn ? 'let-go' : refused ? 'holds' : pulling && own ? 'taut' : '';
  return (
    <div className={`order ${own ? 'guarded' : ''} ${hold}`} ref={root}>
      {own && !order.torn && <Threads sheet={size} lines={lines} down={narrow} />}
      <div className="stub">
        <Lines side="safe" sheet={size?.[0]} lines={lines} on={on} />
        <div className="held" data-clear><span>{t.inSafe}</span><b><M value={funds.safe} /></b><i>{unit}</i></div>
        <dl data-clear>{[['thief', t.withThief], ['supplier', t.withSupplier]].filter(([k]) => rows.includes(k)).map(([k, l]) => <div key={k} className={`${k} ${funds[k] ? 'has' : ''}`}><dt>{l}</dt><dd><M value={funds[k]} /></dd></div>)}</dl>
        <span className="mono stub-id" data-clear>Safe {demo ? short(demo.safe) : '…'}</span>
      </div>
      <motion.div className="face" initial={false} animate={pose} transition={refused ? { duration: 0.22, delay: HIT } : order.torn ? { type: 'spring', bounce: 0.12, duration: 0.6 } : settle}>
        <Lines side="order" sheet={size?.[1]} lines={lines} on={on}>{own && size[1].seal && <Seal n={lines.n} at={size[1].seal} pen={order.to === 'supplier' ? pen : null} done={!!order.counter} seconds={order.slow ? SLOW : 0.45} />}</Lines>
        <p className="o-title"><b data-clear>{change ? t.changeOrder : t.order}</b><span data-clear className={on ? 'is-on' : ''}>{!made ? t.noSafe : on ? t.isOn : t.isOff}</span></p>
        <div className="o-main">
          <div data-clear><small>{change ? t.target : t.payTo}</small><strong>{name}</strong><span className="mono">{address || '…'}</span></div>
          <div className="o-amt" data-clear><small>{change ? t.action : t.amount}</small>{order.label ? <strong className="o-label">{order.label}</strong> : <><strong className="big"><M value={order.amount} /> <i>{unit}</i></strong>{t.stake && <small className="stake">{t.stake}</small>}</>}</div>
        </div>
        <div className="o-lines">
          {signers.map((name, i) => <div key={i} className="o-line"><div className="ink">{order.signed && <Sign key={order.id} i={i} after={i * 0.38} />}</div><span data-clear>{name}<Valid when={order.signed && order.stamp && order.attack !== 'signed'} t={t} /></span></div>)}
          {!third && <p className="no-third" data-clear>{t.none}</p>}
          <AnimatePresence initial={false}>{third && <motion.div key="third" className={`o-line third ${refused ? 'bad' : ''}`} initial={{ opacity: 0, clipPath: 'inset(0 100% 0 0)' }} animate={{ opacity: 1, clipPath: 'inset(-20px -20px -20px -20px)' }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
            <div className="ink" data-seal><Cross />{order.counter ? order.traced ? <svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[2]} fill="none" stroke="#5a1fe0" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg> : <Sign key={order.id + 'c'} i={2} ink="#5a1fe0" time={order.slow ? SLOW : undefined} /> : pen && order.to === 'supplier' ? <Traced pen={pen} word={status} /> : <em data-clear>{status}</em>}</div><span data-clear>{t.counter}<Valid when={order.counter && order.stamp} t={t} /></span>
          </motion.div>}</AnimatePresence>
        </div>
        <AnimatePresence>
          {order.stamp && <motion.div key={order.id + order.stamp} className={`stamp ${order.stamp} ${order.attack ? 'taken' : ''}`} initial={{ opacity: 0, scale: 1.8, rotate: -11 }} animate={{ opacity: 1, scale: [1.8, 0.94, 1], rotate: -4 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.4, opacity: { duration: 0.12 }, rotate: { duration: HIT }, scale: { duration: 0.4, times: [0, 0.45, 1], ease: [[0.6, 0, 0.9, 0.5], 'easeOut'] } }}>{refused ? t.refused : change ? t.accepted : t.paid}</motion.div>}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

// ------------------------------------------------------------------ what the visitor holds
/** The two stolen keys. Before they exist (the mainnet demo makes them on the first press) the tags are blank. */
export function Keys({ t, owners, press = 0 }) {
  const beside = !useMedia('(max-width:900px)');
  return (
    <div className="keys">
      <h3>{t.stolen}</h3>
      {/* each key leans towards the order while its own signature is written */}
      {[0, 1].map((i) => <div key={i} className="tag"><motion.div key={press} className="lean" initial={false} animate={press && beside ? { x: [0, -16, 0] } : { x: 0 }} transition={{ duration: 0.5, delay: i * 0.38 }}><b>{t.key(i + 1)}</b><code>{owners ? owners[i].key : t.noKey}</code></motion.div></div>)}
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

export function Phone({ t, demo, view, amount, busy, error, onApprove, buttonRef, pen, money: M = Money, unit = 'USDT0' }) {
  const p = t.phone, lost = view === 'lost' || view === 'paper', small = useMedia('(max-width:900px)');
  return (
    <div className="device">
      <motion.div className="phone" initial={false} animate={lost ? { rotate: small ? -1 : -4, x: small ? 0 : 6, y: small ? 0 : 18, filter: 'brightness(0.38)' } : { rotate: 0, x: 0, y: 0, filter: 'brightness(1)' }} transition={settle}>
        <motion.div layout className="island" transition={settle}>{view === 'approved' && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{p.ok}</motion.span>}{lost && <span>{p.lost}</span>}</motion.div>
        <div className="screen">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={lost ? 'lost' : view} className="card" initial={{ opacity: 0, y: 24, filter: 'blur(3px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
              {view === 'request' ? <>
                <h3>{p.req}</h3>
                <div className="ask"><M value={amount} /> <i>{unit}</i></div>
                <dl><dt>{p.to}</dt><dd>{t.supplier}<br /><span className="mono">{demo && short(demo.supplier)}</span></dd></dl>
                <p className="match">{p.match}</p>
                {error && <p className="oops" role="alert">{error}</p>}
                <Slide label={busy ? t.busy.pay : p.slide} press={p.press} tapLabel={p.tap} buttonRef={buttonRef} pen={pen} onDone={onApprove} disabled={busy} />
              </> : view === 'approved' ? <div className="center"><Tick /><h3>{p.ok}</h3></div>
                : <div className="center"><span className={`mark ${view}`}><svg viewBox="0 0 126 46"><path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg></span><h3>{lost ? p.lost : p.idle}</h3></div>}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
      <AnimatePresence>
        {view === 'paper' && <motion.div className="slip" initial={{ y: 160, rotate: 14, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={spring}>
          <b>{p.paper}</b><Words /><span>{p.words}</span>
        </motion.div>}
      </AnimatePresence>
    </div>
  );
}
/** The paper key is 24 written words. Here they are only lines: these are not anyone's words. */
export const Words = () => <ol className="words" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <li key={i} style={{ '--l': `${38 + ((i * 37) % 45)}%` }} />)}</ol>;
