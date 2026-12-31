// Visual parts shared by the demo and the app.
import { useEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from 'motion/react';

/** For what a finger threw. Everything else settles without a bounce. */
export const spring = { type: 'spring', stiffness: 420, damping: 34 };
export const settle = { type: 'spring', bounce: 0, duration: 0.4 };

export const SIGNS = [
  'M4 34C16 6 26 4 22 26s12 14 18-2 12-10 10 4 12 8 18-6 12-6 12 4 14 4 34-8',
  'M6 24c12-22 24-18 16 2S14 44 30 26 52 6 50 22s10 14 16 2 12-12 14 0 16 6 40-4',
  'M4 30C12 4 30 2 26 20S10 44 24 34 46 8 54 12s-10 24 0 22 14-22 22-20-4 20 6 18 12-14 18-12 0 12 34 2',
];
/** Two people do not sign at the same moment: the second starts when the first is nearly done. SIGNED is when both are. */
const WRITE = { duration: 0.5, ease: [0.77, 0, 0.175, 1] };
const SIGNED = 1250;
/** Holds a result back until the ink is dry, so the stamp never lands on a half-written signature. */
export const inked = async (work) => (await Promise.all([work, new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SIGNED))]))[0];
export function Sign({ i, ink, after = 0, time = WRITE.duration }) {
  const calm = useReducedMotion();
  return (
    <svg viewBox="0 0 126 46" aria-hidden="true">
      <motion.path d={SIGNS[i]} fill="none" stroke={ink || 'currentColor'} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" initial={calm ? false : { pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ ...WRITE, duration: time, delay: after, opacity: { duration: 0.01, delay: after } }} />
    </svg>
  );
}

// Security-paper pattern: a spirograph rosette and a wave field, computed once.
const ROSETTE = Array.from({ length: 3 }, (_, r) => {
  const R = 118 - r * 26, k = 9 + r * 4, a = 26 - r * 5;
  return Array.from({ length: 721 }, (_, i) => { const t = (i / 720) * Math.PI * 2, d = R + a * Math.sin(k * t) * Math.cos((k - 4) * t * 2); return `${i ? 'L' : 'M'}${(d * Math.cos(t)).toFixed(1)} ${(d * Math.sin(t)).toFixed(1)}`; }).join('') + 'Z';
});
const WAVES = Array.from({ length: 15 }, (_, j) => Array.from({ length: 81 }, (_, i) => `${i ? 'L' : 'M'}${i * 10} ${(18 + j * 26 + 13 * Math.sin(i / 4 + j * 0.55) + 6 * Math.sin(i / 1.7 - j)).toFixed(1)}`).join(''));
export const Pattern = () => (
  <svg className="pattern" viewBox="0 0 800 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <g fill="none" stroke="#5a2bd6" strokeWidth=".9">{WAVES.map((d, i) => <path key={i} d={d} opacity=".2" />)}<g transform="translate(640 150)" opacity=".42">{ROSETTE.map((d, i) => <path key={i} d={d} />)}</g></g>
  </svg>
);

/** `pen`, when given, follows the thumb from 0 to 1, so something else can be written at the same speed. */
export function Slide({ label, press, tapLabel, onDone, disabled, buttonRef, pen }) {
  const [armed, setArmed] = useState(false), moved = useRef(false);
  useEffect(() => { if (!armed) return; const id = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(id); }, [armed]);
  const track = useRef(null), from = useRef(null), calm = useReducedMotion(), x = useMotionValue(0), [w, setW] = useState(200);
  useEffect(() => { const ro = new ResizeObserver(() => track.current && setW(track.current.clientWidth - 60)); ro.observe(track.current); return () => ro.disconnect(); }, []);
  const fade = useTransform(x, [0, w * 0.6], [1, 0]), fill = useTransform(x, (v) => v + 56);
  useMotionValueEvent(x, 'change', (v) => pen?.set(Math.max(0, Math.min(1, v / w))));
  const finish = async () => { setArmed(false); animate(x, w, { duration: calm ? 0 : 0.15 }); await onDone(); if (track.current) animate(x, 0, spring); };
  const at = (e) => Math.max(0, Math.min(w, e.clientX - from.current));
  const drop = (e) => { if (from.current === null) return; const v = at(e); from.current = null; v > w * 0.82 ? finish() : animate(x, 0, spring); };
  return (
    <div className="slide" ref={track}>
      <motion.div className="fill" style={{ width: fill }} />
      <motion.span className={disabled ? 'busy' : ''} style={{ opacity: disabled ? 1 : fade }}>{armed ? tapLabel : label}</motion.span>
      <motion.button ref={buttonRef} type="button" aria-label={armed ? tapLabel : press || label} aria-disabled={disabled} style={{ x }} whileTap={{ scale: 0.96 }}
        onPointerDown={(e) => { if (disabled || e.button || !e.nativeEvent.isTrusted) return; /* Motion fakes this event for the Enter key */ x.stop(); moved.current = false; from.current = e.clientX - x.get(); e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (from.current === null) return; const v = at(e); if (v > 6) moved.current = true; x.set(v); }} onPointerUp={drop}
        onPointerCancel={() => { from.current = null; animate(x, 0, spring); }}
        // Keyboard and screen readers click without a pointer (detail 0). A tap must be repeated, so a stray one does nothing.
        onClick={(e) => { if (disabled || moved.current) return; e.detail === 0 || armed ? finish() : setArmed(true); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </motion.button>
    </div>
  );
}

/** For the big button. It stays in one place between steps, so a double click or a held key must not press the next step's button too. */
export const once = (fn) => ({ onClick: (e) => { if (e.detail < 2) fn(); }, onKeyDown: (e) => { if (e.repeat && e.key === 'Enter') e.preventDefault(); } });

export const Tick = () => <svg className="tick" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25" /><motion.path d="M15 27l8 8 15-17" fill="none" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.4, delay: 0.15 }} /></svg>;
