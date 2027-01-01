// The page of one Safe: what it is, a theft from it in a simulation, and what this page cannot promise.
// Everything is read from X Layer in the reader's browser. Nothing is signed for the Safe and nothing is sent.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { zeroAddress } from 'viem';
import { PERIODS } from '../../core/countersign.js';
import { SERVICE } from '../../core/safe-service.js';
import { ownedBy, readAddress } from '../check.js';
import { short } from '../chain.js';
import { EXPLORER, executed, loadPolicy, net, rpc, safesOf } from '../console/net.js';
import { SAMPLE } from '../console/sample.js';
import { serviceFetch } from '../console/service.js';
import { about, dayName, digits, money, tokenOf, totals, when } from '../console/ui.jsx';
import { Foot, Head } from '../frame.jsx';
import { inked, once } from '../parts.jsx';
import { Hand, Order, TEAR, show, workerPq } from '../show.jsx';
import { text as common } from '../text.js';
import { Ticket } from '../ticket.jsx';
import { Other } from './Bad.jsx';
import { pageOf } from './Find.jsx';
import { checkOpened, checkPaid, checkTheft, lastTogether, readBudgets } from './proof.js';
import { makeKeys, rob, robTurnedOn, stranger } from './rob.js';
import { text as t } from './text.js';
import { REASON, activeRules, coveredBy, judge, loot, ordinaryOf, readHash, readNow, readTheft, readTurnedOn } from './verdict.js';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches, pause = (ms) => new Promise((r) => setTimeout(r, ms));
const count = (n) => n.toLocaleString('en-US'), names = (list) => list.join(', '), few = (list) => t.rest(names(list.slice(0, 3)), Math.max(0, list.length - 3));
/** An amount that fits on the order: fewer decimals the larger it is, cut and never rounded up. */
export function brief(amount, decimals) {
  const whole = amount / 10n ** BigInt(decimals), keep = Math.min(decimals, whole >= 1000n ? 0 : whole >= 10n ? 2 : whole ? 4 : 6), unit = 10n ** BigInt(decimals - keep), cut = (amount / unit) * unit;
  return cut === 0n && amount > 0n ? `under ${keep ? `0.${'0'.repeat(keep - 1)}1` : 1}` : digits(cut, decimals);
}
/** A question of the page that may fail on its own. `undefined` while it is asked, null when nobody answered. */
function useAsked(ask, deps) {
  const [v, set] = useState();
  useEffect(() => { let on = true; set(undefined); Promise.resolve().then(ask).then((x) => on && set(x), (e) => { console.warn(e); if (on) set(null); }); return () => { on = false; }; }, deps);
  return v;
}

// ------------------------------------------------------------------------------------------------ the robbery
const same = (a, b) => { const all = (f) => JSON.stringify([f.threshold, f.owners, f.kinds, f.nonce, f.modules, f.guard, f.level, f.holds, f.exit.usable, f.exit.newPolicy], (_, v) => (typeof v === 'bigint' ? `${v}` : v)); return all(a) === all(b); };
function Robbery({ f, v, take, lines, moved, onFacts, onEnd }) {
  const shut = v.is !== 'open', leave = v.is === 'leaving', some = ordinaryOf(f), thief = useMemo(stranger, []), stage = useRef(null), n = useRef(1), alive = useRef(true), pq = useRef(null), keys = useRef(null), goRef = useRef(null);
  const [phase, setPhase] = useState(moved ? 'moved' : 'start'), [busy, setBusy] = useState(''), [err, setErr] = useState(false), [ink, setInk] = useState({ id: 0 }), [on, setOn] = useState(shut), [drawn, setDrawn] = useState(null), [res, setRes] = useState(null);
  /** The approval key takes a few seconds to make and to prove, so it starts before the button is pressed. */
  const prepare = () => { if (keys.current) return keys.current; pq.current ||= workerPq(); const job = makeKeys(pq.current, f.address, net.core); job.catch(() => { if (keys.current === job) keys.current = null; }); return (keys.current = job); };
  useEffect(() => { alive.current = true; if (!shut) prepare().catch(() => {}); return () => { alive.current = false; keys.current = null; pq.current?.stop(); pq.current = null; }; }, []);

  const first = take.all[0], tok = first ? tokenOf(first.token) : tokenOf(zeroAddress), owner = take.kind === 'owner', what = first && `${brief(first.amount, tok.decimals)} ${tok.symbol}`;
  const end = (p, r = null) => { setPhase(p); setRes(r); onEnd(p); };
  /** The stamp first. Then, if it was taken, the order tears off and the money goes with it. */
  const land = async (o, out) => { setInk({ ...o, stamp: out === 'taken' ? 'paid' : 'refused' }); if (out === 'taken' && !owner) { await pause(calm() ? 0 : TEAR); setInk({ ...o, stamp: 'paid', torn: true }); } };
  /** An end that this page does not know. Somebody may have moved money in between, so the Safe is read once more. */
  const odd = async () => { const now = await readAddress(rpc, f.address, net.core); if (!alive.current) return; setInk({ id: n.current++ }); if (now.is === 'safe' && same(now, f)) return end('odd'); onEnd('start'); setPhase('moved'); onFacts(now); };
  async function steal() {
    if (busy) return;
    const o = { id: n.current++, signed: true }, at = { core: net.core, handler: net.handler };
    setErr(false); setBusy('rob'); setRes(null); setOn(shut); setInk(o); setPhase('start'); show(stage);
    try {
      if (shut) {
        // What the guard is worth is only shown where stolen keys would be enough without it.
        const [now, bare] = await inked(Promise.all([rob(rpc, f, take, thief, { leave, core: net.core }), leave || some < f.threshold ? null : rob(rpc, f, take, thief, { bare: true, core: net.core }).catch(() => null)])), out = readNow(now, net.core);
        if (!alive.current) return; if (out === 'unknown' || (leave && out !== 'taken')) return await odd();
        if (leave) { setOn(false); await land(o, out); return end(owner ? 'leftEmpty' : 'left', { now, out }); }
        await land(o, out); return end(out === 'refused' ? 'now' : 'failed', { now, out, bare: bare && readTheft(bare) === 'taken' ? bare : null });
      }
      const second = prepare().then((k) => robTurnedOn(rpc, f, take, thief, k, at).then((r) => ({ r, key: k.key, out: readTurnedOn(r) }))).catch((e) => { console.warn(e); return null; });
      const today = await inked(rob(rpc, f, take, thief));
      if (!alive.current) return; if (readTheft(today) !== 'taken') return await odd();
      await land(o, 'taken'); setPhase('today');
      const [y] = await Promise.all([second, pause(2600)]); if (!alive.current) return;
      if (!y || y.out === 'unknown') return end('half', { today });
      // The same order goes back on the same Safe. Then the lines run out from it, drawn from the key that was just made.
      setBusy('on'); setInk({ id: n.current++ }); setDrawn(y.key); setOn(true); setPhase('turning'); await pause(2000); if (!alive.current) return;
      const again = { id: n.current++, signed: true }; setInk(again); await inked(pause(900)); if (!alive.current) return;
      await land(again, y.out); end(y.out === 'refused' ? 'held' : 'failed', { today, on: y.r, out: y.out });
    } catch (e) { console.warn(e); if (alive.current) { setErr(true); setPhase('start'); setInk({ id: n.current++ }); setOn(shut); } } finally { if (alive.current) setBusy(''); }
  }
  // The button that was pressed may be gone, so the focus goes to what took its place.
  const was = useRef(''); useEffect(() => { if (was.current && !busy && phase !== 'start' && document.activeElement === document.body) goRef.current?.focus({ preventScroll: true }); was.current = busy; }, [busy]);

  const order = { ...ink, to: owner ? 'change' : 'thief', amount: first?.amount || 0n, ...(owner && { label: t.label }), ...(ink.signed && { attack: 'drain' }) }, gone = ink.torn ? first.amount : 0n;
  const Amount = useMemo(() => ({ value }) => <span className="num">{value ? brief(value, tok.decimals) : '0'}</span>, [tok.decimals]);
  const m = f.owners.length, k = f.threshold, signers = k === 1 ? [m === 1 ? t.key : common.key(1)] : k === 2 ? [common.key(1), common.key(2)] : [common.key(1), t.keys(k)];
  const word = { ...common, paid: t.taken, accepted: t.taken, valid: t.counted }, s = t.steps[owner && (phase === 'now' || phase === 'today') ? `${phase}Empty` : phase], got = (x) => (owner ? t.two.gotOwner : t.two.got(few(x.got.filter((y) => y.amount).map((y) => about(y.amount, tokenOf(y.token))))));
  const rows = res && [res.on && [t.two.on, res.out, res.on.theft, res.on.block], res.now && [t.two.now, res.out, res.now, res.now.block], res.today && [t.two.today, 'taken', res.today, res.today.block], res.bare && [t.two.bare, 'taken', res.bare, res.bare.block]].filter(Boolean);
  const left = phase === 'left' || phase === 'leftEmpty', done = phase === 'held' || phase === 'now' || left, label = busy ? t.busy[busy] : owner ? t.goOwner : take.all.length > 1 ? t.all : t.go(what);
  return (
    <div className={`stage ${k === 1 ? 'solo' : ''} ${what?.length > 13 ? 'long' : ''}`} ref={stage}>
      <Order t={word} demo={{ safe: f.address, thief, key: shut ? lines : drawn }} order={order} on={on} funds={{ safe: (first?.amount || 0n) - gone, thief: gone, supplier: 0n }} money={Amount} unit={tok.symbol} signers={signers} rows={owner ? [] : ['thief']} />
      <Hand id={rows ? 'results' : 'keys'}>{rows ? <div className="results"><h3>{rows.length > 1 ? t.two.h : t.two.hOne}</h3>
        <ul>{rows.map(([name, out, x], i) => <li key={name} className={`${out} ${i ? 'small' : ''}`}><span>{name}</span><b>{out === 'refused' ? common.refused : t.taken}</b><p>{out === 'refused' ? (owner ? t.two.noOwner : t.two.no) : got(x)}{x === res.bare && <>. {t.two.bareD}.</>}{x === res.now && left && <>. {t.two.leftD}.</>}</p>{out === 'refused' && <p className="code">{t.code} <code>{REASON}</code></p>}</li>)}</ul>
        <p className="fine">{t.block([...new Set(rows.map((x) => x[3]))].sort().map(count))}</p></div>
        : <div className="keys"><h3>{t.thief.h}</h3><div className="tag"><b>{t.thief.b(k, m)}</b><code>{t.thief.c(k, m, some)}</code></div><p className="fine">{t.thief.d}</p></div>}</Hand>
      <div className="guide">
        <div className="say" aria-live="polite">
          <AnimatePresence mode="popLayout" initial={false}><motion.div key={phase} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ duration: 0.25, delay: 0.09 }}><h2>{s.h}</h2><p>{s.d}</p></motion.div></AnimatePresence>
          {err && <p className="oops" role="alert">{t.net}</p>}
        </div>
        <div className="press">
          {done ? <a ref={goRef} className="go" href={`/app${location.search}#/${f.address}`}>{shut ? t.open : t.protect}</a> : <button type="button" ref={goRef} className="go" aria-disabled={!!busy} {...once(() => !busy && steal())}>{label}</button>}
          <p className="fine">{done ? <button type="button" onClick={steal}>{t.again}</button> : t.sim}</p>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ what it cannot promise
function Rules({ f, rules: x }) {
  const r = t.edges, list = x && activeRules(x.list, f.now, f.exit.rulesFrozen);
  return <li><h3>{r.rules}</h3><p>{r.rulesD}</p>
    {f.exit.rulesFrozen ? <p>{r.rulesFrozen}</p> : <div aria-live="polite">{x === undefined ? <p>{r.rulesWait}</p> : x === null ? <p>{r.rulesDown}</p> : <>
      {list.length > 0 && <ul className="budgets">{list.map(({ id, a, rule, left }) => { const tok = a.kind === 'budget' ? tokenOf(a.token) : null, per = r.period[PERIODS[rule[4]]], known = tok && !tok.strange;
        return <li key={id}><b>{!tok ? `${r.list(a.inner.actions.length)}${a.inner.actions.length ? `: ${totals(a.inner.actions).join(' + ')}` : ''}` : known ? money(rule[0], tok) : r.strange} {per}</b><span>{tok && <>{r.to} <code>{a.to}</code>, </>}{known && `${r.left(money(left, tok))}, `}{r.until(dayName(rule[3]))}</span></li>; })}</ul>}
      {!list.length && !x.some && <p>{r.rulesNone}</p>}{x.some && <p>{r.rulesSome}</p>}</>}</div>}</li>;
}
/** Folded, except while an exit is announced: then the owners should see it without a click. */
const Fold = ({ h, open, children }) => <section className="band edges"><details open={open || undefined}><summary><h2>{h}</h2></summary>{children}</details></section>;
function Edges({ f, v, rules }) {
  const r = t.edges, e = f.exit;
  if (v.is === 'open') return <Fold h={r.before}><ul><li><h3>{r.hOpen}</h3><p>{r.open}</p></li><li><h3>{r.spend}</h3><p>{r.spendD}</p></li><li><h3>{r.change}</h3><p>{common.check.soon}</p>{f.quiet && <p>{common.check.quiet}</p>}{f.version !== '1.5.0' && <p>{r.older(f.version)}</p>}</li></ul></Fold>;
  return <Fold h={r.h} open={e.live}><ul><Rules {...{ f, rules }} />
    <li><h3>{r.exit}</h3><p>{r.exitD}</p>{e.live ? <><p><strong>{e.usable ? r.exitOpen(when(e.endsAt)) : (e.newPolicy === zeroAddress ? r.exitOn : r.exitKeys)(when(e.readyAt))}</strong></p>{e.contested && e.vetoEndsAt && <p>{(f.now > e.vetoEndsAt ? r.contestedOver : r.contested)(when(e.vetoEndsAt))}</p>}</> : <p>{r.exitNone}</p>}</li>
    <li><h3>{r.spend}</h3><p>{r.spendD}</p>{f.level === 1 && <p>{r.older(f.version)}</p>}</li></ul></Fold>;
}

// ------------------------------------------------------------------------------------------------ real transactions
/** The transactions that the link names, each checked. null: it does not check out. `silent`: nobody answered, so it is not shown, and not dropped from the link either. */
function useProof(f, hash) {
  const named = useMemo(() => readHash(hash), [hash]), checked = (k, check) => () => named[k] && check(rpc, f, named[k], net.core).catch((e) => { console.warn(e); return { silent: true }; });
  const theft = useAsked(checked('theft', checkTheft), [named.theft, f.address]), paid = useAsked(checked('paid', checkPaid), [named.paid, f.address]);
  const kept = [['theft', theft], ['paid', paid]].filter(([k, x]) => named[k] && x !== null).map(([k]) => `${k}=${named[k]}`).join('&');
  return { a: theft?.hash ? theft : null, b: paid?.hash ? paid : null, link: kept && `#${kept}` };
}
/** `staged`: this is our own test Safe or one from our live page, where the keys are given away to be tried. Anywhere else it may have been an owner who forgot the approval. */
function Real({ f, proof: { a, b }, staged, lines }) {
  const r = t.real;
  if (!a && !b) return null;
  const stub = (x) => [r.on, when(x.at).replace(/\s(?=[AP]M$)/, '\u00a0'), r.block(count(x.block))];
  return <section className="band proof real"><h2>{!a ? r.hPaid : staged ? r.h : r.hRefused}</h2><p className="sub">{r.d}</p><ul>
    {a && <Ticket no what={staged && a.keys === 2 && f.owners.length === 2 ? r.theftDemo : r.theft} word={r.refused} how={r.noKey} stub={stub(a)} see={r.see} tx={a.hash} lines={lines} />}
    {b && <Ticket what={a && b.at >= a.at ? r.then : r.paid} word={r.paidWord} how={r.by[b.by]} stub={stub(b)} see={r.see} tx={b.hash} />}</ul></section>;
}

// ------------------------------------------------------------------------------------------------ the page
function Send({ f, v, link }) {
  const [said, setSaid] = useState(''), url = `${location.origin}${pageOf(f.address)}${link}`;
  const copy = async () => { try { await navigator.clipboard.writeText(url); setSaid(t.copied); } catch { setSaid(t.noCopy); } setTimeout(() => setSaid(''), 2500); };
  return <div className="send"><p>{t.send}</p><div className="acts"><button type="button" className="go second" onClick={copy}><span aria-live="polite">{said || t.copy}</span></button>{navigator.share && <button type="button" className="quiet" onClick={() => navigator.share({ url }).catch(() => {})}>{t.share}</button>}<a className="quiet" href={`/app${location.search}#/${f.address}`}>{v.is === 'open' ? t.protect : v.is === 'half' ? t.finish : t.open}</a></div></div>;
}
const At = ({ a, children }) => <p className="at"><a className="mono" href={`${EXPLORER}address/${a}`} target="_blank" rel="noreferrer" aria-label={`${a}, ${t.explorer} ${common.frame.tab}`}>{a}</a>{children}</p>;
function Facts({ f, take, last }) {
  const q = t.facts, kinds = Object.values(f.kinds), off = kinds.filter((x) => x === 'off').length, made = kinds.filter((x) => x === 'contract').length, ours = f.guard === net.core;
  return <section className="band read"><h2>{q.h}</h2><dl className="facts">
    {take.all.length > 3 && <><dt>{q.holds}</dt><dd>{names(take.all.map((x) => about(x.amount, tokenOf(x.token))))}</dd></>}<dt>{q.owners}</dt><dd>{[q.need(f.threshold, f.owners.length), off && q.off(off), made && q.contract(made)].filter(Boolean).join('. ')}</dd>
    <dt>{q.version}</dt><dd>{f.version.slice(0, 20)}, {f.tested ? q.tested : q.untested}</dd><dt>{q.modules}</dt><dd>{f.modules === null ? q.unknown : f.modules.length ? f.modules.map((x) => <span key={x} className="mono">{x} </span>) : q.none}</dd>
    <dt>{q.guard}</dt><dd>{f.guard === null ? q.unknown : f.guard === zeroAddress ? q.none : ours ? q.ours : <span className="mono">{f.guard}</span>}</dd>
    {last && <><dt>{q.last}</dt><dd><a href={`${EXPLORER}tx/${last.hash}`} target="_blank" rel="noreferrer">{when(last.at)}</a>, {q.lastBy[last.by]}</dd></>}<dt>{q.at}</dt><dd>{count(f.block)}</dd></dl></section>;
}
function Found({ f: read, hash, onSay }) {
  const [f, setF] = useState(read), [moved, setMoved] = useState(false), [end, setEnd] = useState('start'), v = useMemo(() => judge(f, net.core), [f]), take = useMemo(() => loot(f), [f]), ours = ['shut', 'leaving', 'changing'].includes(v.is);
  const policy = useAsked(() => (ours ? loadPolicy(f.state.policy) : null), [ours, f.address]), lines = policy?.phones[0].publicKey || null;
  const demo = useAsked(async () => { if (!ours || f.address === SAMPLE) return false; const r = await serviceFetch(`${SERVICE}/v1/safes/${f.address}/creation/`.replace(SERVICE, net.service)); return r.ok && checkOpened(rpc, f, (await r.json()).transactionHash, net.payer, net.core); }, [ours, f.address]);
  const last = useAsked(() => (ours ? lastTogether(rpc, f, net.core) : null), [ours, f.address]);
  const rules = useAsked(async () => (!ours ? null : !f.nonce ? { list: [], some: false } : readBudgets(rpc, f, await executed(f), { core: net.core, handler: net.handler })), [f, ours]);
  const proof = useProof(f, hash), within = v.is === 'shut' && !!rules && coveredBy(activeRules(rules.list, f.now, f.exit.rulesFrozen), f);
  const n = f.threshold, m = f.owners.length, judged = ours || v.is === 'open', is = end === 'failed' && ours ? 'failed' : end === 'odd' ? 'unknown' : v.is;
  const h = is === 'open' ? (take.kind === 'owner' ? t.h.openEmpty : t.h.open)(n) : is === 'shut' && within ? t.h.within : t.h[is], d = end === 'odd' ? t.steps.odd.d : is === 'failed' ? t.steps.failed.d : is === 'open' ? t.d.open(n, m, ordinaryOf(f)) : is === 'leaving' || is === 'changing' ? t.d[is](when(f.exit.endsAt)) : is === 'shut' ? [within ? t.d.within : t.d.shut, f.exit.live && (f.exit.newPolicy === zeroAddress ? t.edges.exitOn : t.edges.exitKeys)(when(f.exit.readyAt))].filter(Boolean).join(' ') : t.d[is] || `${v.why.map((w) => t.why[w]).join(' ')} ${v.why[0] === 'version' ? '' : t.needs(n, m)}`;
  // Said once the budgets are known, because they can change it. Read by eye, both are true.
  const known = v.is !== 'shut' || rules !== undefined; useEffect(() => { if (known) onSay(h); }, [h, known]);
  return <>
    <section className="band demo"><div className="intro"><h1>{h}</h1><p>{d}</p>
      <div className="whose"><At a={f.address}>{f.address === SAMPLE ? <em>{t.sample}</em> : demo ? <em>{t.demo}</em> : null}</At>
        <p className="sums">{t.holds} {take.all.length ? <b>{few(take.all.map(({ token, amount }) => about(amount, tokenOf(token))))}</b> : t.nothing}. {take.silent.length > 0 && t.mute(names(take.silent.map((x) => tokenOf(x).symbol)))} <small>{t.others}</small></p></div></div>
      {judged && v.is !== 'changing' && <Robbery {...{ f, v, take, lines, moved }} onEnd={setEnd} onFacts={(x) => { if (x.is !== 'safe') return location.reload(); setMoved(true); setF(x); }} key={v.is} />}
      <Send {...{ f, v }} link={proof.link} /></section>
    <Real {...{ f, proof, lines }} staged={f.address === SAMPLE || demo === true} />{judged && <Edges {...{ f, v, rules }} />}<Facts {...{ f, take, last }} />
  </>;
}
function Wallet({ f, onSay }) {
  const q = t.wallet, is = f.off ? 'walletOff' : f.used ? 'wallet' : 'fresh';
  // Safe's service names them, and X Layer confirms those that are shown.
  const x = useAsked(async () => { const all = await safesOf(f.address); return { more: Math.max(0, all.length - 12), list: await ownedBy(rpc, all.slice(0, 12), f.address) }; }, [f.address]);
  useEffect(() => onSay(t.h[is]), []);
  return <section className="band demo"><div className="intro"><h1>{t.h[is]}</h1><p>{t.d[is]}</p><div className="whose"><At a={f.address} /><p className="sums">{t.holds} <b>{about(f.okb, tokenOf(zeroAddress))}</b>.</p></div></div>
    <div className="owned"><h2>{q.h}</h2><div aria-live="polite">{x === undefined ? <p>{q.wait}</p> : x === null ? <p>{q.down}</p> : !x.list.length ? <p>{q.none}</p> : <><ul>{x.list.map((a) => <li key={a}><a className="mono" href={pageOf(a)}>{a}</a></li>)}</ul><p>{q.any}</p></>}{x?.more > 0 && <p>{q.more(x.more)}</p>}</div>
      <div className="acts"><a className="go" href={`/app${location.search}#/new`}>{t.create}</a></div></div></section>;
}

export default function Safe({ address }) {
  const [x, setX] = useState({}), [turn, setTurn] = useState(0), [hash, setHash] = useState(location.hash), [say, setSay] = useState('');
  // Another part after #, as from "Skip to content", names no transaction. What the link named stays, also in the address bar, from where people copy it.
  useEffect(() => { const named = (h) => Object.values(readHash(h)).some(Boolean); let kept = named(location.hash) ? location.hash : ''; const h = () => { if (named(location.hash)) setHash(kept = location.hash); else if (kept) history.replaceState(history.state, '', kept); }; addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, []);
  useEffect(() => {
    let on = true; setX({}); const i = setTimeout(() => on && setX((y) => ({ ...y, slow: true })), 5000);
    readAddress(rpc, address, net.core).then((f) => on && setX({ f }), (e) => { console.warn(e); if (on) setX({ err: true }); }).finally(() => clearTimeout(i));
    return () => { on = false; clearTimeout(i); };
  }, [address, turn]);
  const { f, err, slow } = x;
  useEffect(() => { if (f?.is !== 'safe' && f?.is !== 'wallet') setSay(f ? t.h.contract : err ? t.h.silent : slow ? t.slow : t.reading); }, [f, err, slow]);
  return <MotionConfig reducedMotion="user"><div className="safe-page"><Head /><main id="main" tabIndex={-1}>
    {/* One line that is always there: a headline that replaces another is heard only inside a region that stays. */}
    <p className="unseen" aria-live="polite">{say}</p>
    {f?.is === 'safe' ? <Found key={turn} f={f} hash={hash} onSay={setSay} /> : f?.is === 'wallet' ? <Wallet f={f} onSay={setSay} />
      : <section className="band demo"><div className="intro"><h1>{f ? t.h.contract : err ? t.h.silent : t.reading}</h1>{(f || err || slow) && <p>{f ? t.d.contract : err ? t.d.silent : t.slow}</p>}<div className="whose"><At a={address} /></div></div>{err && <div className="acts"><button type="button" className="go" onClick={() => setTurn(turn + 1)}>{t.retry}</button></div>}</section>}
    {(f || err) && <section className="band"><Other /></section>}
  </main><Foot /></div></MotionConfig>;
}
