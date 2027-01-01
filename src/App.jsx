'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useInView, useMotionValue, useReducedMotion } from 'motion/react';
import { formatEther, getAddress, isAddress, pad, recoverAddress, slice, toFunctionSelector } from 'viem';
import contracts from './contracts.json';
import live from './console/addresses.json';
import { PROOF, SAMPLE as PROTECTED } from './console/sample.js';
import ledger from '../deployments/ledger.json';
import { CallError, EXPLORER, call, rpc, short } from './chain.js';
import { EOA_POLICY } from '../core/okx.js';
import { OLD_KEY } from './old-key.js';
import { checkSafe } from './check.js';
import { Field, Lines, useSheet, useWeave } from './guard.jsx';
import lines from './sample-lines.json';
import { FUNDS, createDemo } from './demo.js';
import { Foot, Head } from './frame.jsx';
import { MODEL, REPO, SOURCE, TX, X } from './links.js';
import { Cross, SIGNS, inked, once } from './parts.jsx';
import { Attacks, Hand, Keys, Order, Phone, SLOW, TEAR, show, useMedia, workerPq } from './show.jsx';
import { text } from './text.js';

const EXAMPLE = '0x4dFf9b5B0143E642a3F63a5bcf2d1C328e600bf8'.toLowerCase();
const PAY = [250_000000n, 100_000000n];
/** X Layer's built-in signature checks live at this address, ending in 0100 for ML-DSA-65 and 0101 for SLH-DSA. */
const VERIFIER = '0x786C61796572000000000000000000000000';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------ demo
const VIEWS = ['', '', '', 'request', 'approved', 'paper', 'paper'], KINDS = ['drain', 'signed', 'guard'];
function Demo({ t }) {
  const [demo, setDemo] = useState(null), [fail, setFail] = useState(''), [run, setRun] = useState(0);
  const [step, setStep] = useState(0), [busy, setBusy] = useState(''), [log, setLog] = useState([]), [attack, setAttack] = useState('drain'), [tried, setTried] = useState({}), [verdict, setVerdict] = useState(null);
  const [funds, setFunds] = useState({ safe: FUNDS, thief: 0n, supplier: 0n });
  const [order, setOrder] = useState({ id: 0, to: 'thief', amount: FUNDS }), [settled, setSettled] = useState(true);
  const mine = useRef(null), n = useRef(1), ready = useRef(null), stage = useRef(null), goRef = useRef(null), slideRef = useRef(null), moved = useRef(false), pen = useMotionValue(0), still = useReducedMotion();

  // Buttons come and go between steps; keep keyboard focus on the next thing to press.
  useEffect(() => { if (moved.current) (step === 3 ? slideRef : goRef).current?.focus({ preventScroll: true }); moved.current = step > 0; }, [step]);

  /** Also pressed again by the big button after X Layer was away. */
  const connect = () => {
    const pq = mine.current, p = createDemo(contracts, pq).then((d) => { if (mine.current === pq) setDemo(d); return d; });
    ready.current = p; p.catch(() => mine.current === pq && setFail('connect'));
  };
  useEffect(() => {
    const pq = workerPq(); mine.current = pq;
    setDemo(null); setFail(''); setStep(0); setLog([]); setTried({}); setVerdict(null); setSettled(true); setAttack('drain'); setBusy(''); setFunds({ safe: FUNDS, thief: 0n, supplier: 0n }); setOrder({ id: n.current++, to: 'thief', amount: FUNDS });
    connect();
    return () => { mine.current = null; pq.stop(); };
  }, [run]);

  // A press from before this code had arrived (app/layout.jsx).
  useEffect(() => { window.awake = true; const d = document.documentElement.dataset; if (d.early) setTimeout(() => { if (!d.early) return; delete d.early; steal('drain'); }); }, []);

  const act = useCallback(async (kind, work) => {
    setBusy(kind); setFail('');
    try { return await work(); } catch (e) { console.error(e); setFail(demo ? 'call' : 'connect'); return null; } finally { setBusy(''); }
  }, [demo]);
  const note = (name, r) => setLog((l) => [{ id: n.current++, name, ...r }, ...l]);

  /** The stamp first. Then, if it was paid, the order tears off and the money goes with it. */
  async function land(o, r) {
    setOrder({ ...o, stamp: r.ok ? 'paid' : 'refused' });
    if (r.ok && o.amount) { await new Promise((next) => setTimeout(next, still ? 0 : TEAR)); setOrder({ ...o, stamp: 'paid', torn: true }); }
    setFunds(r.balances);
  }
  async function steal(kind) {
    if (!demo && fail === 'connect') connect();
    const amount = kind === 'guard' ? 0n : funds.thief ? FUNDS : funds.safe;
    const o = { id: n.current++, to: amount ? 'thief' : 'change', amount, attack: kind, signed: true };
    setSettled(false); setVerdict(null); setOrder(o); show(stage);
    const r = await act('steal', async () => { const x = await inked(ready.current.then((d) => d.steal(kind))); note({ kind }, x); await land(o, x); return x; });
    setSettled(true);
    if (!r) return setOrder({ ...o, signed: false });
    if (step === 0 && r.ok) setStep(1);
    if (step === 2) { setTried((x) => ({ ...x, [kind]: !r.ok })); setVerdict({ kind, ok: r.ok }); }
  }
  async function turnOn() {
    // The rewind is seen at once: the order goes back on its Safe and the money with it.
    const was = [order, funds]; show(stage); setOrder({ id: n.current++, to: 'thief', amount: FUNDS }); setFunds({ safe: FUNDS, thief: 0n, supplier: 0n });
    const r = await act('on', () => demo.turnOn());
    if (r) note({ kind: 'on' }, r);
    if (!r?.ok) { setOrder(was[0]); setFunds(was[1]); return r && setFail('call'); }
    setFunds(r.balances); setStep(2);
  }
  function askPay(i) { pen.set(0); setOrder({ id: n.current++, to: 'supplier', amount: PAY[i], signed: true }); setStep(i ? 5 : 3); show(stage); }
  async function pay(i, key) {
    if (i) show(stage);
    const o = { ...order, counter: true, traced: !i, slow: !!i };
    if (i) setOrder(o); // written while the paper key signs
    const r = await act(key === 'paper' ? 'paper' : 'pay', async () => {
      const [x] = await Promise.all([demo.pay(PAY[i], key), i && !still && new Promise((next) => setTimeout(next, SLOW * 1000))]); note({ kind: key, ms: x.signMs, bytes: x.signatureBytes }, x);
      if (!x.ok) return x;
      await land(o, x); return x;
    });
    if (!r?.ok) { setOrder({ ...order, id: n.current++ }); return r && setFail('call'); }
    setStep(i ? 6 : 4);
  }

  const checkMine = () => { document.getElementById('check').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' }); document.getElementById('safe').focus({ preventScroll: true }); };
  const s = t.steps[step], on = step >= 2;
  const primary = [() => steal('drain'), turnOn, () => (tried.drain || tried.signed || tried.guard ? askPay(0) : steal('drain')), null, () => askPay(1), () => pay(1, 'paper'), live.payer ? null : checkMine][step];
  const shown = order.attack && !order.amount ? { ...order, label: t.attacks[order.attack] } : order;
  const logName = (x) => (typeof t.logNames[x.kind] === 'function' ? t.logNames[x.kind](x.ms, x.bytes.toLocaleString('en-US')) : t.logNames[x.kind]);
  const headline = step === 2 && verdict ? (verdict.ok ? t.accepted : t.heldTitle[verdict.kind]) : s.t;
  const beaten = Object.keys(tried).length > 0, off = (!demo && step > 0) || !!busy || !settled, hand = step < 2 ? 'keys' : step === 2 ? 'attacks' : 'phone', tap = (fn) => () => !off && fn();

  return (
    <section id="demo" className="band demo">
      <div className="intro"><h1><span>{t.h1[0]}</span> <span>{t.h1[1]} <span className="under-pen">{t.h1[2]}<svg viewBox="0 0 240 16" preserveAspectRatio="none" aria-hidden="true"><motion.path d="M4 10C40 4 78 3 118 6s78 5 118-2" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.7, delay: 0.25, ease: [0.65, 0, 0.35, 1] }} /></svg></span></span></h1><p>{t.lead}</p><p className="note">{t.simShort}</p></div>
      <div className="stage" ref={stage}>
        <Order t={t} demo={demo} order={shown} on={on} funds={funds} pen={step === 3 ? pen : null} />
        <Hand id={hand}>{hand === 'keys' ? <Keys t={t} owners={demo?.owners} /> : hand === 'attacks' ? <Attacks t={t} kinds={KINDS} chosen={attack} tried={tried} off={off} onPick={(k) => { setAttack(k); steal(k); }} />
          : <Phone t={t} demo={demo} view={VIEWS[step]} amount={PAY[0]} busy={!!busy} error={fail && t.failed} onApprove={() => pay(0, 'phone')} buttonRef={slideRef} pen={pen} />}</Hand>
        <div className="guide">
          <div className="say" aria-live="polite">
            <AnimatePresence mode="popLayout" initial={false}><motion.div key={`${step}${verdict?.kind || ''}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.25, delay: 0.09 }}><h2>{headline}</h2><p>{step === 2 && verdict && !verdict.ok ? t.held[verdict.kind] : s.d}</p></motion.div></AnimatePresence>
            {fail && step !== 3 && <p className="oops" role="alert">{fail === 'connect' ? t.connectFail : t.failed}</p>}
          </div>
          <div className="press">
            {primary && <button type="button" ref={goRef} className="go" data-early={step === 0 || undefined} aria-disabled={off} {...once(tap(primary))}>{busy ? (demo ? t.busy[busy] : t.preparing) : step === 2 && beaten ? t.toPay : s.b}</button>}
            {live.payer && step === 6 && <><a ref={goRef} className="go" href="/live">{t.real}</a><p className="fine">{t.realNote}</p></>}
            {step > 0 && <p className="fine">{live.payer && step === 6 && <button type="button" onClick={checkMine}>{s.b}</button>}<button type="button" aria-disabled={off} onClick={tap(() => setRun((x) => x + 1))}>{t.again}</button></p>}
          </div>
        </div>
      </div>
      {demo && log.length > 0 && <div className="answers"><h3>{t.log}</h3><div>
        <ul>{log.map((x) => <motion.li key={x.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}><b className={x.ok ? 'yes' : 'no'}>{x.ok ? t.answers.ok : t.answers.no}</b><span>{logName(x.name)}{x.reason && <code>{x.reason}</code>}</span><i>{x.gas.toLocaleString('en-US')} {t.gas}</i></motion.li>)}</ul>
        {t.sim(demo.block.toLocaleString('en-US')).map((x) => <p key={x} className="fine">{x}</p>)}<p className="fine">{t.simCode} <a href={EXPLORER + live.core} target="_blank" rel="noreferrer">{short(live.core)}</a>.</p></div></div>}
    </section>
  );
}

// ------------------------------------------------------------------ proof
// Safes that somebody else protected, as counted from X Layer by scripts/ledger.mjs. The newest one is shown and asked about.
const OUTSIDE = ledger.outside || [], NEWEST = OUTSIDE.at(-1), THEIRS = ledger.safes[NEWEST];

/** The same paper as above: what was paid is torn off, what was refused still hangs on its Safe. */
function Proof({ t: all }) {
  const t = all.proof;
  return (
    <section id="proof" className="band proof">
      <h2>{t.h}</h2><p className="sub">{t.d}</p>
      <ul>{THEIRS && <Ticket t={{ ...t, items: { theirs: t.theirs(OUTSIDE.length) }, date: day(THEIRS.protected) }} k="theirs" tx={THEIRS.tx} />}{PROOF.map(([k, tx, fee]) => <Ticket key={k} t={t} k={k} tx={tx} fee={fee} />)}</ul>
      <Ask t={t.ask} />
      <div className="acts">{live.payer && <a className="go" href="/live">{t.real}</a>}<a className={live.payer ? 'quiet' : 'go'} href={`/app#/${PROTECTED}/history`}>{t.open}</a><a className="quiet" href={SOURCE} target="_blank" rel="noreferrer">{t.source}</a><a className="quiet" href={REPO} target="_blank" rel="noreferrer">{t.repo}</a></div><p className="fine self">{t.self[0]} <code>npm run verify</code>{t.self[1]}</p>
    </section>
  );
}

const day = (d) => new Date(`${d}T00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const HALVES = ['.p-stub', '.p-face'];
/** The refused order carries the lines of the Safe it hung on, drawn from that Safe's key on X Layer (scripts/sample-lines.mjs). */
function Ticket({ t, k, tx, fee }) {
  const [what, word, how] = t.items[k], no = k === 'theft', root = useRef(null), down = useMedia('(max-width:620px)'), size = useSheet(root, down, HALVES), sheet = useWeave(no ? size : null, lines, down);
  return (
    <li className={no ? 'no' : k === 'theirs' ? 'whole' : ''}><a href={TX + tx} target="_blank" rel="noreferrer" ref={root} className={no ? 'guarded' : ''}>
      <span className="p-stub">{no && <Lines side="safe" sheet={size?.[0]} lines={sheet} on />}<b data-clear>{t.on}</b><span data-clear>{t.date}</span>{fee && <span data-clear>{t.fee(fee)}</span>}</span>
      <span className="p-face">{no && <Lines side="order" sheet={size?.[1]} lines={sheet} on />}<strong data-clear>{what}</strong>{no && <span className="p-lines" aria-hidden="true">{[0, 1].map((i) => <svg key={i} viewBox="0 0 126 46"><path d={SIGNS[i]} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>)}<i><Cross /></i></span>}
            <span className="p-word"><b>{word}</b><em data-clear>{how}</em></span><u data-clear>{t.see}</u></span></a></li>
  );
}

/** Questions that the visitor's own browser puts to X Layer, with the answer it got and the place to look for yourself. */
function Ask({ t }) {
  const [a, setA] = useState({}), [block, setBlock] = useState(0), [busy, setBusy] = useState(false), box = useRef(null), seen = useInView(box, { once: true, margin: '-80px' }), open = useRef(null);
  const go = useCallback(async () => {
    setBusy(true); setA({}); setBlock(0); open.current?.stop(); const pq = open.current = workerPq(), put = (k) => (v) => open.current === pq && setA((x) => ({ ...x, [k]: v }));
    const one = (k, work) => work().then(put(k), (e) => { console.warn(e); put(k)('fail'); });
    const guarded = (safe) => async () => BigInt(await call(live.core, toFunctionSelector('level(address)') + pad(safe).slice(2))) > 0n;
    const signature = (kind) => async () => { const s = await pq.sample(kind), [good, bad] = await Promise.all([call(s.to, s.good), call(s.to, s.bad)]); if (good === '0x' || bad === '0x') throw new Error('no verifier'); return BigInt(good) === 1n && BigInt(bad) === 0n; };
    // Three facts together: the signature is genuine (worked out here), the account's ordinary key is listed as off, and X Layer's own signature check refuses it.
    const off = async () => {
      const h = slice(OLD_KEY.data, 0, 32), signature = `${slice(OLD_KEY.data, 64)}${OLD_KEY.data.slice(128, 130)}`;
      const [who, listed, refused] = await Promise.all([recoverAddress({ hash: h, signature }), call(EOA_POLICY, toFunctionSelector('isEoaSignDisabled(address)') + pad(OLD_KEY.account).slice(2)), call(pad('0x1', { size: 20 }), OLD_KEY.data).then((x) => x === '0x', (e) => { if (e instanceof CallError) return true; throw e; })]);
      return who === OLD_KEY.account && BigInt(listed) === 1n && refused;
    };
    await Promise.all([one('off', off), rpc('eth_blockNumber', []).then((b) => setBlock(Number(b)), () => {}), one('safe', guarded(PROTECTED)), ...(NEWEST ? [one('theirs', guarded(NEWEST)), one('held', async () => formatEther(BigInt(await rpc('eth_getBalance', [NEWEST, 'latest']))))] : []), one('ml', signature('ml')), one('slh', signature('slh'))]);
    pq.stop(); if (open.current === pq) { open.current = null; setBusy(false); }
  }, []);
  useEffect(() => { if (seen) go(); return () => { open.current?.stop(); open.current = null; }; }, [seen, go]);
  const links = { off: TX + OLD_KEY.tx, safe: EXPLORER + PROTECTED, theirs: EXPLORER + NEWEST, ml: `${EXPLORER}${VERIFIER}0100`, slh: `${EXPLORER}${VERIFIER}0101`, source: SOURCE, tests: `${REPO}/blob/HEAD/test/v2/mutants.mjs` };
  return (
    <div className="asked" ref={box}>
      <div className="asked-top"><div><h3>{t.h}</h3><p>{t.d}</p></div><p className="fine">{block > 0 && t.at(block.toLocaleString('en-US'))} <button type="button" aria-disabled={busy} onClick={() => !busy && go()}>{busy ? t.wait : t.again}</button></p></div>
      <ul aria-live="polite">{Object.entries(t.rows).filter(([k]) => k !== 'theirs' || NEWEST).map(([k, [q, yes, how, see]]) => { const v = a[k], word = v === undefined ? t.wait : v === 'fail' ? '' : v ? yes : t.no; return (
        <li key={k} aria-atomic="true" className={v === true ? '' : 'open'}><span>{q}</span><strong>{word}</strong><em>{v === 'fail' ? t.fail : v === true ? how + (k === 'theirs' && Number(a.held) > 0 ? t.holds(a.held) : '') : ''}</em><a href={links[k]} target="_blank" rel="noreferrer">{see}</a></li>); })}</ul>
      <h4>{t.before}</h4>
      <ul className="before">{Object.entries(t.earlier).map(([k, [q, found, how, see]]) => <li key={k}><span>{q}</span><strong>{found}</strong><em>{how}</em><a href={links[k]} target="_blank" rel="noreferrer">{see}</a></li>)}</ul>
    </div>
  );
}

// ------------------------------------------------------------------ how it works: the bottom of the same order, close up
function How({ t: all }) {
  const t = all.how, Ink = ({ i }) => <svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[i]} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  return (
    <section id="how" className="band how"><h2>{t.h}</h2>
      <div className="close-up">
        {t.items.map(([h, d], i) => <div key={h} className={`part p${i}`}>
          <div className="on-paper" aria-hidden="true">{i === 1 && <Field n={lines} />}{i === 0 ? [0, 1].map((k) => <div key={k} className="o-line"><div className="ink"><Ink i={k} /></div><span>{all.key(k + 1)}</span></div>) : i === 1 ? <div className="o-line third"><div className="ink"><Cross /><Ink i={2} /></div><span data-clear>{all.counter}</span></div> : <div className="note-slip"><b>{t.paper}</b><span>{t.words}</span></div>}</div>
          <div className="part-note"><h3>{h}</h3><p>{d}</p></div></div>)}
      </div>
      <table><thead><tr>{t.head.map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead><tbody>{t.keys.map((r) => <tr key={r[0]}>{r.map((x, i) => (i ? <td key={i} data-l={t.head[i]}>{x}</td> : <th key={i} scope="row">{x}</th>))}</tr>)}</tbody></table>
      <div className="up"><h3>{t.up[0]}</h3><p>{t.up[1]}</p><a className="quiet" href="#check">{t.up[2]}</a></div>
    </section>
  );
}

function Plans({ t: all }) {
  const t = all.plans;
  return <section id="plans" className="band plans"><h2>{t.h}</h2><p className="sub">{t.d}</p><ul className="tariff">{t.items.map(([name, price, per, who, list, now]) => <li key={name}><div><h3>{name}</h3><span className={now ? 'tag-now' : 'tag-soon'}>{now ? t.now : t.soon}</span></div><div><p>{who}</p><ul>{list.map((x) => <li key={x}>{x}</li>)}</ul></div><strong>{per || now ? price : <a href={X} target="_blank" rel="noreferrer">{price}</a>}{per && <small>{per}</small>}</strong></li>)}</ul></section>;
}

// ------------------------------------------------------------------ check
function Check({ t: all }) {
  const t = all.check, [value, setValue] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [r, setR] = useState(null), turn = useRef(0);
  async function go(raw) {
    if (busy) return;
    const a = raw.trim(); setErr(''); setR(null);
    if (!isAddress(a, { strict: false })) return setErr('bad');
    const mine = ++turn.current; setBusy(true);
    try { const x = await checkSafe(getAddress(a.toLowerCase())); if (mine === turn.current) { x ? setR(x) : setErr('not'); if (x) bring(); } } catch { if (mine === turn.current) setErr('net'); } finally { if (mine === turn.current) setBusy(false); }
  }
  // On a small screen the answer is below the form, and a phone's keyboard would cover it.
  const bring = () => setTimeout(() => { const d = document.querySelector('.doc'); if (!d || innerWidth > 900) return; if (document.activeElement?.id === 'safe') d.focus({ preventScroll: true }); d.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); }, 120);
  const amount = (v, d) => { const n = Number(v) / 10 ** d; return n > 0 && n < 1e-6 ? t.tiny : n.toLocaleString('en-US', { maximumFractionDigits: n < 1 ? 6 : 4 }); };
  const why = r && [r.modules.length && 'modules', r.guard && 'guard', !r.tested && 'version'].filter(Boolean);
  return (
    <section id="check" className="band check">
      <div className="last"><Field />
        <div className="ask-safe"><h2 data-clear>{t.h}</h2><p data-clear>{t.d}</p>
          <form data-clear onSubmit={(e) => { e.preventDefault(); go(value); }}><label htmlFor="safe">{t.label}</label><div className="written"><input id="safe" value={value} onChange={(e) => { setValue(e.target.value); turn.current++; setBusy(false); setR(null); setErr(''); }} placeholder="0x…" autoComplete="off" autoCapitalize="off" spellCheck="false" aria-invalid={err === 'bad'} aria-describedby="safe-err" /><button className="go dark" aria-disabled={busy}>{busy ? t.busy : t.b}</button></div></form>
          <p id="safe-err" className="oops" role="alert" data-clear={err ? '' : undefined}>{err && t[err]}</p>
          <p className="tries" data-clear>{[[t.exOn, PROTECTED], [t.ex, EXAMPLE]].map(([label, a]) => <button type="button" key={a} aria-disabled={busy} onClick={() => { if (!busy) { setValue(a); go(a); } }}>{label}</button>)}</p><p className="tries" data-clear>{t.noSafe} <a href="/app#/new">{all.create}</a></p></div>
        <div className="answer" aria-live="polite"><AnimatePresence mode="wait" initial={false}>{r ? <motion.div key={r.address} className="doc" tabIndex={-1} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
          <h3>{r.isProtected ? t.on : r.ours ? t.half : r.guard ? t.guarded : r.ordinary >= r.threshold ? (r.usdt || r.okb ? t.risk : t.riskEmpty)(r.threshold) : r.upgraded ? t.switched : t.mixed}</h3><p>{r.isProtected ? t.onD : r.ours ? t.halfD : r.guard ? t.guardedD(r.threshold) : r.ordinary >= r.threshold ? t.riskD(r.threshold, r.ordinary) : r.upgraded ? t.switchedD(r.threshold, r.ordinary, r.upgraded, r.owners.length - r.ordinary - r.upgraded) : t.mixedD(r.threshold, r.ordinary)}</p>
          <dl><dt>{t.rows.owners}</dt><dd>{t.needs(r.threshold, r.owners.length)}</dd>{r.upgraded > 0 && <><dt>{t.rows.upgraded}</dt><dd>{t.upgraded(r.upgraded)}</dd></>}{r.sbt > 0 && <><dt>{t.rows.sbt}</dt><dd>{t.sbt(r.sbt, r.owners.length)}</dd></>}<dt>{t.rows.version}</dt><dd>{r.version}, {r.tested ? t.tested : t.untested}</dd><dt>{t.rows.modules}</dt><dd>{r.modules.length ? r.modules.map(short).join(', ') : t.none}</dd><dt>{t.rows.guard}</dt><dd>{r.guard ? short(r.guard) : t.none}</dd><dt>{t.rows.usdt}</dt><dd>{amount(r.usdt, 6)}</dd><dt>{t.rows.okb}</dt><dd>{amount(r.okb, 18)}</dd></dl>
          {!r.ours && <div className={`fit ${why.length ? 'no' : 'yes'}`}><b>{why.length ? t.blocked : t.ready}</b>{why.map((w) => <span key={w}>{t.why[w]}</span>)}{!why.length && <span>{t.soon}</span>}{!why.length && r.quiet && <span>{t.quiet}</span>}</div>}
          <div className="doc-acts">{live.core && !r.ours && !why.length && <a className="go dark" href={`/app#/${r.address}/setup`}>{all.protect}</a>}<a href={MODEL} target="_blank" rel="noreferrer">{all.model}</a><a href={EXPLORER + r.address} target="_blank" rel="noreferrer" className="mono">{short(r.address)}</a></div>
        </motion.div> : <motion.div key="blank" className="blank" exit={{ opacity: 0 }} aria-hidden="true">{[0, 1].map((i) => <div key={i} className="o-line"><div className="ink"><svg viewBox="0 0 126 46"><path d={SIGNS[i]} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg></div><span data-clear>{all.key(i + 1)}</span></div>)}<div className="o-line third"><div className="ink"><Cross /></div><span data-clear>{all.counter}</span></div></motion.div>}</AnimatePresence></div>
      </div>
    </section>
  );
}

export default function App() {
  const t = text;
  // The sections do not exist yet when the browser looks for the one named in a link.
  useEffect(() => { if (/^#[a-z]+$/.test(location.hash)) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' }); }, []);
  return (
    <MotionConfig reducedMotion="user">
      <Head page="home" />
      <main id="main" tabIndex={-1}><Demo t={t} /><Proof t={t} /><How t={t} /><Plans t={t} /><Check t={t} /></main>
      <Foot />
    </MotionConfig>
  );
}
