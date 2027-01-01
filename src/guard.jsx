// The protective lines on the order, and what they do: they run out from the Safe when Countersign is turned on,
// hold the order while a countersignature is missing, and let go when there is one.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { animate, useMotionValue, useMotionValueEvent, useReducedMotion } from 'motion/react';
import { numbers, seal, weave } from './weave.js';

/** Where an element is inside `root`, without the pull and the tilt that are on `root` itself. */
function box(el, root) { let x = 0, y = 0, e = el; while (e && e !== root) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return [x, y, el.offsetWidth, el.offsetHeight]; }
const read = (half) => ({ w: half.offsetWidth, h: half.offsetHeight, clear: [...half.querySelectorAll('[data-clear]')].map((e) => box(e, half)), seal: half.querySelector('[data-seal]') && box(half.querySelector('[data-seal]'), half) });

/** Calls `look` now, and again whenever the words on these elements or their size change. */
function watch(els, look) {
  const ro = new ResizeObserver(look), all = () => els.forEach((el) => { ro.observe(el); el.querySelectorAll('[data-clear]').forEach((e) => ro.observe(e)); }), mo = new MutationObserver(() => { all(); look(); });
  els.forEach((el) => mo.observe(el, { childList: true, subtree: true })); all(); look();
  return () => { ro.disconnect(); mo.disconnect(); };
}
const same = (now) => (was) => (JSON.stringify(was) === JSON.stringify(now) ? was : now);

/** Measures the two halves of an order. */
export function useSheet(order, down, parts = ['.stub', '.face']) {
  const [size, setSize] = useState(null);
  useLayoutEffect(() => {
    const halves = [...order.current.querySelectorAll(parts.map((p) => `:scope > ${p}`).join())];
    return watch(halves, () => setSize(same(halves.map(read))));
  }, [down]);
  return size;
}

/** @param key the public key, or the numbers already read from one */
export function useWeave(size, key, down) {
  const n = useMemo(() => (typeof key === 'string' ? numbers(key) : key || null), [key]), [a, b] = size || [];
  const shape = a && { cut: down ? a.h : a.w, length: down ? a.h + b.h : a.w + b.w, across: down ? a.w : a.h, down };
  return useMemo(() => shape && { n, plain: weave(null, { ...shape, gap: 16 }), own: n && weave(n, shape) }, [n, shape?.cut, shape?.length, shape?.across, down]);
}

/** One half of the lines. They leave the amount, the address and the status free. */
export function Lines({ side, sheet, lines, on, children }) {
  const id = useId();
  if (!sheet || !lines) return null;
  return (
    <svg className={`weave of-${side}`} width={sheet.w} height={sheet.h} aria-hidden="true">
      <filter id={`${id}b`} x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="5" /></filter>
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width={sheet.w} height={sheet.h}><rect width={sheet.w} height={sheet.h} fill="#fff" /><g filter={`url(#${id}b)`}>{sheet.clear.map(([x, y, w, h], i) => <rect key={i} x={x - 10} y={y - 5} width={w + 20} height={h + 10} rx="10" />)}</g></mask>
      <g mask={`url(#${id})`}>
        <path className="plain" d={lines.plain.map((l) => l[side]).join('')} />
        {on && lines.own && <g className="own">{lines.own.map((l, i) => <path key={i} pathLength="1" d={l[side]} style={{ '--i': i }} />)}</g>}
        {children}
      </g>
    </svg>
  );
}

/** One sheet that is not torn: lines drawn from `n`, or ordinary ones. It fills the element it is in. */
export function Field({ n }) {
  const at = useRef(null), [size, setSize] = useState(null);
  useLayoutEffect(() => {
    const el = at.current.parentElement;
    return watch([el], () => { const now = read(el); setSize(now.w && now.h ? same(now) : null); }); // no size yet: it is in a dialog that is still closed
  }, []);
  const lines = useMemo(() => { if (!size) return null; const shape = { cut: 0, length: size.w, across: size.h }; return { plain: weave(null, shape), own: n && weave(n, shape) }; }, [n, size?.w, size?.h]);
  return <div ref={at} className={`sheet ${n ? 'guarded' : ''}`}><Lines side="order" sheet={size} lines={lines} on={!!n} /></div>;
}

/** What is seen between the two halves when the order is pulled: the same lines, still whole. */
export const Threads = ({ sheet, lines, down }) => (
  <svg className="threads" aria-hidden="true" style={down ? { left: 0, top: sheet[0].h - 20, width: sheet[0].w, height: 40 } : { left: sheet[0].w - 20, top: 0, width: 40, height: sheet[0].h }}><path d={lines.own.map((l) => (down ? `M${l.at} 0V40` : `M0 ${l.at}H40`)).join('')} /></svg>
);

/** Six rings, one for each part of the key. The countersignature turns them home, at the speed of the thumb. */
export function Seal({ n, at, pen, done, seconds }) {
  const [x, y, w, h] = at, size = Math.min(92, w * 0.42), rings = useMemo(() => seal(n, size), [n, size]), g = useRef(null), home = useMotionValue(0), calm = useReducedMotion();
  const turn = (v) => rings.forEach((r, i) => g.current?.children[i]?.setAttribute('transform', `rotate(${(r.turn * (1 - v)).toFixed(2)})`));
  useMotionValueEvent(home, 'change', turn);
  useLayoutEffect(() => turn(home.get()), [rings]);
  useEffect(() => {
    if (done) { const a = animate(home, 1, { duration: calm ? 0 : seconds, ease: [0.4, 0, 0.2, 1] }); return () => a.stop(); }
    if (pen) { home.set(pen.get()); return pen.on('change', (v) => home.set(v)); }
    const a = animate(home, 0, { duration: calm ? 0 : 0.4 }); return () => a.stop();
  }, [done, pen]);
  return <g className={`seal ${done ? 'done' : ''}`} transform={`translate(${x + w - size * 0.78} ${y + h - size * 0.66}) rotate(-52)`}><g ref={g}>{rings.map((r, i) => <path key={i} d={r.d} />)}</g></g>;
}
