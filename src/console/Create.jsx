// Making keys, turning Countersign on for a Safe that exists, and creating a new Safe that is protected from the start.
import { useEffect, useMemo, useRef, useState } from 'react';
import { getAddress, isAddress } from 'viem';
import { MAX_OWNERS, ownersProblem } from '../../core/create.js';
import { short } from '../chain.js';
import { Field } from '../guard.jsx';
import * as A from './actions.js';
import { draftOf, drafts, dropDraft, keepDraft } from './drafts.js';
import { TOKENS } from '../../core/tokens.js';
import { keysPublished, loadPolicy, loadSafe, switchedOff } from './net.js';
import { takePurse } from './purse.js';
import { Fund } from './Fund.jsx';
import { CheckWords } from './Order.jsx';
import { Btn, Hand, NoWallet, Status, atTitle, coarse, go, hold, link, linesOf, useTask } from './ui.jsx';
import { canPasskey, createKey, job } from './vault.js';

const shuffle = (a) => { const r = a.map((w, i) => ({ w, i })); for (let i = r.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; };
/** One question about the paper: which word has this number? One from each third of the list, with five other words from the same paper. */
const ASKS = 3;
function question(words, part, not) {
  const size = words.length / ASKS, [{ w: at }] = shuffle(words.map((_, i) => i).filter((i) => Math.floor(i / size) === part && i !== not));
  const others = shuffle([...new Set(words)].filter((w) => w !== words[at])).slice(0, 5).map((x) => x.w);
  return { part, at, options: shuffle([words[at], ...others]).map((x) => x.w) };
}
export const Steps = ({ names, at }) => <ol className="steps">{names.map((s, i) => <li key={s} aria-current={i === at ? 'step' : undefined} className={i < at ? 'past' : ''}>{s}</li>)}</ol>;
/** On to the next page, with nothing left to lose on this one. */
const onward = (...to) => { hold.why = ''; go(...to); };
const ios = () => /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;

/**
 * Paper key, check, and the key on this device, for the Safe at `address`. Nothing is sent from here.
 * onKeys({ words, paper, key, phrase }) runs when both exist. `other` is one more way to finish, shown under the last step.
 */
function KeyMaker({ t, address, names, at, task, onKeys, onStep, other }) {
  const [step, setStep] = useState(1), [paper, setPaper] = useState(null), [ask, setAsk] = useState(null), [miss, setMiss] = useState(0), [pass, setPass] = useState(false), [phrase, setPhrase] = useState(''), [show, setShow] = useState(false), made = useRef(null), asked = useRef(false), tapped = useRef(0);
  const words = useMemo(() => paper?.words.split(' ') || [], [paper]);
  useEffect(() => { canPasskey().then(setPass); if (!asked.current) { asked.current = true; task.run(() => job('paperNew')).then((p) => (p ? setPaper(p) : onStep?.(0))); } }, []);
  useEffect(() => { window.scrollTo(0, 0); atTitle(); }, [step]);
  useEffect(() => { const stop = (e) => { if (hold.why) e.preventDefault(); }; hold.why = 'keys'; window.addEventListener('beforeunload', stop); return () => { hold.why = ''; window.removeEventListener('beforeunload', stop); }; }, []);
  const check = () => { setAsk(question(words, 0)); setMiss(0); setStep(2); };
  // A wrong word brings another number, so the list cannot be passed by trying every button. A double tap must not answer the next question.
  const answer = (w) => {
    if (Date.now() - tapped.current < 350) return;
    tapped.current = Date.now();
    if (w !== words[ask.at]) { setMiss(ask.at + 1); return setAsk(question(words, ask.part, ask.at)); }
    setMiss(0);
    if (ask.part + 1 < ASKS) setAsk(question(words, ask.part + 1)); else setStep(3);
  };
  const finish = (kind) => task.run(async (st) => {
    try {
      if (kind === 'passkey') st('device');
      if (made.current?.kind !== kind) made.current = await createKey(address, kind === 'passkey' ? { kind, name: `Countersign ${short(address)}` } : { kind, phrase }, st);
      // The browser asks a second time. That shows that the key opens again, before any Safe depends on it.
      if (kind === 'passkey') st('again');
      await onKeys({ words: paper.words, paper: paper.publicKey, key: made.current, phrase }, st);
    } catch (e) {
      if (e.message === 'no prf') setPass(false);
      throw e;
    }
  });
  return <><Steps names={names} at={at + step - 1} />
    {step === 1 && (words.length ? <><h1>{t.setup.write}</h1><p className="lead">{t.setup.writeD}</p><ol className="words" translate="no">{words.map((w, i) => <li key={i}>{w}</li>)}</ol><div className="acts"><Btn onClick={check}>{t.setup.wrote}</Btn></div></> : <p className="load" aria-busy="true">…</p>)}
    {step === 2 && <><h1>{t.setup.check}</h1><p className="lead">{t.setup.checkD}</p>
      <div className="nth" aria-live="polite">{miss > 0 && <p className="oops">{t.setup.wrong(miss)}</p>}<p><b>{t.setup.which(ask.at + 1)}</b> <span>{t.setup.count(ask.part + 1, ASKS)}</span></p></div>
      <div className="pool" translate="no">{ask.options.map((w, i) => <button type="button" key={i} onClick={() => answer(w)}>{w}</button>)}</div>
      <div className="acts"><Btn quiet onClick={() => setStep(1)}>{t.setup.again}</Btn></div></>}
    {step === 3 && <><h1>{coarse() ? t.setup.lock : t.setup.lockHere}</h1><p className="lead">{t.setup.lockD}</p>
      {/* The passphrase comes first because it works in every browser. Fingerprint and face are there for who wants them. */}
      <form onSubmit={(e) => { e.preventDefault(); finish('phrase'); }}><label htmlFor="ph">{t.setup.phraseL}</label><input id="ph" type={show ? 'text' : 'password'} value={phrase} onChange={(e) => { setPhrase(e.target.value); if (made.current?.kind === 'phrase') made.current = null; }} autoComplete="new-password" autoCapitalize="none" spellCheck="false" minLength={12} aria-describedby="phD" />
        <label className="tick-row"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />{t.setup.show}</label><p className="fine" id="phD">{t.setup.phraseD}</p>
        <div className="acts"><button className="go" disabled={task.busy || phrase.length < 12}>{t.setup.publish}</button>{pass && <Btn quiet busy={task.busy} onClick={() => finish('passkey')}>{t.setup.pass}</Btn>}</div></form>{other?.(paper)}</>}
    <Status t={t} task={task} /></>;
}

/** For a Safe that exists: makes and publishes the keys. The owners then turn it on with an ordinary Safe transaction. */
export function Setup({ t, safe, wallet }) {
  const [begun, setBegun] = useState(false), task = useTask(t);
  // Offered only to an account that already took the post-quantum upgrade; any other could not answer.
  const [okx, setOkx] = useState(false);
  useEffect(() => { let on = true; setOkx(false); if (wallet) switchedOff([wallet.address]).then((l) => on && setOkx(l.length > 0), () => {}); return () => { on = false; }; }, [wallet]);
  if (safe.modules.length && safe.version !== '1.5.0') return <section className="page"><h1>{t.setup.h}</h1><p className="note strong">{t.state.modules}</p></section>;
  if (!begun) return <section className="page setup"><Steps names={t.setup.steps} at={0} /><h1>{safe.on ? t.setup.hChange : t.setup.h}</h1><p className="lead">{t.setup.intro}</p>{ios() && <p className="note strong">{t.setup.ios}</p>}<div className="acts"><Btn onClick={() => setBegun(true)}>{t.setup.begin}</Btn></div>{!coarse() && <Hand t={t} url={link(safe.address, 'setup')} note={t.setup.onPhone} />}</section>;
  return <section className="page setup"><KeyMaker {...{ t, task }} address={safe.address} names={t.setup.steps} at={0} onStep={() => setBegun(false)}
    onKeys={async (k, st) => { onward(safe.address, 'on', await A.publishKeys(safe, k, wallet, st)); }}
    other={(paper) => okx && <div className="aside"><h2>{t.up.key}</h2><p>{t.up.keyD}</p>{safe.owners.includes(wallet.address) && <p className="note">{t.up.keyOwner}</p>}<div className="acts"><Btn quiet busy={task.busy} onClick={() => task.run(async (st) => { onward(safe.address, 'on', await A.publishOkx(safe, paper.words, paper.publicKey, wallet, st)); }, 'owner')}>{t.up.keyGo}</Btn></div></div>} /></section>;
}
export function TurnOn({ t, safe, policy, propose: Propose, ...p }) {
  const [ok, setOk] = useState(undefined), [again, setAgain] = useState(0);
  // Fresh keys can be missing for a moment when another X Layer server answers, so ask a few times before saying so.
  useEffect(() => { let on = true; setOk(undefined); (async () => {
    for (let i = 0; on && i < 5; i++) { if (i) await new Promise((r) => setTimeout(r, 2000)); const x = await loadPolicy(policy); if (x) return on && setOk(x.safe === safe.address); }
    if (on) setOk(false);
  })().catch(() => on && setOk(null)); return () => { on = false; }; }, [policy, safe.address, again]);
  const calls = useMemo(() => (safe.on ? A.changeKeysCall(policy) : A.installCalls(safe, policy)), [safe, policy]);
  if (ok === undefined) return <p className="load" aria-busy="true">…</p>;
  if (!ok) return <section className="page"><h1>{ok === null ? t.net : t.setup.cannot}</h1>{ok === false && <p className="lead">{t.setup.cannotD}</p>}<div className="acts"><Btn onClick={() => setAgain(again + 1)}>{t.retry}</Btn></div></section>;
  const save = () => { const u = URL.createObjectURL(new Blob([A.builderFile(calls, 'Countersign')], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = 'countersign-setup.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  return <section className="page"><Steps names={t.setup.steps} at={3} /><h1>{t.setup.install}</h1><p className="lead">{safe.on ? t.setup.change : t.setup.installD(safe.threshold)}</p><h2>{t.setup.ready}</h2><p>{t.setup.readyD}</p><CheckWords policy={policy} />
    <Propose {...{ t, safe, ...p }} calls={calls} label={t.setup.propose} /><Hand t={t} url={link(safe.address, 'on', policy)} note={t.setup.sendOwner} /><Btn quiet onClick={save}>{t.setup.file}</Btn></section>;
}

// ------------------------------------------------------------------------------------------------------------ a new Safe
/** Who owns it. The connected wallet is the first owner, because it signs the opening. */
function Owners({ t, wallet, onWallet, onDone, busy }) {
  const [more, setMore] = useState(['']), [need, setNeed] = useState(2), [off, setOff] = useState(false), [show, setShow] = useState(false), last = useRef(null);
  useEffect(() => { let on = true; setOff(false); if (wallet) switchedOff([wallet.address]).then((l) => on && setOff(l.length > 0), () => {}); return () => { on = false; }; }, [wallet]);
  const filled = more.map((x) => x.trim()).filter(Boolean), bad = more.map((x) => x.trim() && !isAddress(x.trim(), { strict: /[a-f]/.test(x.trim().slice(2)) && /[A-F]/.test(x.trim().slice(2)) })), owners = wallet && !bad.some(Boolean) ? [wallet.address, ...filled.map((x) => getAddress(x.toLowerCase()))] : null;
  const byPhone = () => (ready ? onDone(owners, threshold, true) : setShow(true)), count = filled.length + 1, threshold = Math.min(need, count), problem = owners ? ownersProblem(owners, threshold) : '', ready = owners && !problem && !off;
  return <form className="owners" onSubmit={(e) => { e.preventDefault(); if (ready) onDone(owners, threshold); else setShow(true); }}>
    <h1>{t.create.h}</h1><p className="lead">{t.create.d}</p>
    <div className="owner"><span className="nr">1</span><div><b>{t.create.first}</b>{wallet ? <code>{wallet.address}</code> : <p className="fine">{t.create.connectD}</p>}</div><Btn second={!wallet} quiet={!!wallet} onClick={onWallet}>{wallet ? t.create.another : t.wallet}</Btn></div>
    {off && <p className="note strong">{t.create.switched}</p>}
    {more.map((v, i) => <div className="owner" key={i}><span className="nr">{i + 2}</span><div><label htmlFor={`o${i}`}>{t.create.owner(i + 2)}</label><input id={`o${i}`} ref={i === more.length - 1 ? last : null} value={v} onChange={(e) => setMore(more.map((x, j) => (j === i ? e.target.value : x)))} placeholder="0x…" autoComplete="off" autoCapitalize="none" spellCheck="false" aria-invalid={!!bad[i]} aria-describedby={bad[i] ? `b${i}` : undefined} />{bad[i] ? <p className="oops" id={`b${i}`}>{t.start.bad}</p> : i === 0 && !v && <p className="fine">{t.create.who}</p>}</div>{more.length > 1 && <Btn quiet aria-label={t.create.removeN(i + 2)} onClick={() => setMore(more.filter((_, j) => j !== i))}>{t.create.remove}</Btn>}</div>)}
    {more.length < MAX_OWNERS - 1 && <div><Btn quiet onClick={() => { setMore([...more, '']); setTimeout(() => last.current?.focus()); }}>{t.create.add}</Btn></div>}
    {(problem === 'twice' || problem === 'address') && <p className="oops" role="alert">{t.create.problem[problem]}</p>}
    <fieldset className="seg"><legend>{t.create.need}</legend>{count > 5 ? <select aria-label={t.create.need} value={threshold} onChange={(e) => setNeed(Number(e.target.value))}>{Array.from({ length: count }, (_, i) => <option key={i} value={i + 1}>{t.create.of(i + 1, count)}</option>)}</select> : Array.from({ length: count }, (_, i) => <button type="button" key={i} aria-pressed={threshold === i + 1} onClick={() => setNeed(i + 1)}>{t.create.of(i + 1, count)}</button>)}<p className="fine">{t.create.plus(threshold)}</p></fieldset>
    {count === 1 && <p className="note">{t.create.alone}</p>}{count > 1 && threshold === count && <p className="note">{t.create.all(count)}</p>}
    {show && !ready && <p className="oops" role="alert">{!wallet ? t.create.connectD : off ? t.create.switched : t.create.problem.address}</p>}
    <div className="acts"><button className="go" disabled={busy}>{t.setup.begin}</button></div>
    {!coarse() && <div className="aside"><h2>{t.byPhone.h}</h2><p>{t.byPhone.d}</p><div className="acts"><Btn quiet busy={busy} onClick={byPhone}>{t.byPhone.go}</Btn></div></div>}
  </form>;
}
/**
 * On the computer, while a phone makes the keys: its fees, the code to scan, then the comparison. The phone publishes only public
 * keys, and this page finds them on X Layer. The code carries the Safe's future address and the phone's small purse, nothing else.
 */
function ByPhone({ t, wallet, onWallet, draft, found, onKeys }) {
  const task = useTask(t), [paid, setPaid] = useState(draft.phone.paid), [policy, setPolicy] = useState(found || ''), [slow, setSlow] = useState(false), [no, setNo] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); atTitle(); }, [paid, policy, no]);
  useEffect(() => {
    if (!paid || policy) return;
    let on = true, from = draft.phone.from, next;
    const look = async () => {
      if (!document.hidden) try { const r = await keysPublished(draft.safe, from); if (!on) return; setSlow(false); if (r.policy && await loadPolicy(r.policy)) return on && setPolicy(r.policy); if (!r.policy) from = r.from; } catch { if (on) setSlow(true); }
      if (on) next = setTimeout(look, 3000);
    };
    look();
    return () => { on = false; clearTimeout(next); };
  }, [paid, policy, draft.safe]);
  const pay = () => task.run(async (st) => { await A.payPhone(draft, wallet, st); keepDraft({ ...draft, phone: { ...draft.phone, paid: true } }); setPaid(true); }, 'checking'), again = () => { dropDraft(draft.safe); go('new'); };
  return <section className="page setup"><Steps names={t.byPhone.steps} at={policy ? 2 : 1} />
    {no ? <><h1>{t.byPhone.no}</h1><p className="lead">{t.byPhone.noD}</p><div className="acts"><Btn onClick={again}>{t.byPhone.noGo}</Btn><Btn quiet onClick={() => setNo(false)}>{t.back}</Btn></div></>
      : policy ? <><h1>{t.byPhone.same}</h1><p className="lead">{t.byPhone.sameD}</p><CheckWords policy={policy} /><div className="acts"><Btn onClick={() => onKeys(policy)}>{t.byPhone.yes}</Btn><Btn quiet onClick={() => setNo(true)}>{t.byPhone.no}</Btn></div></>
        : !paid ? <><h1>{t.byPhone.pay}</h1><p className="lead">{t.byPhone.payD}</p><div className="acts"><Btn busy={task.busy} onClick={wallet ? pay : onWallet}>{wallet ? t.byPhone.payGo : t.wallet}</Btn></div><Status t={t} task={task} /></>
          : <><h1>{t.byPhone.scan}</h1><p className="lead">{t.byPhone.scanD}</p><Hand t={t} url={link('phone', draft.safe, draft.phone.key)} note={t.byPhone.note} /><div className="status" aria-live="polite"><p className="work"><i />{slow ? t.byPhone.slow : t.byPhone.wait}</p></div></>}
  </section>;
}
/** On the phone: the keys for a Safe that a computer is about to create. */
export function PhoneKey({ t, safe, a1, a2 }) {
  const [begun, setBegun] = useState(false), [on, setOn] = useState(false), task = useTask(t), policy = a1 === 'done' ? a2 : '';
  useEffect(() => { if (/^0x[0-9a-f]{64}$/i.test(a1)) try { takePurse(a1); } catch { /* a private window; making the key says so */ } }, [a1]);
  useEffect(() => { if (!policy || on) return; const look = () => !document.hidden && loadSafe(safe).then((s) => s?.on && s.policy.address === policy && setOn(true), () => {}), i = setInterval(look, 4000); look(); return () => clearInterval(i); }, [policy, on, safe]);
  if (!policy && !/^0x[0-9a-f]{64}$/i.test(a1 || '')) return <section className="page"><h1>{t.phone.bad}</h1></section>;
  if (on) return <section className="page setup"><h1>{t.phone.done}</h1><p className="lead">{t.phone.doneD}</p><div className="acts"><Btn onClick={() => go(safe)}>{t.ready.go}</Btn></div></section>;
  if (policy) return <section className="page setup"><Steps names={t.phone.steps} at={3} /><h1>{t.phone.ready}</h1><p className="lead">{t.phone.readyD}</p><CheckWords policy={policy} /><div className="status" aria-live="polite"><p className="work"><i />{t.phone.wait}</p></div>
    <details className="again"><summary>{t.phone.stuck}</summary><Hand t={t} url={link('new', safe, policy)} note={t.phone.stuckD} /></details></section>;
  if (!begun) return <section className="page setup"><Steps names={t.phone.steps} at={0} /><h1>{t.phone.h}</h1><p className="lead">{t.phone.d}</p>{ios() && <p className="note strong">{t.setup.ios}</p>}<div className="acts"><Btn onClick={() => setBegun(true)}>{t.setup.begin}</Btn></div></section>;
  return <section className="page setup"><KeyMaker {...{ t, task }} address={safe} names={t.phone.steps} at={0} onStep={() => setBegun(false)} onKeys={async (k, st) => { onward('phone', safe, 'done', await A.publishKeys({ address: safe }, k, null, st)); }} /></section>;
}
/** Everything is ready: one signature and one transaction. This screen can be closed and opened again. */
function Opening({ t, wallet, onWallet, draft }) {
  const task = useTask(t), moved = wallet?.address !== draft.owners[0], finished = () => { dropDraft(draft.safe); go(draft.safe, 'ready'); };
  // It may have been created already: in another tab, or by a transaction whose answer never arrived. Only its first
  // owner can turn protection on there, so a protected Safe is this one, even with newer keys.
  useEffect(() => { let on = true; loadSafe(draft.safe).then((s) => on && s?.on && (s.policy.address === draft.policy ? finished() : (dropDraft(draft.safe), go(draft.safe))), () => {}); return () => { on = false; }; }, [draft.safe]);
  const open = () => task.run(async (st) => { await A.openSafe(draft, wallet, st); finished(); }, 'owner');
  return <section className="page setup"><Steps names={draft.phone ? t.byPhone.steps : t.create.steps} at={draft.phone ? 3 : 4} /><h1>{t.create.review}</h1><p className="lead">{t.create.reviewD}</p>
    <dl className="facts"><div><dt>{t.create.address}</dt><dd><code>{draft.safe}</code><p className="fine">{t.create.notYet}</p></dd></div><div><dt>{t.create.owners}</dt><dd>{draft.owners.map((o, i) => <code key={o}>{o}{i === 0 && ` · ${t.create.you}`}</code>)}</dd></div><div><dt>{t.create.need}</dt><dd>{t.create.of(draft.threshold, draft.owners.length)}, {t.create.plusShort}</dd></div><div><dt>{t.safety.words}</dt><dd><CheckWords policy={draft.policy} /></dd></div></dl>
    {moved && <p className="note strong">{t.create.moved(short(draft.owners[0]))}</p>}
    <div className="acts">{moved ? <Btn onClick={onWallet}>{t.wallet}</Btn> : <Btn busy={task.busy} onClick={open}>{t.create.go}</Btn>}</div><p className="fine">{t.create.fee} {t.create.saved}</p>
    <Status t={t} task={task} />
    <details className="again"><summary>{t.create.again}</summary><p>{t.create.againD}</p><Btn quiet busy={task.busy} onClick={() => { dropDraft(draft.safe); go('new'); }}>{t.create.againGo}</Btn></details></section>;
}
/** @param at a Safe whose keys exist, or are being made on a phone  @param found the key set, when the phone's own link names it */
export function Create({ t, wallet, onWallet, at, found }) {
  const task = useTask(t), [plan, setPlan] = useState(null), names = t.create.steps, [kept, setKept] = useState(0), draft = useMemo(() => (at ? draftOf(at) : null), [at, kept]), waiting = useMemo(() => (at ? [] : drafts()), [at]);
  if (draft && !draft.policy) return <ByPhone {...{ t, wallet, onWallet, draft }} found={isAddress(found || '') ? getAddress(found) : ''} onKeys={(policy) => { keepDraft({ ...draft, policy }); setKept(kept + 1); }} />;
  if (draft) return <Opening {...{ t, wallet, onWallet, draft }} />;
  if (!plan) return <section className="page setup"><Steps names={names} at={0} /><Unfinished t={t} list={waiting} />{coarse() && !wallet && !window.ethereum && <div className="note"><NoWallet t={t} /></div>}<Owners {...{ t, wallet, onWallet }} busy={task.busy} onDone={(owners, threshold, phone) => { const p = A.planSafe(owners, threshold); if (!phone) return setPlan(p); task.run(async () => { const d = await A.planForPhone(p); keepDraft(d); go('new', d.safe); }, 'checking'); }} /><Status t={t} task={task} /></section>;
  return <section className="page setup"><KeyMaker {...{ t, task, names }} at={1} address={plan.safe} onStep={() => setPlan(null)} onKeys={async (k, st) => { if (k.key.kind !== 'passkey') st('signing'); keepDraft({ ...plan, ...await A.proveKeys(plan.safe, k) }); onward('new', plan.safe); }} /></section>;
}
/** New Safes whose keys exist and that still have to be created. */
export function Unfinished({ t, list }) {
  const [made, setMade] = useState([]), left = list.filter((d) => !made.includes(d.safe));
  // One may have been created after all, by a transaction whose answer this page never saw.
  useEffect(() => { let on = true; for (const d of list) loadSafe(d.safe).then((s) => { if (s?.on) { dropDraft(d.safe); if (on) setMade((m) => [...m, d.safe]); } }, () => {}); return () => { on = false; }; }, [list]);
  return left.length > 0 && <div className="safes"><h2>{t.start.unfinished}</h2>{left.map((d) => <button type="button" key={d.safe} onClick={() => go('new', d.safe)}><code>{d.safe}</code><span>{d.policy ? t.start.finish : t.byPhone.left}</span></button>)}</div>;
}

/**
 * When owners and keys last approved something together, as first seen here. Turning protection on counts as the first time, so a
 * later time means a payment was approved since.
 */
const firstJoint = (safe) => { const k = `countersign/joint/${safe.address}`, now = Number(safe.state.lastJoint); try { const was = Number(localStorage.getItem(k)); if (was) return was; localStorage.setItem(k, now); } catch { /* private window */ } return now; };
/** What to do first with a protected Safe. Each line is ticked from what X Layer says, not from what was pressed. */
export function First({ t, safe }) {
  const since = useMemo(() => firstJoint(safe), [safe.address]), funded = safe.okb > 0n || Object.keys(TOKENS).some((x) => safe.holds[x] > 0n), paid = safe.nonce > 1n && Number(safe.state.lastJoint) > since;
  return <ol className="first">{[[funded, t.first.fund, t.first.fundD], [paid, t.first.pay, t.first.payD]].map(([done, h, d], i) => <li key={h} className={done ? 'did' : ''}><span className="nr">{done ? '✓' : i + 1}</span><div><b>{h}</b><p>{d}</p></div></li>)}</ol>;
}
/** X Layer's servers can be a few blocks apart, so the Safe, or its protection, may not be visible yet. */
export function Waiting({ t, address, safe, refresh }) {
  const [late, setLate] = useState(false), [again, setAgain] = useState(0);
  useEffect(() => { const i = setInterval(() => !document.hidden && refresh(), 2500), l = setTimeout(() => { setLate(true); clearInterval(i); }, 30_000); return () => { clearInterval(i); clearTimeout(l); }; }, [again, refresh]);
  return <section className="page">{late ? <><h1>{t.ready.late}</h1><p className="lead">{t.ready.lateD}</p><div className="acts"><Btn onClick={() => { setLate(false); setAgain(again + 1); refresh(); }}>{t.retry}</Btn>{safe ? <Btn second onClick={() => go(address)}>{t.ready.go}</Btn> : <Btn second onClick={() => go()}>{t.back}</Btn>}</div></> : <><h1>{t.ready.wait}</h1><p className="load" aria-busy="true">…</p></>}</section>;
}
/** The end of both ways in. */
export function Ready({ t, safe, ...p }) {
  return <section className="page ready"><div className="seal-sheet"><Field n={linesOf(safe)} /><h1 data-clear>{t.ready.h}</h1><p data-clear>{t.ready.d(safe.threshold, safe.owners.length)}</p></div>
    <code className="whole">{safe.address}</code><h2>{t.ready.next}</h2><First t={t} safe={safe} /><Fund {...{ t, safe, ...p }} />
    <div className="acts"><Btn onClick={() => go(safe.address)}>{t.ready.go}</Btn><Btn quiet onClick={() => go(safe.address, 'new')}>{t.pay.new}</Btn></div></section>;
}
