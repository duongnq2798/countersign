import { Icons } from '../frame.jsx';
import { MODEL } from '../links.js';
import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { getAddress, isAddress, zeroAddress } from 'viem';
import { isControl, isStop } from '../../core/decode.js';
import * as C from '../../core/countersign.js';
import { readLink } from '../../core/link.js';
import { LOOKS, listPace, orderPace, signPace } from '../../core/pace.js';
import { TOKENS } from '../../core/tokens.js';
import { runId } from '../../core/payees.js';
import { checkRecord } from '../../core/safe-service.js';
import { readContract } from '../../core/safe-tx.js';
import { short } from '../chain.js';
import { Field } from '../guard.jsx';
import { SIGNS, Slide } from '../parts.jsx';
import * as A from './actions.js';
import { Create, First, PhoneKey, Ready, Setup, TurnOn, Unfinished, Waiting } from './Create.jsx';
import { Approvers, Join, Only, Second } from './Second.jsx';
import { draftOf, drafts } from './drafts.js';
import { EXPLORER, USDT0, executed, fateOf, glance, howAllowed, learn, learnFrom, loadOne, loadPending, loadSafe, net, ownOne, readMany, readRefused, safesOf, sbtHolders, settleAll, tokenAt } from './net.js';
import { Fund } from './Fund.jsx';
import { Wallets } from './Wallets.jsx';
import { CheckWords, Order, Replaces, Slip } from './Order.jsx';
import { REFUSED, SAMPLE } from './sample.js';
import { askAgain, isBusy } from './service.js';
import { text } from './text.js';
import { dayIn, Btn, CODE, Fees, Hand, OKB, Said, Status, Unlock, about, atTitle, b64u, countWaiting, dayName, feeIn, go, hold, link, linesOf, money, nameOf, packed, say, tokenOf, totals, txLink, useBeat, useTask, when } from './ui.jsx';
import { keyFor, safesHere } from './vault.js';
import { readInput } from '../safe/verdict.js';
import { connect, insideSafe, recall, wallets } from './wallet.js';

// ------------------------------------------------------------------------------------------------------------------ pages
function Start({ t, wallet, onWallet }) {
  const [v, setV] = useState(''), [err, setErr] = useState(''), [mine, setMine] = useState(null), recent = useMemo(() => { try { return JSON.parse(localStorage.getItem('countersign/recent')) || []; } catch { return []; } }, []), waiting = useMemo(drafts, []);
  useEffect(() => { let on = true; setMine(null); if (wallet) safesOf(wallet.address).then((s) => on && setMine(s), () => on && setMine(undefined)); return () => { on = false; }; }, [wallet]);
  const List = ({ h, items }) => <div className="safes"><h2>{h}</h2>{items.map((a) => <button type="button" key={a} onClick={() => go(a)}><code>{a}</code></button>)}</div>;
  return <section className="page start"><h1>{t.start.h}</h1>
    <div className="ways">
      <article><h2>{t.start.make}</h2><p>{t.start.makeD}</p><div className="acts"><Btn onClick={() => go('new')}>{t.start.makeGo}</Btn></div></article>
      <article><h2>{t.start.have}</h2><p>{t.start.d}</p><form onSubmit={(e) => { e.preventDefault(); const a = v.trim(), [site, rest] = a.split('/app#/'); if (rest && site === location.origin) { location.hash = `/${rest}`; return; } const x = readInput(a); x.address ? go(x.address) : setErr(x.bad === 'typo' ? t.start.typo : t.start.bad); }}><label htmlFor="a">{t.start.label}</label><div className="field"><input id="a" value={v} onChange={(e) => { setV(e.target.value); setErr(''); }} placeholder="0x…" autoComplete="off" autoCapitalize="none" spellCheck="false" aria-invalid={!!err} /><button>{t.start.open}</button></div>{err && <p className="oops" role="alert">{err}</p>}</form>
        {!wallet && <div><Btn quiet onClick={onWallet}>{t.start.find}</Btn></div>}{mine?.length === 0 && <p className="fine">{t.start.none}</p>}{mine === undefined && <p className="fine">{t.err.service}</p>}</article>
    </div>
    <Unfinished t={t} list={waiting} />{mine?.length > 0 && <List h={t.start.yours} items={mine} />}{recent.length > 0 && <List h={t.start.recent} items={recent} />}
    {!net.dev && <button type="button" className="sample" onClick={() => go(SAMPLE, 'history')}><b>{t.sample.h}</b><span>{t.sample.d}</span></button>}
  </section>;
}

/** Only the first screen of a visit leads on by itself. Whoever comes back to it wants to be there. */
let arriving = location.hash.length < 3;
window.addEventListener('hashchange', () => { arriving = false; });
/**
 * What a device that holds an approval key opens on: its one payment, its one Safe, or the list of its Safes with what waits in each.
 * @param none what to show when none of its keys counts any more
 */
function Desk({ t, host, none }) {
  const here = useMemo(safesHere, []), [got, setGot] = useState({}), waiting = useMemo(drafts, []), first = useRef(true);
  // Each answer: what waits there, null when this key does not count in that Safe, 'silent' when X Layer did not say.
  useBeat(async () => {
    const fresh = first.current ? false : 'once';
    await Promise.all(here.map(async (a) => { const r = await A.deskOf(a, fresh).catch(() => 'silent'); setGot((m) => ({ ...m, [a]: r === 'silent' || (r?.down && m[a]?.safe) ? m[a] || 'silent' : r })); }));
    first.current = false;
  }, (idle, age) => listPace(idle, age, isBusy()) * here.length);
  const all = here.every((a) => got[a] !== undefined), list = here.filter((a) => got[a]), n = list.reduce((s, a) => s + (got[a].mine?.length || 0), 0), only = all && list.length === 1 && got[list[0]].safe ? got[list[0]] : null, lead = arriving && !host && !waiting.length && only; // an unfinished Safe is only offered here
  // Somebody is taking the protection away: that goes before any payment, and no list is calm while it lasts.
  const out = list.filter((a) => got[a].safe?.exit.live), alarm = (a) => (got[a].safe.exit.newPolicy === zeroAddress ? t.safety.alarm : t.safety.alarmKeys), sum = n + out.length;
  // "Nothing" is only said when every Safe and the service answered.
  const h = out.length ? alarm(out[0]) : n ? t.desk.hN(n) : list.every((a) => got[a].safe && !got[a].down) ? t.desk.h : t.desk.hSome;
  useEffect(() => { countWaiting(sum); return () => countWaiting(0); }, [sum]);
  // It takes this screen's place in the history, so the back button leaves instead of coming round again.
  useEffect(() => { if (lead) location.replace(`#/${[only.safe.address, ...(only.safe.exit.live ? ['safety'] : only.mine.length === 1 ? ['tx', only.mine[0]] : [])].join('/')}`); else if (all) atTitle(false); }, [!!lead, all, h]);
  if (!all || lead) return <p className="load" aria-busy="true">…</p>;
  if (!list.length) return none;
  return <section className="page start"><h1>{h}</h1><p className="lead">{out.length ? t.desk.alarmD : t.desk.d}</p><Said>{h}</Said>
    <div className="safes">{[...list].sort((a, b) => out.includes(b) - out.includes(a) || (got[b].mine?.length || 0) - (got[a].mine?.length || 0)).map((a) => { const g = got[a], k = g.mine?.length, bad = out.includes(a); return <button type="button" key={a} className={bad ? 'danger' : k ? 'waits' : ''} onClick={() => (bad ? go(a, 'safety') : go(a))}><code>{a}</code>{bad && <strong>{alarm(a)}</strong>}<span>{g === 'silent' ? t.desk.silent : `${k || (!g.down && !bad) ? `${t.desk.n(k)}. ` : ''}${g.down ? t.desk.part : `${about(g.safe.usdt ?? 0n, tokenOf(USDT0))}, ${about(g.safe.okb ?? 0n, OKB)}`}`}</span></button>; })}</div>
    <Unfinished t={t} list={waiting} />
    <div className="acts"><Btn second onClick={() => go('new')}>{t.desk.more}</Btn><Btn quiet onClick={() => go('start')}>{t.desk.open}</Btn></div></section>;
}

function useDecision(safe, item) {
  const [d, set] = useState(null);
  useEffect(() => { let on = true; if (safe?.policy && item) readMany([[C.abi, net.core, 'decision', [safe.address, item.hash]]]).then(([w]) => on && set(C.readDecision(w ?? 0n, safe.now)), () => {}); return () => { on = false; }; }, [safe, item?.hash]);
  return d;
}
const stampOf = (d) => (!d ? '' : d.approved ? 'approved' : d.refusedByPhone || d.refusedByPaper ? 'refused' : '');
function Row({ t, safe, item }) {
  const d = useDecision(safe, item), what = useMemo(() => A.explain(safe, item.tx), [safe, item]), [half, setHalf] = useState(0), pair = A.isPair(safe.policy);
  useEffect(() => { let on = true; if (pair) A.partsOf(safe, item.hash).then((p) => on && setHalf(p.length), () => {}); return () => { on = false; }; }, [safe, item.hash, pair]);
  return <button type="button" className="row" onClick={() => go(safe.address, 'tx', item.hash)}><Slip {...{ t, safe, item, what, half }} stamp={stampOf(d)} /></button>;
}
function Payments({ t, safe, pend, svcDown, look, refresh, mine, ...p }) {
  const fresh = safe.on && safe.nonce <= 1n, none = pend && !pend.items.length, calm = mine && !look && !svcDown && !mine.length && !safe.exit.live; // not while somebody announces an exit
  return <section>{mine && <Said>{mine.length ? t.desk.hN(mine.length) : none && calm ? t.desk.h : ''}</Said>}<div className="bar"><h2>{t.pay.h}</h2>{!look && <Btn onClick={() => go(safe.address, 'new')}>{t.pay.new}</Btn>}</div>
    {svcDown && <div className="note"><p>{t.svc}</p><Btn quiet onClick={() => { askAgain(); refresh(); }}>{t.retry}</Btn></div>}{pend?.rejected > 0 && <p className="note">{t.rejected(pend.rejected)}</p>}
    {!pend && !svcDown ? <p className="load" aria-busy="true">…</p> : none && fresh && !look ? <>{calm && <div className="empty calm"><h3>{t.desk.h}</h3><p>{t.desk.fresh}</p></div>}<First {...{ t, safe, pend, propose: Propose, ...p }} /><Fund {...{ t, safe, refresh, ...p }} /></> : none && !svcDown ? <div className="empty"><h3>{calm ? t.desk.h : t.pay.empty}</h3><p>{look ? t.pay.emptyLook : calm ? t.desk.none : t.pay.emptyD}</p>{look && <Btn second onClick={() => go(safe.address, 'history')}>{t.pay.seeHistory}</Btn>}</div> : <div className="rows">{pend?.items.map((i) => <Row key={i.hash} {...{ t, safe }} item={i} />)}</div>}
    {mine && !look && <div className="acts"><Btn quiet onClick={() => go()}>{t.desk.all}</Btn></div>}</section>;
}

/** The link for the others carries the whole payment, so it opens even when Safe's service is down. Only a very long list goes by its number. */
const linksOf = (safe, item) => { const full = txLink(safe, item), brief = item.listed && !item.local ? link(safe.address, 'tx', item.hash) : full; return { url: full.length < 3500 ? full : brief, qr: full.length < CODE ? full : brief }; };
const unchanged = (a, b) => a?.hash === b.hash && !a.asking && (a.listed ?? null) === (b.listed ?? null) && !a.local === !b.local && a.chain === b.chain && a.claims.length === b.claims.length && a.signatures.map((s) => s.signature).join() === b.signatures.map((s) => s.signature).join();
const SIGNED_BY = ['phone', 'paper', 'earlier'], SETTLED = ['ran', 'failed', 'replaced', 'unproven'], HOLD = 6000;

function Tx({ t, safe, hash, packed: inLink, wallet, onWallet, refresh, pend, host, look }) {
  const [item, setItem] = useState(undefined), [done, setDone] = useState(null), [ask, setAsk] = useState(null), [ran, setRan] = useState({}), task = useTask(t), key = keyFor(safe.address, safe.policy) || A.okxKeyFor(safe.policy, wallet);
  const [seen, setSeen] = useState(null), [fate, setFate] = useState(null), [again, setAgain] = useState(0), [who, setWho] = useState(undefined), [fold, setFold] = useState(null), [slow, setSlow] = useState(false), [late, setLate] = useState(false);
  const asked = useRef(0), shown = useRef(0), before = useRef(null), last = useRef(null), head = useRef(null), resume = useRef(null), now = useRef(null), focus = useRef(null);
  now.current = item?.hash && !item.asking ? item : null;
  const load = useCallback(async (fresh) => {
    const mine = ++asked.current; // answers can arrive out of order; an older one must not put back fewer signatures
    let r = null, failed = false, raw = null;
    try { raw = inLink && readLink(inLink, { safe: safe.address, hash }); } catch { /* a damaged link is the same as no link */ }
    const own = await ownOne(safe, hash, raw);
    // What the link or this device already knows is shown at once. Safe's service can take many seconds, or never answer.
    if (own && !shown.current) settleAll(safe, [own]).then(([x]) => !shown.current && setItem((i) => i || { ...x, asking: true }), () => {});
    try { r = await loadOne(safe, hash, own, fresh, now.current); } catch { failed = true; if (own && !now.current) r = (await settleAll(safe, [own]).catch(() => [own]))[0]; }
    if (mine > shown.current) { shown.current = mine; setItem((i) => (r ? (unchanged(i, r) ? i : r) : i?.hash ? i : failed ? 'down' : null)); } // a payment already on the screen stays there when one later question fails
  }, [safe, hash, inLink]);
  useEffect(() => { load(); }, [load]);
  const real = item && item.hash ? item : null, used = !!real && (real.tx.nonce < safe.nonce || (!!seen && real.tx.nonce < seen.nonce)), ended = (used && !task.busy) || !!done?.ran;
  if (real && !used) before.current = safe; // the Safe as it was while this waited: a receipt must not be drawn with the owners of a later day
  const then = done?.safe || before.current || safe, d = useMemo(() => (seen?.word == null ? null : C.readDecision(seen.word, safe.now)), [seen?.word, safe.now]), what = useMemo(() => real && A.explain(then, real.tx), [then, real]);
  const missing = real ? safe.threshold - real.signatures.length : 0, waits = !!real && !ended;
  // Somebody else may approve, refuse or sign while this is open. X Layer is asked one small question a second, Safe's service much less.
  useBeat(async () => {
    if (task.busy) return; // this device is about to find out by itself
    const g = await glance(safe, hash), o = last.current, n = { nonce: o && o.nonce > g.nonce ? o.nonce : g.nonce, word: g.word ?? o?.word ?? null, agreed: g.agreed };
    head.current = { n: g.head, at: Date.now() }; last.current = n;
    if (o && o.nonce === n.nonce && o.word === n.word && o.agreed === n.agreed) return;
    setSeen(n);
    if (o && o.agreed !== n.agreed) load();
    if (real.tx.nonce < n.nonce) refresh();
  }, orderPace, waits);
  useBeat(() => load('once'), (idle, age) => signPace(idle, age, isBusy()), waits && missing > 0, true);
  // Where both approvers are needed: who of them has signed. Null until X Layer has said so once.
  const pair = A.isPair(safe.policy), [parts, setParts] = useState(null), keysAt = pair && `${safe.policy.address}/${safe.generation}`, lookAt = async (own) => { const p = await A.partsOf(safe, hash); if (own && !p.some((x) => x.publicKey === own.publicKey)) p.push(own); setParts((o) => (o?.at === keysAt && p.every((x) => o.some((y) => y.signature === x.signature)) ? o : Object.assign(p, { at: keysAt }))); }, got = parts?.at === keysAt ? parts : null; // one server may be a few blocks behind, so what was seen once stays
  useBeat(async () => { if (!task.busy) await lookAt(); }, orderPace, waits && pair && !d?.approved);
  // Its number has been used. By this payment, or by another? Only what X Layer's receipts show is said.
  useEffect(() => {
    if (!ended) return;
    let on = true;
    const watched = !!before.current; setFate(null);
    (async () => { for (const [k, ms] of LOOKS.entries()) {
      if (ms) await new Promise((r) => setTimeout(r, ms));
      if (!on) return;
      const f = await fateOf(safe, real, { hint: done?.hash, head: head.current?.at > Date.now() - 3000 && head.current.n, fresh: (watched || k > 0) && 'once' }).catch(() => ({ kind: 'silent' }));
      if (!on) return;
      if (SETTLED.includes(f.kind)) return setFate(f);
      if (k >= (watched ? 4 : 1)) setFate(f); // somebody who saw it happen waits a little before "we could not find it"
    } })();
    return () => { on = false; };
  }, [ended, done?.hash, again]);
  // What this device sent itself is shown at once. Only a real Safe can have Countersign on; any other address is checked first, like a stranger's.
  const settled = fate && SETTLED.includes(fate.kind) ? fate : null, over = settled || (done?.ran && done.safe.on ? { kind: 'ran', chain: done.hash, by: done.rule ? 'rule' : '', both: done.both } : ended ? fate : null);
  useEffect(() => { if (real && !over) atTitle(); }, [!!real]);
  // Another device can end this while somebody stands on a button here. When that button is gone, the new title takes its place.
  useEffect(() => { const f = (e) => { focus.current = e.target; }; document.addEventListener('focusin', f); return () => document.removeEventListener('focusin', f); }, []);
  useEffect(() => { if (!over && !done) return; atTitle(!!done || (!!focus.current && !focus.current.isConnected)); window.scrollTo(0, 0); }, [over?.kind, done]);
  // An answer counts only for the approval state it was asked in, so nothing old is shown after a change.
  useEffect(() => { let on = true; if (waits) A.canRunNow(safe, real).then((v) => on && setRan({ v, d: d?.approved })); return () => { on = false; }; }, [safe, real, d, waits]);
  const [inRule, setInRule] = useState(false);
  useEffect(() => { let on = true; if (waits && safe.on) A.fitsLater(safe, real).then((v) => on && setInRule(v), () => on && setInRule(false)); return () => { on = false; }; }, [safe, real, waits]);
  // Once it ran, the address of this page says so too: whoever keeps or shares it finds the receipt, even where Safe's service does not know it.
  useEffect(() => { if (over?.kind === 'ran' && over.chain && inLink && real) window.history.replaceState(null, '', new URL(txLink(safe, { ...real, chain: over.chain })).hash); }, [over?.kind, over?.chain]);
  useEffect(() => {
    if (!waits || !what || what.blocked) return;
    let on = true;
    setWho((w) => w || (A.paidBy(what).length ? null : undefined));
    A.whoIs(safe, what).then((w) => { if (!on) return; setWho(w || undefined); if ((slowly.current || who?.unread) && w?.list?.some((x) => x.alike.length)) setLate(true); });
    return () => { on = false; };
  }, [real?.hash, what?.blocked, waits, safe.nonce, who?.unread ? safe : 0]);
  // Nobody should approve before a look-alike can be named. But an answer that does not come holds nobody up for long, and one that comes
  // after that moves the button away, so it rests for a moment.
  const slowly = useRef(false), looking = waits && !what.blocked && !who && A.paidBy(what).length > 0, holding = (looking && !slow) || late;
  useEffect(() => { if (!looking || slow) return; const i = setTimeout(() => { slowly.current = true; setSlow(true); }, HOLD); return () => clearTimeout(i); }, [looking, slow]);
  useEffect(() => { if (!late) return; const i = setTimeout(() => { slowly.current = false; setLate(false); }, 2500); return () => clearTimeout(i); }, [late]);
  useEffect(() => () => { resume.current = null; }, []);
  if (item === undefined) return <p className="load" aria-busy="true">…</p>;
  if (!real) return <section className="page"><h1>{item === 'down' ? t.tx.down : t.tx.gone}</h1><p className="lead">{item === 'down' ? t.tx.downD : t.tx.goneD}</p><div className="acts">{item === 'down' && <Btn onClick={() => { askAgain(); setItem(undefined); load(); }}>{t.retry}</Btn>}<Btn second={item === 'down'} onClick={() => go(safe.address)}>{t.tabs.pay}</Btn>{item !== 'down' && <Btn quiet onClick={() => go(safe.address, 'history')}>{t.rec.history}</Btn>}</div></section>;
  const no = real.tx.nonce, stamp = stampOf(d), cancels = !what.blocked && what.actions.length === 1 && what.actions[0].kind === 'cancel', empty = !what.blocked && what.actions.every((a) => a.kind === 'cancel'), sends = !what.blocked && what.actions.some((a) => a.kind === 'send'), pays = what.blocked || sends;
  // One sheet for all of it, always in the same place, so that the order on the screen is signed and stamped and not replaced by another.
  const sheet = (head, order, body, said) => <><Said>{said}</Said><section className={`page ${head ? 'done' : 'tx'}`}>{head}<Order key="order" {...{ t, safe: then, item: real, what, ...order }} />{body}</section></>;
  const title = (h, lead) => <div className="title"><h1>{h}</h1>{lead && <p className="lead">{lead}</p>}</div>, back = (second) => <Btn second={second} onClick={() => go(safe.address)}>{t.tx.back}</Btn>, see = (chain, first) => <a className={first ? 'go' : 'quiet'} href={`${EXPLORER}tx/${chain}`} target="_blank" rel="noreferrer">{t.tx.view}</a>;

  if (over?.kind === 'ran') {
    const { by, chain, signers, seals } = over, names = settled ? signers || (real.signatures.length >= then.threshold ? real.signatures : null) : undefined, h = empty ? t.tx.cancelled : sends ? t.tx.done : t.tx.changed, lead = empty ? t.tx.cancelledD : sends ? t.tx.doneD : what.actions.some((a) => a.kind === 'admin') ? t.tx.askedD : t.tx.changedD, signed = by ? SIGNED_BY.includes(by) : then.on;
    const order = { names, stamp: signed ? 'approved' : '', rule: by === 'rule', third: signed || by === 'rule', seals: signed && (seals || (!by && over.both)) ? [seals || 2, seals || 2] : undefined, end: empty ? 'cancelled' : sends ? 'paid' : 'accepted', past: true };
    return sheet(title(h, lead), order, <>
      {by && settled && <dl className="facts"><div><dt>{t.rec.how}</dt><dd><b>{seals > 1 ? t.hist.byTwo : t.hist.by[by]}</b><p className="fine">{t.hist.byD[by]}</p></dd></div><div><dt>{t.rec.at}</dt><dd><time dateTime={new Date(over.at * 1000).toISOString()}>{when(over.at, true)}</time></dd></div>{over.fee > 0n && <div><dt>{t.rec.fee}</dt><dd>{t.rec.okb(feeIn(over.fee))}</dd></div>}</dl>}
      <div className="acts">{back()}{see(chain)}</div>
      {settled && <Hand t={t} {...linksOf(safe, { ...real, signatures: names || [], chain })} qr="" note={t.rec.share(sends)} />}</>, !done && `${h}. ${lead}`);
  }
  if (ended) {
    const [h, lead] = !over ? [] : over.kind === 'replaced' ? (over.empty ? [t.tx.cancelled, t.rec.cancelledD(no)] : [t.rec.replaced, t.rec.replacedD(no)]) : over.kind === 'failed' ? [t.rec.failed, t.rec.failedD(no)] : over.kind === 'unproven' ? [t.rec.unproven, t.rec.unprovenD(pays)] : [t.rec.unknown, over.kind === 'silent' ? t.rec.silent : over.down ? t.rec.unknownDown(no) : t.rec.unknownD(no)];
    const finding = (before.current ? t.rec.finding : t.rec.findingOld)(no), order = { stamp: over?.kind === 'unproven' ? '' : stamp, past: true, end: !settled || over.kind === 'unproven' ? '' : over.kind === 'failed' ? 'failed' : over.empty ? 'cancelled' : 'replaced' };
    return sheet(over && title(h, lead), order, !over ? <div className="status"><p className="work"><i />{finding}</p></div> : <div className="acts">
      {over.kind === 'replaced' ? <Btn onClick={() => go(safe.address, 'tx', over.hash, packed(over))}>{t.rec.other}</Btn> : over.kind === 'unproven' ? see(over.chain, true) : over.kind !== 'failed' && <><Btn onClick={() => { askAgain(); setAgain(again + 1); }}>{t.retry}</Btn><Btn second onClick={() => go(safe.address, 'history')}>{t.rec.history}</Btn></>}
      {back(over.kind !== 'failed')}{over.chain && over.kind !== 'unproven' && see(over.chain)}</div>, over ? `${h}. ${lead}` : finding);
  }
  // The end of an action that ran nothing yet: recorded for later, or refused.
  if (done) { const mayStill = !done.no && wallet && safe.owners.includes(wallet.address) && missing > 0 && !real.signatures.some((s) => s.owner === wallet.address);
    return sheet(title(done.no ? t.pay.refused : t.tx.recorded, done.no ? !empty && t.tx.refusedD : A.isNext(safe, real) || missing > 0 ? t.tx.recordedD : t.tx.recordedLater(no - 1n)), { stamp: done.no ? 'refused' : 'approved', seals: done.both ? [2, 2] : undefined, end: done.no ? 'refused' : '' },
      <div className="acts">{mayStill && <Btn onClick={() => setDone(null)}>{t.tx.signToo}</Btn>}{back(mayStill)}{done.no && !empty && <Btn second onClick={() => { setDone(null); setFold(true); }}>{t.tx.cancel}</Btn>}{see(done.hash)}</div>); }

  const runs = ran.d === d?.approved ? ran.v ?? null : null, ok = A.usable(what), next = A.isNext(safe, real), owner = wallet && safe.owners.includes(wallet.address), signedBy = (w) => real.signatures.some((s) => s.owner === w.address), mine = wallet && signedBy(wallet);
  const way = wallet && A.wayOf(safe, wallet.address), sign = async (chain, by = wallet) => { if (await task.run((st) => A.ownerSign(safe, real.tx, by, !real.listed, st, real.local ? real.signatures : [], chain), 'owner')) load(); };
  // Owners without an ordinary key that counts, who have not agreed yet.
  const keyless = Object.keys(safe.kinds).filter((o) => !real.signatures.some((s) => s.owner === o)).length, long = owner && real.local && real.signatures.some((s) => s.owner === wallet.address && readContract(s.signature));
  const finish = async (fn) => { const r = await task.run(fn); if (r?.half) { setAsk(null); if (r.item) setItem(r.item); setParts((o) => Object.assign([...(o || []).filter((x) => x.publicKey !== r.part.publicKey), r.part], { at: keysAt })); lookAt(r.part).catch(() => {}); atTitle(true); window.scrollTo(0, 0); } else if (r) { setAsk(null); if (r.ran && what.actions.some((a) => a.kind === 'install')) go(safe.address, 'ready'); else { if (r.item) setItem(r.item); setDone({ ...r, safe, rule: r.ran && !!runs && stamp !== 'approved' }); } setTimeout(refresh, 4000); } refresh(); }; // asked twice: another X Layer server may be a few blocks behind
  const approve = (signer) => finish((st) => A.approve(safe, real, signer, wallet, st));
  const usePaper = () => { task.run(async () => null); setAsk({ kind: 'paper', then: (words) => approve({ by: 'paper', words }) }); };
  const useKey = (fn, paper) => (key.kind !== 'phrase' ? fn({ by: 'phone', key }) : setAsk({ kind: 'phrase', paper, then: (phrase) => fn({ by: 'phone', key, phrase }) }));
  // Whoever pressed "Sign" before a wallet was connected need not press it again, as long as it is still this payment in this state. An
  // owner who would have to send a transaction instead of signing is asked first.
  resume.current = (at, w) => { if (at !== hash + stamp || ask || task.busy || !ok || missing <= 0 || signedBy(w)) return; if (!safe.owners.includes(w.address)) task.run(async () => { throw new Error('not owner'); }); else if (A.wayOf(safe, w.address) !== 'chain') sign(false, w); };
  const connect = () => { const at = hash + stamp; onWallet((w) => resume.current?.(at, w)); };
  const fits = safe.on && !runs && inRule && stamp !== 'approved' && !A.isNext(safe, real), needs = safe.on && stamp !== 'approved' && !runs && !fits, rule = (a) => a.kind === 'budget' || a.kind === 'order', warn = what.actions.some((a) => isControl(a) && a.kind !== 'install' && a.kind !== 'admin' && !rule(a)), asks = what.actions.some((a) => a.kind === 'admin'), standing = what.actions.some((a) => rule(a) && !isStop(a));
  // Refusing is for good, so a cancellation has no such button: refusing it by mistake would lock its number.
  // One that a phone approved and that has not run yet can still be refused, by either phone. What the paper key approved cannot.
  const mySeal = pair && key && got?.some((p) => p.publicKey === key.publicKey), half = pair && needs && stamp !== 'refused' && got?.length > 0, gave = half && mySeal && got.length < 2, endsOn = half && dayIn(Math.min(...got.map((p) => p.until))); // this device has done its part
  const two = safe.policy?.phones.length > 1, canRefuse = key && !cancels && (needs ? stamp !== 'refused' : stamp === 'approved' && d && !d.paper), byPaper = ok && needs && <Btn quiet busy={task.busy || holding} onClick={usePaper}>{t.tx.paper}</Btn>;
  const later = !next && t.pay.later(no - 1n), poor = ok && next && runs !== true && A.poor(safe, what), other = pend?.items.find((i) => i.hash === A.cancelHash(safe, no));
  // How not to pay is one quiet line, until there is a reason to think of it.
  const suspect = warn || !ok || stamp === 'refused' || !!who?.list?.some((x) => x.alike.length), inside = (key && byPaper) || canRefuse || !cancels;
  // When Safe's service does not have the payment, nobody else can see it unless they get this code, so it is what the screen is for.
  const links = linksOf(safe, real), alone = (!real.listed || real.local) && !real.asking, big = (alone || gave) && links.qr.length < CODE, hand = (needs && !key || gave || missing > 0 || long) && ok && <Hand t={t} {...links} big={big} h={big && (gave ? t.pair.scanH : needs && !key ? t.tx.scanH : missing > 0 ? t.tx.scanOwner : '')} note={gave && !alone ? t.pair.scanD : gave ? t.pair.scanAlone : big ? (real.listed === null ? t.tx.scanSilent : t.tx.scanD) : (alone ? `${real.listed === null ? t.tx.silent : t.tx.unlisted} ` : '') + (needs && !key ? t.tx.askD : missing > 0 ? t.setup.sendOwner : '')} />;
  return sheet(gave ? title(t.pair.gave, t.pair.gaveD(endsOn)) : null, { stamp, seals: half ? [got.length, 2] : undefined, rule: safe.on && !!runs && stamp !== 'approved', who: looking && slow ? { one: A.paidBy(what).length === 1, unread: true } : who }, <>
    {look && <p className="note">{t.sample.look}</p>}
    {!look && !ask && big && hand}
    {warn && ok && <p className="note strong">{t.warn}</p>}{asks && ok && <p className="note strong">{t.warnAdmin}</p>}{standing && ok && !warn && <p className="note">{t.warnRule}</p>}
    {look ? null : ask ? <Unlock t={t} kind={ask.kind} note={ask.kind === 'paper' && what.actions.some((a) => a.kind === 'keys') && safe.on ? t.unlock.paperNow : ''} busy={task.busy} onOk={ask.then} onCancel={() => setAsk(null)} onPaper={ask.paper && task.error === t.err['wrong phrase'] && usePaper} /> : <>
      {ok && needs && <p>{stamp === 'refused' ? t.tx.refusedNow : gave ? (missing > 0 ? t.pair.alsoOwners(missing) : later || t.pair.thenRuns) : half ? `${got.length > 1 ? t.pair.again : t.pair.last} ${missing > 0 ? t.pair.lastOwners(missing, endsOn) : later || (got.length > 1 ? '' : t.tx.thenRuns)}` : pair ? `${t.pair.first} ${missing > 0 ? t.tx.needOwners(missing) : later || ''}` : missing > 0 ? t.tx.needOwners(missing) : later || t.tx.thenRuns}</p>}
      {ok && !needs && missing <= 0 && later && <p>{later}</p>}{poor ? <p className="note">{t.tx.poor}</p> : ok && !needs && missing <= 0 && next && runs === false && <p className="note">{t.tx.cannot}</p>}
      {ok && fits && <p className="note">{t.tx.fits}</p>}
      {ok && !needs && safe.on && runs && stamp !== 'approved' && <p>{t.tx.noPhone}</p>}
      {ok && missing > 0 && owner && !mine && <div className="acts"><Btn busy={task.busy} onClick={() => sign()}>{way === 'chain' ? t.up.sign : t.tx.sign}</Btn>{(way === 'account' || task.error === t.err['use chain']) && <Btn quiet busy={task.busy} onClick={() => sign(true)}>{t.up.sign}</Btn>}</div>}
      {ok && needs && key && stamp !== 'refused' && !gave && <div className="slider"><Slide label={task.busy ? t.stage[task.stage] : holding ? (late ? t.who.lateLook : t.who.look) : t.tx.slide} tapLabel={t.tx.tap} disabled={task.busy || holding || (pair && !got)} rest={(holding || (pair && !got)) && !task.busy} onDone={() => useKey(approve, true)} /></div>}{ok && needs && key && two && !cancels && stamp !== 'refused' && <p className="fine">{pair ? t.pair.leaving : t.second.leaving}</p>}
      {ok && needs && !key && <p className="note">{t.tx.noKey}</p>}
      {ok && missing > 0 && keyless > 0 && <p className="note">{owner && !mine && way !== 'sign' ? t.up.you[way] : t.up.some(keyless, safe.version === '1.5.0')}</p>}
      {ok && long && (missing > 0 || needs) && <div className="note"><p>{t.up.long}</p><div className="acts"><Btn quiet busy={task.busy} onClick={() => sign(true)}>{t.up.sign}</Btn></div></div>}
      <div className="acts">
        {ok && runs && <Btn busy={task.busy || holding} onClick={() => finish(async (st) => ({ ...(await A.run(safe, real, wallet, st)), ran: true }))}>{t.tx.send}</Btn>}
        {ok && missing > 0 && !wallet && <Btn quiet={needs && !!key} onClick={connect}>{t.tx.sign}</Btn>}
        {!key && byPaper}
      </div></>}
    <Status t={t} task={task} />
    {!look && !ask && !big && hand}
    {inside && !ask && !look && <details className="again wrong" open={fold ?? suspect} onToggle={(e) => setFold(e.currentTarget.open)}><summary>{pays ? t.wrong.pay : t.wrong.change}</summary>
      {(canRefuse || (key && byPaper)) && <div className="aside"><div className="acts">{canRefuse && <Btn quiet busy={task.busy} onClick={() => useKey((signer) => finish(async (st) => ({ ...(await A.refuse(safe, real.hash, signer, wallet, st)), no: true })))}>{t.tx.refuse}</Btn>}{key && byPaper}</div>{canRefuse && <p>{two ? t.second.refuseD : t.tx.refuseD}</p>}</div>}
      {!cancels && <div className="aside"><h2>{pays ? t.tx.cancel : t.tx.cancelChange}</h2><p>{host ? t.tx.cancelHost : (pays ? t.tx.cancelD : t.tx.cancelChangeD)(no, safe.on)}</p>{!host && (other ? <div className="acts"><Btn quiet onClick={() => go(safe.address, 'tx', other.hash)}>{t.tx.cancelSee}</Btn></div> : <Propose quiet {...{ t, safe, wallet, onWallet }} calls={A.cancelCalls(safe)} nonce={no} label={pays ? t.tx.cancel : t.tx.cancelChange} busy={task.busy} />)}</div>}
    </details>}</>, `${t.pay.owners(Math.min(real.signatures.length, safe.threshold), safe.threshold)}${stamp ? `. ${t.pay[stamp]}` : half ? `. ${gave ? t.pair.gave : t.pay.half(got.length)}` : ''}`);
}

/** Signs a new Safe transaction as an owner and opens it, or hands the calls to Safe{Wallet} when running inside it. Without `nonce` it takes the first free number. */
function Propose({ t, safe, calls, wallet, onWallet, host, nonce, label, busy, quiet, second }) {
  const task = useTask(t), resume = useRef(null), same = JSON.stringify([calls, nonce], (_, v) => (typeof v === 'bigint' ? String(v) : v));
  useEffect(() => () => { resume.current = null; }, []);
  // Safe{Wallet} would create it in the Safe that is open there, which is not the one on this screen.
  if (host && host.address !== safe.address) return <div className="note strong"><p>{t.setup.away}</p><div className="acts"><Btn quiet onClick={() => go(host.address)}>{t.setup.awayGo}</Btn></div></div>;
  const act = async (chain, by = wallet) => {
    const tx = host ? null : await task.run(async () => A.newTx(safe, calls, nonce ?? await A.freeNumber(safe)), 'owner');
    if (!host && !tx) return;
    const r = await task.run(async (st) => (host ? { hash: await host.propose(calls), listed: true } : A.ownerSign(safe, tx, by, true, st, [], chain)), 'owner');
    if (r) go(safe.address, 'tx', r.hash, ...(r.listed ? [] : [packed({ tx, signatures: r.signature ? [{ signature: r.signature }] : [] })]));
  };
  // After connecting it goes on with what was pressed, if that is still what stands on the screen.
  resume.current = (at, w) => { if (at !== same || !calls || busy || task.busy) return; if (!safe.owners.includes(w.address)) task.run(async () => { throw new Error('not owner'); }); else if (A.wayOf(safe, w.address) !== 'chain') act(false, w); };
  return <><div className="acts"><Btn quiet={quiet} second={second} busy={busy || task.busy} onClick={wallet || host ? () => act() : () => onWallet((w) => resume.current?.(same, w))}>{label}</Btn>{!host && task.error && (task.error === t.err['use chain'] || (wallet && A.wayOf(safe, wallet.address) === 'account')) && <Btn quiet busy={busy || task.busy} onClick={() => act(true)}>{t.up.sign}</Btn>}</div><Status t={t} task={task} /></>;
}
const isoIn = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

/** Which currency to pay in: the two most used, whatever else the Safe holds, or any other token by its address. */
function Currency({ t, safe, token, onToken }) {
  const [other, setOther] = useState(false), [v, setV] = useState(''), [state, setState] = useState(''), asked = useRef(0);
  const held = Object.keys(safe.holds).filter((a) => a === USDT0 || safe.holds[a] > 0n).map((a) => tokenAt(a)).filter(Boolean), list = [...held.filter((x) => x.address === USDT0), OKB, ...held.filter((x) => x.address !== USDT0)];
  const look = async (x) => { setV(x); setState(''); const a = x.trim(), n = ++asked.current; onToken(null); if (!isAddress(a, { strict: false })) return; setState('look'); try { await learn([a]); if (n !== asked.current) return; const found = tokenAt(getAddress(a.toLowerCase())); setState(found ? '' : 'none'); onToken(found); } catch { if (n === asked.current) setState('net'); } };
  return <><fieldset className="seg"><legend>{t.make.token}</legend>{list.map((x) => <button type="button" key={x.address || 'okb'} aria-pressed={!other && token?.address === x.address} onClick={() => { setOther(false); asked.current++; onToken(x); }}>{nameOf(x)}</button>)}<button type="button" aria-pressed={other} onClick={() => { setOther(true); look(v); }}>{t.make.other}</button></fieldset>
    {other && <div className="stack"><label htmlFor="tok">{t.make.tokenAt}</label><input id="tok" value={v} onChange={(e) => look(e.target.value)} placeholder="0x…" autoComplete="off" autoCapitalize="none" spellCheck="false" />{state === 'look' && <p className="fine">{t.stage.checking}</p>}{state === 'none' && <p className="oops" role="alert">{t.make.noToken}</p>}{state === 'net' && <p className="oops" role="alert">{t.net}</p>}</div>}
    {token?.unlisted && <p className="note">{t.make.unlisted(nameOf(token))}</p>}</>;
}
function New({ t, safe, ...p }) {
  const [token, setToken] = useState(() => (safe.usdt || !safe.okb ? tokenAt(USDT0) : OKB)), [who, setWho] = useState(''), [rep, setRep] = useState(''), [until, setUntil] = useState(() => isoIn(365)), [now, setNow] = useState(true), [have, setHave] = useState(null);
  // A token chosen by its address is not among the balances read with the Safe yet.
  useEffect(() => { let on = true; setHave(token ? (token.address ? safe.holds[token.address] ?? null : safe.okb) : null); if (token?.address && safe.holds[token.address] === undefined) A.balanceIn(token.address, safe.address).then((n) => on && setHave(n), () => {}); return () => { on = false; }; }, [token, safe]);
  const { rows, bad, vague, comma } = useMemo(() => (token ? A.readPayments(who, token) : { rows: [], bad: [], vague: [], comma: [] }), [who, token]), sum = rows.reduce((s, r) => s + r.amount, 0n), over = have !== null && sum > have, dup = new Set(rows.map((r) => r.to)).size !== rows.length, self = who.toLowerCase().includes(safe.address.toLowerCase()), top = token && have !== null && have > 0n && (self || over), atToken = token?.address && rows.some((r) => r.to === token.address);
  const valid = token && rows.length && !bad.length && !vague.length && !comma.length && !atToken && !(over && (now || !rep)) && (!rep || until >= isoIn(0));
  const erc = token?.address ? token : null, calls = useMemo(() => (valid ? [...(now || !rep ? A.paymentCalls(rows, erc) : []), ...(rep ? [A.ruleCall(rows, erc, rep, until)] : [])] : null), [valid, rows, token, rep, until, now]);
  return <section className="page make"><h1>{t.make.h}</h1>
    <Currency {...{ t, safe, token }} onToken={setToken} />{token && have !== null && <p className="fine">{t.make.have(about(have, token))}</p>}
    {token && have === 0n && <Fund {...{ t, safe, token, ...p }} />}
    <label htmlFor="who">{t.make.who}</label><p className="fine" id="whoD">{t.make.whoD}</p><textarea id="who" rows="5" value={who} onChange={(e) => setWho(e.target.value)} placeholder={'0x…, 250'} aria-describedby="whoD" spellCheck="false" autoComplete="off" />
    {bad.length > 0 && <p className="oops" role="alert">{t.make.bad(bad)}</p>}{vague.length > 0 && <p className="oops" role="alert">{t.make.vague(vague)}</p>}{comma.length > 0 && <div className="note"><p>{t.make.comma(comma[0].line)}</p><div className="acts"><Btn second onClick={() => setWho(who.split(/\r?\n/).map((l, i) => { const at = l.lastIndexOf(comma[0].was); return i === comma[0].line - 1 ? l.slice(0, at) + comma[0].now + l.slice(at + comma[0].was.length) : l; }).join('\n'))}>{t.make.use(comma[0].now)}</Btn></div></div>}{rows.length > 0 && !bad.length && !vague.length && !comma.length && <p className="sum">{t.make.sum(rows.length, money(sum, token))}</p>}{dup && <p className="note">{t.make.dup}</p>}{self && <p className="note">{t.make.self}</p>}{atToken && <p className="oops" role="alert">{t.make.atToken}</p>}{over && (now || !rep) && <p className="oops" role="alert">{t.make.over}</p>}
    {top && <Fund {...{ t, safe, token, ...p }} />}
    {safe.on && <><label htmlFor="rep">{t.make.repeat}</label><select id="rep" value={rep} onChange={(e) => setRep(e.target.value)}><option value="">{t.make.no}</option>{C.PERIODS.map((x) => <option key={x} value={x}>{t.rules.per(t.period[x])}</option>)}</select>
      {rep && <div className="two"><div><label htmlFor="until">{t.make.until}</label><input id="until" type="date" min={isoIn(0)} value={until} onChange={(e) => setUntil(e.target.value)} /></div><label className="tick-row"><input type="checkbox" checked={now} onChange={(e) => setNow(e.target.checked)} />{t.make.now}</label><p className="fine">{rows.length > 1 ? t.make.repeatMany : t.make.repeatOne}{now && ` ${t.make.extra}`}</p>{valid && rows.length === 1 && <Replaces {...{ t, safe }} token={erc?.address || null} to={rows[0].to} />}</div>}</>}
    <Propose {...{ t, safe, ...p }} calls={calls} label={t.make.sign} busy={!calls} /></section>;
}

function Rules({ t, safe, look, ...p }) {
  const [list, setList] = useState(null), [down, setDown] = useState(false), [again, setAgain] = useState(0), [may, setMay] = useState(''), late = useRef(0);
  useEffect(() => { if (may !== 'behind' || late.current > 7) return; const i = setTimeout(() => { late.current++; setAgain((n) => n + 1); }, 12_000); return () => clearTimeout(i); }, [may, list]);
  useEffect(() => { let on = true; (async () => {
    const found = new Map();
    const page = await executed(safe);
    for (const raw of page.results) { let r;  try { r = await checkRecord(safe.address, raw, []); } catch { continue; }
      for (const a of A.explain(safe, r.tx).actions) if (a.kind === 'budget' || a.kind === 'order') { const id = a.kind === 'budget' ? C.ruleId.payee(safe.address, safe.generation, a.token, a.to) : a.call && C.ruleId.order(safe.address, safe.generation, a.call); if (id && !found.has(id)) found.set(id, a); } }
    const ids = [...found.keys()], out = ids.length ? await readMany(ids.flatMap((id) => [[C.abi, net.core, 'rules', [id]], [C.abi, net.core, 'remaining', [id]]])) : [];
    if (on) { setDown(false); setMay(page.behind ? 'behind' : page.more ? 'more' : ''); } if (on) setList(ids.map((id, i) => ({ id, a: found.get(id), rule: out[2 * i], left: out[2 * i + 1] })).filter((x) => x.rule && x.rule[0] > 0n));
  })().catch(() => on && setDown(true)); return () => { on = false; }; }, [safe, again]);
  const today = safe.now / 86400;
  return <section><div className="bar"><h2>{t.rules.h}</h2></div>{safe.exit.rulesFrozen && <p className="note strong">{t.rules.frozen}</p>}{down && <div className="note"><p>{t.rules.down}</p><Btn quiet onClick={() => setAgain((x) => x + 1)}>{t.rules.retry}</Btn></div>}
    {list && may && !down && <p className="note">{t.rules.may[may]}</p>}
    {list && !list.length && !may && <div className="empty"><h3>{t.rules.empty}</h3><p>{t.rules.emptyD}</p>{!look && <Btn onClick={() => go(safe.address, 'new')}>{t.pay.new}</Btn>}</div>}
    <div className="rules">{list?.map(({ id, a, rule, left }) => { const tok = a.kind === 'budget' ? tokenOf(a.token) : null, known = !tok || !tok.strange, ended = today > Number(rule[3]) + 1, call = a.kind === 'order' ? a.call : null;
      return <article key={id}><div>{tok ? <><strong>{money(rule[0], tok)}</strong> {t.rules.per(t.period[C.PERIODS[rule[4]]])}<code>{a.to}</code></> : <><strong>{totals(a.inner.actions).join(' + ')}</strong> {t.rules.per(t.period[C.PERIODS[rule[4]]])}</>}<p className="fine">{[!tok && t.rules.list(a.inner.actions.length), ended ? t.rules.ended : tok ? t.rules.left(money(left, tok)) : left > 0n ? '' : t.rules.used, `${t.act.until} ${dayName(rule[3])}`].filter(Boolean).join(' · ')}</p></div>
        {!look && !ended && known && left > 0n && !safe.exit.rulesFrozen && <Propose second {...{ t, safe, ...p }} calls={call ? [call] : A.paymentCalls([{ to: a.to, amount: left }], tok.address ? tok : null)} label={t.rules.payAgain} />}{!look && !ended && <Propose quiet {...{ t, safe, ...p }} calls={[A.stopCall(a, rule)]} label={t.rules.stop} />}</article>; })}</div></section>;
}

const PAGE = 8, V1 = '0x6107ADE0C3179612F175A7c323131B4d1afE3a05'; // our first version, which only our own test Safe used
/** Everything a transaction did, in a few words: money first, then each other thing. */
function titleOf(t, what) {
  const name = (a) => (isStop(a) ? t.act.stop : a.kind === 'budget' ? `${t.act.budget(t.period[a.period])}: ${money(a.cap, tokenOf(a.token))}` : a.kind === 'order' ? t.act.order(a.runs, t.period[a.period]) : a.kind === 'allow' ? `${t.act.allow(a.unlimited)} ${short(a.spender)}` : a.kind === 'threshold' ? t.act.threshold(a.threshold) : a.kind === 'unknown' ? `${t.act.unknown} ${short(a.to)}` : a.kind === 'admin' ? `${t.act.admin[a.name]}: ${short(a.contract)}` : a.kind === 'pull' ? `${t.act.pull}: ${money(a.amount, a.token)}` : t.act[a.kind] || t.hist.other);
  if (what.actions.some((a) => a.kind === 'setGuard' && a.guard === V1)) return t.act.install;
  const on = what.actions.some((a) => a.kind === 'install'), rest = what.actions.filter((a) => a.kind !== 'send' && a.kind !== 'install' && !(on && a.kind === 'keys')), parts = [...totals(what.actions), ...(on ? [t.act.install] : []), ...new Set(rest.map(name))];
  return !parts.length ? t.hist.other : parts.length > 3 ? `${parts.slice(0, 2).join(' + ')} + ${t.hist.others(parts.length - 2)}` : parts.join(' + ');
}
/** What already happened. The list comes from Safe's service, but a line is only shown as done when the chain's own receipt says so. */
function History({ t, safe }) {
  const [list, setList] = useState(null), [refused, setRefused] = useState([]), [info, setInfo] = useState({}), [down, setDown] = useState(false), [show, setShow] = useState(PAGE), [how, setHow] = useState({}), [again, setAgain] = useState(0), [tick, setTick] = useState(0), asked = useRef(new Set()), late = useRef(0);
  useEffect(() => { let on = true; (async () => {
    const page = await executed(safe), out = [];
    for (const raw of page.results) try { const r = await checkRecord(safe.address, raw, []); if (/^0x[0-9a-f]{64}$/i.test(raw.transactionHash || '')) out.push({ ...r, chain: raw.transactionHash, at: Date.parse(raw.executionDate) / 1000 || 0 }); } catch { /* not what it claims to be */ }
    await learnFrom(safe.address, out);
    // Number by number: which ones ran while version 1 was the Safe's guard.
    let v1 = false;
    for (const i of [...out].sort((a, b) => (a.tx.nonce < b.tx.nonce ? -1 : 1))) { const acts = A.explain(safe, i.tx).actions; if (acts.some((a) => a.kind === 'setGuard' && a.guard === V1)) { v1 = true; i.v1 = 'on'; } else if (acts.some((a) => a.kind === 'install' || a.kind === 'removeGuard' || a.kind === 'setGuard')) v1 = false; else if (v1) i.v1 = 'was'; }
    if (on) { setDown(false); setList(out); setInfo({ more: page.more, hidden: page.results.length - out.length, behind: page.behind }); }
  })().catch(() => on && setDown(true)); return () => { on = false; }; }, [safe.address, safe.nonce, again]);
  useEffect(() => { let on = true; const known = REFUSED[safe.address] || []; if (refused.length < known.length) Promise.all(known.map((x) => readRefused(safe, x.tx, x.nonce).catch(() => null))).then((l) => on && setRefused(l.filter(Boolean))); return () => { on = false; }; }, [safe.address, tick]);
  const all = useMemo(() => list && [...list, ...refused].sort((a, b) => b.at - a.at), [list, refused]);
  // One receipt after another: X Layer's public node takes only a few requests at a time. A line that got no answer is asked again.
  useEffect(() => { let on = true; (async () => { for (const i of (all || []).slice(0, show)) { if (!on) return; const id = runId(i); if (i.refused || asked.current.has(id)) continue; asked.current.add(id); const h = await howAllowed(safe, i, i.chain).catch(() => undefined); if (!h) asked.current.delete(id); if (h !== undefined) setHow((m) => ({ ...m, [id]: h })); } })(); return () => { on = false; }; }, [all, show, tick]);
  // The page reads the Safe again every few seconds; whatever is still missing is then tried again too.
  useEffect(() => { if (down) setAgain((n) => n + 1); if ((all || []).slice(0, show).some((i) => !i.refused && !how[runId(i)]) || refused.length < (REFUSED[safe.address] || []).length) setTick((n) => n + 1); }, [safe]);
  // Safe's service lists a payment some seconds after X Layer ran it.
  useEffect(() => { if (!info.behind || late.current > 7) return; const i = setTimeout(() => { late.current++; setAgain((n) => n + 1); }, 12_000); return () => clearTimeout(i); }, [info]);
  const chain = <a className="quiet" href={`${EXPLORER}address/${safe.address}`} target="_blank" rel="noreferrer">{t.hist.onExplorer}</a>;
  return <section><div className="bar"><h2>{t.hist.h}</h2></div>{info.behind && !down && <div className="note"><p>{t.hist.behind}</p>{chain}</div>}{down && <div className="note"><p>{t.hist.down}</p><Btn quiet onClick={() => setAgain((n) => n + 1)}>{t.retry}</Btn></div>}
    {!list && !down && <p className="load" aria-busy="true">…</p>}{all && !all.length && safe.nonce === 0n && <div className="empty"><h3>{t.hist.empty}</h3></div>}{info.hidden > 0 && <p className="note">{t.rejected(info.hidden)}</p>}
    <ol className="hist">{(all || (down ? refused : [])).slice(0, show).map((i) => { const h = i.refused ? i : how[runId(i)], what = A.explain(safe, i.tx), to = what.actions.filter((a) => a.kind === 'send'), by = i.refused ? 'refused' : h && (h.by === 'owners' && i.v1 ? (i.v1 === 'on' ? 'v1on' : 'v1') : h.by);
      return <li key={runId(i)} className={i.refused ? 'no' : ''}><div className="h-main"><strong>{titleOf(t, what)}</strong>{to.length === 1 ? <code>{short(to[0].to)}</code> : to.length > 1 && <span>{t.rules.list(to.length)}</span>}</div>
        <div className="h-how"><b>{i.refused ? t.hist.refused : h ? (h.seals > 1 ? t.hist.byTwo : t.hist.by[by]) : h === null ? t.hist.unsure : '…'}</b><span>{i.refused ? t.hist.refusedD(i.signatures.length) : h && t.hist.byD[by]}</span></div>
        <div className="h-meta">{i.at > 0 && <time dateTime={new Date(i.at * 1000).toISOString()}>{when(i.at)}</time>}{h?.fee > 0n && <span>{t.hist.fee(feeIn(h.fee))}</span>}{!i.refused && h && <a href={`#/${safe.address}/tx/${i.hash}`}>{t.rec.open}</a>}<a href={`${EXPLORER}tx/${i.chain}`} target="_blank" rel="noreferrer">{t.tx.view}</a></div></li>; })}</ol>
    {all?.length > show && <Btn quiet onClick={() => setShow(show + PAGE)}>{t.hist.more}</Btn>}{all?.length > 0 && <p className="fine">{info.more && `${t.hist.latest} `}{t.hist.note}</p>}</section>;
}
/** One bad record must not blank the app. */
class Net extends Component {
  state = { broke: false };
  static getDerivedStateFromError() { return { broke: true }; }
  componentDidUpdate(was) { if (this.state.broke && was.at !== this.props.at) this.setState({ broke: false }); }
  render() { return this.state.broke ? <section className="page"><h1>{this.props.t.broke}</h1><div className="acts"><Btn onClick={() => location.reload()}>{this.props.t.retry}</Btn></div></section> : this.props.children; }
}

/** Each owner, and what OKX's post-quantum upgrade means for it. Read from X Layer; nothing here is needed to use Countersign. */
function OwnersPanel({ t, safe }) {
  const [sbt, setSbt] = useState(null), all = safe.owners.join();
  useEffect(() => { let on = true; sbtHolders(safe.owners).then((l) => on && setSbt(l), () => {}); return () => { on = false; }; }, [all]);
  return <article><h2>{t.up.h}</h2><p>{t.up.about}</p><ul className="people">{safe.owners.map((o) => { const k = safe.kinds[o]; return <li key={o}><code>{o}</code><span className={k && k !== 'contract' ? 'yes' : ''}>{t.up[k || 'on']}</span>{sbt && <span className={sbt.includes(o) ? 'yes' : ''}>{sbt.includes(o) ? t.up.sbt : t.up.noSbt}</span>}</li>; })}</ul>{Object.keys(safe.kinds).length > 0 && <p>{safe.version === '1.5.0' ? t.up.d15 : t.up.d}</p>}</article>;
}

function Safety({ t, safe, wallet, onWallet, sigs, host, refresh, look }) {
  const task = useTask(t), [ask, setAsk] = useState(null), [open, setOpen] = useState(!!sigs), key = keyFor(safe.address, safe.policy) || A.okxKeyFor(safe.policy, wallet), x = safe.exit;
  // All owners sign the same deadline. The first one sets it; when it has passed, they start again.
  // A link proves nothing: a deadline the contract would not take today is dropped, and only real owner signatures count.
  const { list, deadline } = useMemo(() => { try { const o = sigs && b64u.from(sigs); if (o && Array.isArray(o.list) && Number.isInteger(o.deadline) && String(o.since) === String(x.since) && o.deadline > safe.now && o.deadline <= safe.now + 7 * 86400) return o; } catch { /* a damaged link starts afresh */ } return { list: null, deadline: safe.now + 6 * 86400 }; }, [sigs, x.since]);
  const [real, setReal] = useState({}), signed = !list ? [] : real.list === list ? real.ok : null, everyone = safe.owners.join();
  useEffect(() => { let on = true; if (list) A.checkExit(safe, zeroAddress, deadline, list).then((ok) => on && setReal({ list, ok })); return () => { on = false; }; }, [list, deadline, everyone]);
  const object = (signer) => task.run((st) => A.veto(safe, signer, wallet, st)).then((r) => { if (r) { setAsk(null); refresh(); } });
  const mine = wallet && signed?.some((s) => s.owner === wallet.address);
  const leave = async (chain) => { const s = await task.run((st) => A.signExit(safe, zeroAddress, deadline, wallet, st, chain), 'owner'); if (s) { go(safe.address, 'safety', b64u.to({ since: String(s.since), deadline, list: s.since === x.since ? [...signed, s.signed] : [s.signed] })); refresh(); } };
  return <section className="safety">
    {(x.live || x.contested) && <div className="alarm"><h2>{x.live ? (x.newPolicy === zeroAddress ? t.safety.alarm : t.safety.alarmKeys) : t.safety.veto + ' ' + when(x.vetoEndsAt)}</h2><p>{x.live ? (x.usable ? t.safety.alarmNow(when(x.endsAt)) : t.safety.alarmD(when(x.readyAt))) : ''}</p>{x.contested && <p>{t.safety.vetoD(when(x.vetoEndsAt))}</p>}
      {!look && x.live && x.canVeto && (ask ? <Unlock t={t} kind={ask} busy={task.busy} onCancel={() => setAsk(null)} onOk={(v) => object(ask === 'paper' ? { by: 'paper', words: v } : { by: 'phone', key, phrase: v })} /> : <div className="acts">{key && <Btn busy={task.busy} onClick={() => (key.kind !== 'phrase' ? object({ by: 'phone', key }) : setAsk('phrase'))}>{t.safety.object}</Btn>}<Btn quiet busy={task.busy} onClick={() => setAsk('paper')}>{t.tx.paper}</Btn></div>)}
      {!look && x.usable && <Propose {...{ t, safe, wallet, onWallet, host }} nonce={safe.nonce} calls={x.newPolicy === zeroAddress ? [A.removeCalls(safe).at(-1)] : A.changeKeysCall(x.newPolicy)} label={t.safety.finish} />}</div>}
    {net.bot && <article><h2>{t.safety.alerts}</h2><p>{t.safety.alertsD}</p><div className="acts"><a className="go" href={`https://t.me/${net.bot}?start=${safe.address}`} target="_blank" rel="noreferrer">{t.safety.alertsGo}</a></div></article>}
    <article><h2>{t.safety.keys}</h2>{safe.policy && <><Approvers {...{ t, safe, look }} own={key} /><h3>{t.safety.words}</h3><CheckWords policy={safe.policy.address} /></>}{!look && <div className="acts"><Btn second onClick={() => go(safe.address, 'setup')}>{t.safety.change}</Btn></div>}</article>
    {safe.on && <p className="fine"><a href={`/safe/${safe.address}${location.search}`}>{t.safety.page}</a></p>}
    {safe.level === 1 && <article className="mind"><h2>{t.state.older(safe.version)}</h2><p>{t.state.partial}</p></article>}
    <OwnersPanel {...{ t, safe }} />
    {!look && <article><h2>{t.fees.h}</h2><Fees t={t} pair={A.isPair(safe.policy)} /></article>}
    {!look && <article><h2>{t.safety.off}</h2><p>{t.safety.offD}</p><Propose quiet {...{ t, safe, wallet, onWallet, host }} calls={A.removeCalls(safe)} label={t.safety.off} /></article>}
    {!x.live && !look && <article><h2>{t.safety.lost}</h2><p>{t.safety.lostD(when(x.earliest))}</p>{!open ? <div className="acts"><Btn quiet onClick={() => setOpen(true)}>{t.safety.exit}</Btn></div> : signed && <>{sigs && !list && <p className="note">{t.safety.exitOld}</p>}<p>{t.safety.exitSig(Math.min(signed.length, safe.threshold), safe.threshold)}</p><div className="acts">
      {signed.length >= safe.threshold ? <Btn busy={task.busy} onClick={async () => { if (await task.run((st) => A.queueExit(safe, zeroAddress, deadline, signed, wallet, st), 'checking')) { go(safe.address, 'safety'); refresh(); } }}>{t.safety.exitGo}</Btn> : !mine && <><Btn busy={task.busy} onClick={wallet ? () => leave() : onWallet}>{wallet ? t.tx.sign : t.wallet}</Btn>{wallet && safe.owners.includes(wallet.address) && (A.wayOf(safe, wallet.address) === 'account' || task.error === t.err['use chain']) && <Btn quiet busy={task.busy} onClick={() => leave(true)}>{t.up.sign}</Btn>}</>}</div>
      {signed.length > 0 && signed.length < safe.threshold && <Hand t={t} url={link(safe.address, 'safety', sigs)} note={t.safety.exitNext} />}</>}</article>}
    <Status t={t} task={task} /></section>;
}

// ------------------------------------------------------------------------------------------------------------------ frame
function SafePage({ t, path, wallet, onWallet, host }) {
  const [addr, tab = '', a1, a2] = path, [safe, setSafe] = useState(undefined), [err, setErr] = useState(false), [pend, setPend] = useState(null), [svcDown, setSvc] = useState(false), asked = useRef(0), shown = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++asked.current, late = () => mine < shown.current; // an answer older than what is on screen is dropped
    try { const s = await loadSafe(addr); if (late()) return; shown.current = mine; setErr(false); setSafe(s); if (!s) return; seen.at = addr; seen.owners = s.owners; try { const r = JSON.parse(localStorage.getItem('countersign/recent') || '[]'); localStorage.setItem('countersign/recent', JSON.stringify([s.address, ...r.filter((x) => x !== s.address)].slice(0, 5))); } catch { /* private window */ }
      try { const l = await loadPending(s); if (late()) return; setPend(l); setSvc(l.down); } catch { if (!late()) setSvc(true); } } catch (e) { console.warn(e); if (!late()) setErr(true); }
  }, [addr]);
  // Polls gently, never while hidden or left alone for ten minutes, and not during setup, where new data could disturb what someone is copying.
  useEffect(() => { askAgain(4000); refresh(); }, [refresh, tab, a1]);
  useEffect(() => {
    let seen = Date.now(); const touch = () => { const away = Date.now() - seen > 600_000; seen = Date.now(); if (away && tab !== 'setup') refresh(); }, acts = ['pointerdown', 'pointermove', 'keydown', 'scroll'];
    acts.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const id = setInterval(() => !document.hidden && tab !== 'setup' && Date.now() - seen < 600_000 && refresh(), 15000);
    return () => { clearInterval(id); acts.forEach((e) => window.removeEventListener(e, touch)); };
  }, [refresh, tab]);
  const key = safe && (keyFor(safe.address, safe.policy) || A.okxKeyFor(safe.policy, wallet)), [forMe, setForMe] = useState(null), list = tab === '' && !!key;
  useEffect(() => { let on = true; if (!list || !pend) return setForMe(null); A.forMe(safe, pend.items, key).then((l) => on && setForMe((o) => (o && o.join() === l.join() ? o : l)), () => {}); return () => { on = false; }; }, [safe, pend, list]);
  // Whoever approves sees a new payment within seconds: their open list is asked for more often than anybody else's.
  useBeat(async () => { const at = asked.current, l = await loadPending(safe, 'once'), id = (x) => JSON.stringify(x?.items.map((i) => [i.hash, i.signatures.length, !!i.local])); if (!l.down && at === asked.current) setPend((o) => (id(o) === id(l) ? o : l)); }, (idle, age) => listPace(idle, age, isBusy()), list, true);
  const n = tab !== '' ? 0 : (key && safe.exit.live ? 1 : 0) + (!pend ? 0 : key ? forMe?.length || 0 : wallet && safe.owners.includes(wallet.address) ? pend.items.filter((i) => i.signatures.length < safe.threshold && !i.signatures.some((s) => s.owner === wallet.address)).length : 0);
  useEffect(() => { countWaiting(n); return () => countWaiting(0); }, [n]);
  if (tab === 'ready' && !safe?.on && !(err && safe === undefined)) return <Waiting {...{ t, safe, refresh }} address={addr} />;
  if (safe === null) return <section className="page"><h1>{t.start.not}</h1><div className="acts"><Btn onClick={() => go()}>{t.back}</Btn></div></section>;
  if (!safe) return err ? <section className="page"><h1>{t.net}</h1><div className="acts"><Btn onClick={refresh}>{t.retry}</Btn></div></section> : <p className="load" aria-busy="true">…</p>;
  const own = linesOf(safe), look = safe.address === SAMPLE && !(wallet && safe.owners.includes(wallet.address)) && !key, held = Object.entries(safe.holds).filter(([a, n]) => a !== USDT0 && TOKENS[a] && n > 0n).map(([a, n]) => about(n, tokenOf(a))); // only names this project vouches for
  const p = { t, safe, wallet, onWallet, host, pend, refresh, look, mine: list ? forMe : null }, main = ['', 'rules', 'history', 'safety'].includes(tab);
  if (tab === 'ready') return <Ready {...p} propose={Propose} />;
  return <>
    {safe.address === SAMPLE && <p className="ours">{t.sample.ours}</p>}
    <div className={`head ${safe.on ? 'on' : 'off'} ${main ? '' : 'slim'}`}><Field n={own} /><div data-clear><h1>{safe.on ? t.state.on : t.state.off}</h1><p>{safe.on ? (A.isPair(safe.policy) ? t.pair.onD : safe.policy.phones.length > 1 ? t.second.onD : t.state.onD) : t.state.offD(safe.threshold)}</p>{safe.on && safe.level === 1 && main && <p className="mind"><a href={`#/${safe.address}/safety`}>{t.state.older(safe.version)}</a></p>}</div>
      <dl data-clear><dt><a href={`${EXPLORER}address/${safe.address}`} target="_blank" rel="noreferrer">{short(safe.address)}</a></dt><dd>{about(safe.usdt ?? 0n, tokenOf(USDT0))}</dd><dd>{about(safe.okb ?? 0n, OKB)}</dd>{held.slice(0, 4).map((x) => <dd key={x}>{x}</dd>)}</dl>{!safe.on && tab !== 'setup' && tab !== 'on' && tab !== 'tx' && <Btn onClick={() => go(safe.address, 'setup')}>{t.state.turnOn}</Btn>}</div>
    {err && <p className="note">{t.net}</p>}
    {safe.exit.live && tab !== 'safety' && <button type="button" className="alarm slim" onClick={() => go(safe.address, 'safety')}>{safe.exit.newPolicy === zeroAddress ? t.safety.alarm : t.safety.alarmKeys}</button>}
    {main ? <nav className="tabs" aria-label={t.tabs.all}>{[['', 'pay'], ['rules', 'rules'], ['history', 'history'], ['safety', 'safety']].filter(([h]) => safe.on || h === '' || h === 'history').map(([h, k]) => <a key={k} href={`#/${safe.address}${h && `/${h}`}`} aria-current={tab === h ? 'page' : undefined}>{t.tabs[k]}</a>)}</nav> : <a className="quiet backlink" href={`#/${safe.address}`}>{t.back}</a>}
    {tab === '' && <Payments {...p} svcDown={svcDown} />}{tab === 'new' && <New {...p} />}{tab === 'tx' && <Tx key={a1} {...p} hash={a1} packed={a2} />}{tab === 'rules' && safe.on && <Rules {...p} />}{tab === 'history' && <History key={safe.address} {...p} />}{tab === 'safety' && safe.on && <Safety {...p} sigs={a1} />}{tab === 'setup' && <Setup {...p} />}{tab === 'second' && safe.on && <Second {...p} />}{tab === 'only' && safe.on && <Only {...p} />}{tab === 'on' && isAddress(a1 || '') && <TurnOn {...p} propose={Propose} policy={a1} />}
  </>;
}

/** The owners of the Safe on screen, for a wallet with several accounts. */
const seen = { at: '', owners: [] };
export default function App() {
  const t = text;
  const [path, setPath] = useState(() => location.hash.slice(2).split('/').filter(Boolean)), [wallet, setWallet] = useState(null), [pick, setPick] = useState(null), [werr, setWerr] = useState(''), [trying, setTrying] = useState(''), turn = useRef(0), [host, setHost] = useState(null), [framed, setFramed] = useState(window.parent !== window ? 'asking' : ''), box = useRef(null), next = useRef(null), [leave, setLeave] = useState(''), ask = useRef(null), here = useRef(location.hash);
  useEffect(() => { const f = () => {
    if (hold.why && location.hash !== here.current) { const to = location.hash; window.history.replaceState(null, '', location.pathname + location.search + here.current); return setLeave(to || '#/'); }
    setLeave(''); here.current = location.hash; setPath(location.hash.slice(2).split('/').filter(Boolean)); window.scrollTo(0, 0); }; window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  useEffect(() => { insideSafe().then((h) => { if (!h) return setFramed((f) => f && 'strange'); setHost(h); setFramed(''); if (location.hash.length < 3) go(h.address); }); }, []);
  useEffect(() => { atTitle(); }, [path]);
  // The wallet of last time, without a window. One that was chosen by hand meanwhile stays.
  useEffect(() => (window.parent === window ? recall((got) => setWallet((w) => w || got)) : undefined), []);
  // The account chosen in the wallet is the one shown here.
  useEffect(() => wallet?.onAccount?.(setWallet), [wallet]);
  useEffect(() => { if (leave) ask.current?.showModal(); else ask.current?.close(); }, [leave]);
  useEffect(() => { if (pick) box.current?.showModal(); else box.current?.close(); }, [pick]);
  // Only the wallet pressed last counts: a wallet whose window was closed may answer late or never.
  const choose = async (w) => { if (trying === w.name) return; const n = ++turn.current, last = () => n === turn.current; setWerr(''); setTrying(w.name); try { const got = await connect(w, want(), wallet?.name === w.name ? wallet.address : null); if (last()) { const then = next.current; next.current = null; setWallet(got); setPick(null); then?.(got); } } catch (e) { if (last()) setWerr(say(t, e)); } finally { if (last()) setTrying(''); } }, onWallet = (then) => { next.current = typeof then === 'function' ? then : null; setWerr(''); setPick(wallets()); }; // `then` is what the person was about to do
  const want = () => (path[0] === 'new' ? draftOf(path[1])?.owners.slice(0, 1) : seen.at === path[0] && seen.owners) || [];
  const valid = path[0] && isAddress(path[0], { strict: false });
  return <MotionConfig reducedMotion="user"><div className="app">
    <header><a className="logo" href="#/"><svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /></svg>Countersign</a><div className="right">{!host && <button type="button" className="who" onClick={onWallet}>{wallet ? short(wallet.address) : t.wallet}</button>}</div></header>
    <main>{framed === 'asking' ? <p className="load" aria-busy="true">…</p> : framed ? <section className="page"><h1>{t.framed}</h1><div className="acts"><a className="go" href={location.href} target="_blank" rel="noreferrer">{t.framedGo}</a></div></section> : !net.core ? <section className="page"><h1>{t.closed}</h1></section> : valid ? <Net at={path.join('/')} t={t}><SafePage key={path[0]} {...{ t, wallet, onWallet, host }} path={path} /></Net> : path[0] === 'new' ? <Create key={`${path[1] || ''}/${path[2] || ''}`} at={path[1]} found={path[2]} {...{ t, wallet, onWallet }} /> : path[0] === 'phone' && isAddress(path[1] || '', { strict: false }) ? <PhoneKey key={path[1]} {...{ t, wallet }} safe={getAddress(path[1])} a1={path[2]} /> : path[0] === 'join' && isAddress(path[1] || '', { strict: false }) ? <Join key={`${path[1]}/${path[2] || ''}`} {...{ t, wallet }} address={getAddress(path[1])} code={path[2]} pair={path[3] === '2'} /> : path[0] !== 'start' && safesHere().length ? <Desk {...{ t, host }} none={<Start {...{ t, wallet, onWallet }} />} /> : <Start {...{ t, wallet, onWallet }} />}</main>
    <footer><p>{t.footer}</p><nav aria-label={t.about}><a href="/" target={host || path[0] === 'new' || path[0] === 'phone' || path[1] === 'setup' ? '_blank' : undefined} rel="noreferrer">{t.site}</a><a href={MODEL} target="_blank" rel="noreferrer">{t.model}</a><Icons /></nav></footer>
    <Wallets {...{ t, list: pick, wallet, trying, error: werr }} at={box} onPick={choose} onClose={() => { next.current = null; turn.current++; setPick(null); setTrying(''); }} />
    <dialog ref={ask} onClose={() => setLeave('')}><h2>{t.setup.leave.h}</h2><p>{t.setup.leave.d}</p><div className="acts"><Btn onClick={() => setLeave('')}>{t.setup.leave.stay}</Btn><Btn quiet onClick={() => { const to = leave; hold.why = ''; setLeave(''); location.hash = to.slice(1); }}>{t.setup.leave.go}</Btn></div></dialog>
  </div></MotionConfig>;
}
