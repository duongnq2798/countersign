// "What would a thief have to steal?": the visitor takes any of five keys, and X Layer says if the money goes.
// Every answer comes from the real contracts (bench.js). The words below it only explain the answer that came.
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import { FUNDS } from './funds.js';
import { Lines, Seal, Threads, useSheet, useWeave } from './guard.jsx';
import { Cross, SIGNS, Sign, inked, settle } from './parts.jsx';
import { Money, SLOW, TEAR, useMedia, workerPq } from './show.jsx';
import sample from './sample-lines.json';

const KINDS = ['owner', 'owner', 'phone', 'phone', 'paper'], VIOLET = '#5a1fe0';
/** Which story the keys tell under this rule. It is used for the words only, never for the answer. */
const plot = ([o1, o2, p1, p2, paper], both) => {
  const phones = p1 + p2, any = phones || paper;
  if (!(o1 && o2)) return any ? (o1 || o2 ? 'almost' : 'few') : o1 || o2 ? (both ? 'owner2' : 'owner') : 'none';
  if (paper) return both ? 'paper2' : 'paper';
  return both ? ['owners2', 'half', 'phones'][phones] : ['owners', 'phone', 'spare'][phones];
}, PAYS = ['paper', 'paper2', 'phones', 'phone', 'spare'];

export function Steal({ t: all }) {
  const t = all.steal, box = useRef(null), root = useRef(null), near = useInView(box, { once: true, margin: '500px' }), seen = useInView(root, { once: true, margin: '-25% 0px -25%' }), calm = useReducedMotion();
  const [held, setHeld] = useState([true, true, false, false, false]), [both, setBoth] = useState(false), [answer, setAnswer] = useState(null), [fail, setFail] = useState(false), [gone, setGone] = useState(false), [key, setKey] = useState(null), [again, setAgain] = useState(0);
  const bench = useRef(null), turn = useRef(0), pq = useRef(null), head = useRef(null), story = plot(held, both);
  const connect = () => { pq.current?.stop(); pq.current = workerPq(); const mine = pq.current, b = Promise.all([import('./bench.js'), import('./contracts.json')]).then(([m, c]) => m.createBench(c.default, mine)); bench.current = b; b.then((x) => bench.current === b && setKey(x.key), () => {}); };

  useEffect(() => { if (near) connect(); return () => { pq.current?.stop(); pq.current = bench.current = null; }; }, [near]);
  useEffect(() => {
    const me = ++turn.current, now = () => turn.current === me; setAnswer(null); setGone(false); setFail(false);
    if (!seen || story === 'none') return;
    const id = setTimeout(async () => {
      try {
        const [o1, o2, p1, p2, paper] = held, slow = paper && !calm && new Promise((r) => setTimeout(r, SLOW * 1000));
        const [a] = await Promise.all([inked(bench.current.then((b) => b.steal({ owners: [o1, o2], phones: [p1, p2], paper }, both))), slow]);
        if (!now()) return;
        if (a.taken !== PAYS.includes(story)) throw new Error(`X Layer said ${a.reason || 'taken'}, and the words say ${story}`); // never words that the answer does not carry
        setAnswer(a);
        if (a.taken) setTimeout(() => now() && setGone(true), TEAR);
      } catch (e) { if (now()) { console.error(e); setFail(true); } }
    }, 60);
    return () => clearTimeout(id);
  }, [held, both, seen, again]);

  const down = useMedia('(max-width:620px)');
  const take = (i) => {
    setHeld((h) => h.map((x, k) => (k === i ? !x : x)));
    // On a phone the answer may stand below the screen.
    if (down && head.current.getBoundingClientRect().top > innerHeight - 80) document.querySelector('.loot').scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  };
  /** The button goes away while X Layer is asked, so the heading takes the focus and the place is kept. */
  const stay = (act) => () => { head.current.focus({ preventScroll: true }); act(); };
  const retry = () => { connect(); setAgain((n) => n + 1); };
  const [title, why, next] = answer ? t.end[story] : story === 'none' ? t.end.none : [t.asking, t.askingHow];
  const nudge = { owners: () => take(2), owners2: () => take(2), phone: () => setBoth(true), spare: () => setBoth(true), half: () => take(held[2] ? 3 : 2) }[story];

  // ---- the order
  const size = useSheet(root, down), lines = useWeave(size, key || sample, down), own = lines?.own;
  const [o1, o2, p1, p2, paper] = held, refused = answer && !answer.taken, pull = !answer && seen && story !== 'none';
  const pose = gone ? (down ? { x: 4, y: 12, rotate: 0.9 } : { x: 17, y: -3, rotate: 0.5 }) : refused ? { x: [5, -5, 3, 0], y: 0, rotate: 0 } : pull ? { x: down ? 0 : 7, y: down ? 6 : 0, rotate: 0 } : { x: 0, y: 0, rotate: 0 };
  const signed = paper ? [[SIGNS.length - 1, t.paperLine, SLOW]] : both ? [p1 && [2, t.counter(1)], p2 && [0, t.counter(2)]] : [(p1 || p2) && [p1 ? 2 : 0, all.counter]];
  const names = paper ? [t.paperLine] : both ? [t.counter(1), t.counter(2)] : [all.counter], full = signed.every(Boolean);
  return (
    <section id="how" className="band steal" ref={box}>
      <h2>{t.h}</h2><p className="sub">{t.d}</p>
      <div className="loot" role="group" aria-label={t.h}>
        {KINDS.map((kind, i) => <button key={i} type="button" className={kind} aria-pressed={held[i]} onClick={() => take(i)}><b>{t.keys[i][0]}</b><span>{t.keys[i][1]}</span>{kind === 'paper' && <i className="ruled" aria-hidden="true" />}<em>{held[i] ? t.held : t.take}</em></button>)}
      </div>
      <div className={`order ${own ? 'guarded' : ''} ${gone ? 'let-go' : refused ? 'holds' : pull ? 'taut' : ''} ${names.length > 1 ? 'two' : ''}`} ref={root}>
        {own && !gone && <Threads sheet={size} lines={lines} down={down} />}
        <div className="stub">
          <Lines side="safe" sheet={size?.[0]} lines={lines} on />
          <div className="held" data-clear><span>{all.inSafe}</span><b><Money value={gone ? 0n : FUNDS} /></b><i>USDT0</i></div>
          <dl data-clear><div className={`thief ${gone ? 'has' : ''}`}><dt>{all.withThief}</dt><dd><Money value={gone ? FUNDS : 0n} /></dd></div></dl>
        </div>
        <motion.div className="face" initial={false} animate={pose} transition={refused ? { duration: 0.22, delay: 0.18 } : gone ? { type: 'spring', bounce: 0.12, duration: 0.6 } : settle}>
          <Lines side="order" sheet={size?.[1]} lines={lines} on>{own && size[1].seal && <Seal n={lines.n} at={size[1].seal} done={full} seconds={paper ? SLOW : 0.45} />}</Lines>
          <div className="o-main">
            <div data-clear><small>{all.payTo}</small><strong>{all.thief}</strong></div>
            <div className="o-amt" data-clear><small>{all.amount}</small><strong className="big">5,000 <i>USDT0</i></strong></div>
          </div>
          <div className="o-lines">
            {[o1, o2].map((on, i) => <div key={i} className={`o-line ${refused && !on ? 'bad' : ''}`}><div className="ink">{refused && !on && <em data-clear>{all.waiting}</em>}<AnimatePresence>{on && <motion.div key="s" exit={{ opacity: 0 }} transition={{ duration: 0.15 }}><Sign i={i} /></motion.div>}</AnimatePresence></div><span data-clear>{all.key(i + 1)}</span></div>)}
            {names.map((name, i) => <div key={i} className={`o-line third ${refused && !signed[i] ? 'bad' : ''}`}>
              <div className="ink" data-seal={i === names.length - 1 ? '' : undefined}><Cross />{signed[i] ? <Sign key={`${signed[i][0]}${paper}`} i={signed[i][0]} ink={VIOLET} time={signed[i][2]} /> : <em data-clear>{refused ? all.waiting : ''}</em>}</div><span data-clear>{name}</span></div>)}
          </div>
          <AnimatePresence>{answer && <motion.div key={turn.current} className={`stamp ${refused ? 'refused' : 'paid taken'}`} initial={{ opacity: 0, scale: 1.8, rotate: -11 }} animate={{ opacity: 1, scale: [1.8, 0.94, 1], rotate: -4 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.4, opacity: { duration: 0.12 }, rotate: { duration: 0.18 }, scale: { duration: 0.4, times: [0, 0.45, 1], ease: [[0.6, 0, 0.9, 0.5], 'easeOut'] } }}>{refused ? all.refused : t.taken}</motion.div>}</AnimatePresence>
        </motion.div>
      </div>
      <div className="ruling">
        <div className="say" aria-live="polite"><h3 ref={head} tabIndex={-1}>{fail ? t.fail[0] : title}</h3><p>{fail ? t.fail[1] : why}</p>
          {fail ? <button type="button" className="go" onClick={stay(retry)}>{all.retry}</button> : answer && next && nudge && <button type="button" className="go" onClick={stay(nudge)}>{next}</button>}</div>
        <fieldset><legend>{t.rule}</legend>{[false, true].map((v) => <label key={String(v)}><input type="radio" name="rule" checked={both === v} onChange={() => setBoth(v)} /><span>{t.rules[+v]}</span></label>)}
          <p className="fine">{answer ? t.from(answer.block.toLocaleString('en-US')) : t.sim}</p></fieldset>
      </div>
    </section>
  );
}
