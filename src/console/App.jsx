import { Icons } from '../frame.jsx';
import { MODEL } from '../links.js';
import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { formatUnits, getAddress, isAddress, zeroAddress } from 'viem';
import { isControl, isStop } from '../../core/decode.js';
import * as C from '../../core/countersign.js';
import { TOKENS } from '../../core/tokens.js';
import { checkRecord } from '../../core/safe-service.js';
import { readContract } from '../../core/safe-tx.js';
import { short } from '../chain.js';
import { Field } from '../guard.jsx';
import { SIGNS, Slide } from '../parts.jsx';
import * as A from './actions.js';
import { Create, First, PhoneKey, Ready, Setup, TurnOn, Unfinished, Waiting } from './Create.jsx';
import { drafts } from './drafts.js';
import { EXPLORER, USDT0, executed, howAllowed, learn, learnFrom, loadOne, loadPending, loadSafe, net, ownOne, readMany, readRefused, ruleHistory, safesOf, sbtHolders, settleAll, tokenAt } from './net.js';
import { Fund } from './Fund.jsx';
import { Wallets } from './Wallets.jsx';
import { CheckWords, Order, Slip, usable } from './Order.jsx';
import { REFUSED, SAMPLE } from './sample.js';
import { askAgain } from './service.js';
import { text } from './text.js';
import { Btn, Fees, Hand, NoWallet, OKB, Status, Unlock, about, atTitle, b64u, dayName, go, hold, link, linesOf, money, nameOf, say, tokenOf, totals, txLink, useTask, when } from './ui.jsx';
import { keyFor } from './vault.js';
import { connect, insideSafe, wallets } from './wallet.js';

// ------------------------------------------------------------------------------------------------------------------ pages
function Start({ t, wallet, onWallet }) {
  const [v, setV] = useState(''), [err, setErr] = useState(''), [mine, setMine] = useState(null), recent = useMemo(() => { try { return JSON.parse(localStorage.getItem('countersign/recent')) || []; } catch { return []; } }, []), waiting = useMemo(drafts, []);
  useEffect(() => { let on = true; setMine(null); if (wallet) safesOf(wallet.address).then((s) => on && setMine(s), () => on && setMine(undefined)); return () => { on = false; }; }, [wallet]);
  const List = ({ h, items }) => <div className="safes"><h2>{h}</h2>{items.map((a) => <button type="button" key={a} onClick={() => go(a)}><code>{a}</code></button>)}</div>;
  return <section className="page start"><h1>{t.start.h}</h1>
    <div className="ways">
      <article><h2>{t.start.make}</h2><p>{t.start.makeD}</p><div className="acts"><Btn onClick={() => go('new')}>{t.start.makeGo}</Btn></div></article>
      <article><h2>{t.start.have}</h2><p>{t.start.d}</p><form onSubmit={(e) => { e.preventDefault(); const a = v.trim(), [site, rest] = a.split('/app#/'); if (rest && site === location.origin) { location.hash = `/${rest}`; return; } isAddress(a, { strict: false }) ? go(getAddress(a.toLowerCase())) : setErr(t.start.bad); }}><label htmlFor="a">{t.start.label}</label><div className="field"><input id="a" value={v} onChange={(e) => { setV(e.target.value); setErr(''); }} placeholder="0x…" autoComplete="off" autoCapitalize="none" spellCheck="false" aria-invalid={!!err} /><button>{t.start.open}</button></div>{err && <p className="oops" role="alert">{err}</p>}</form>
        {!wallet && <div><Btn quiet onClick={onWallet}>{t.start.find}</Btn></div>}{mine?.length === 0 && <p className="fine">{t.start.none}</p>}{mine === undefined && <p className="fine">{t.err.service}</p>}</article>
    </div>
    <Unfinished t={t} list={waiting} />{mine?.length > 0 && <List h={t.start.yours} items={mine} />}{recent.length > 0 && <List h={t.start.recent} items={recent} />}
    {!net.dev && <button type="button" className="sample" onClick={() => go(SAMPLE, 'history')}><b>{t.sample.h}</b><span>{t.sample.d}</span></button>}
  </section>;
}

function useDecision(safe, item) {
  const [d, set] = useState(null);
  useEffect(() => { let on = true; if (safe?.policy && item) readMany([[C.abi, net.core, 'decision', [safe.address, item.hash]]]).then(([w]) => on && set(C.readDecision(w ?? 0n, safe.now)), () => {}); return () => { on = false; }; }, [safe, item?.hash]);
  return d;
}
const stampOf = (d) => (!d ? '' : d.approved ? 'approved' : d.refusedByPhone || d.refusedByPaper ? 'refused' : '');
function Row({ t, safe, item }) {
  const d = useDecision(safe, item), what = useMemo(() => A.explain(safe, item.tx), [safe, item]);
  return <button type="button" className="row" onClick={() => go(safe.address, 'tx', item.hash)}><Slip {...{ t, safe, item, what }} stamp={stampOf(d)} /></button>;
}
function Payments({ t, safe, pend, svcDown, look, refresh, ...p }) {
  const fresh = safe.on && safe.nonce <= 1n, none = pend && !pend.items.length;
  return <section><div className="bar"><h2>{t.pay.h}</h2>{!look && <Btn onClick={() => go(safe.address, 'new')}>{t.pay.new}</Btn>}</div>
    {svcDown && <div className="note"><p>{t.svc}</p><Btn quiet onClick={() => { askAgain(); refresh(); }}>{t.retry}</Btn></div>}{pend?.rejected > 0 && <p className="note">{t.rejected(pend.rejected)}</p>}
    {!pend && !svcDown ? <p className="load" aria-busy="true">…</p> : none && fresh && !look ? <><First {...{ t, safe }} /><Fund {...{ t, safe, refresh, ...p }} /></> : none && !svcDown ? <div className="empty"><h3>{t.pay.empty}</h3><p>{look ? t.pay.emptyLook : t.pay.emptyD}</p>{look && <Btn second onClick={() => go(safe.address, 'history')}>{t.pay.seeHistory}</Btn>}</div> : <div className="rows">{pend?.items.map((i) => <Row key={i.hash} {...{ t, safe }} item={i} />)}</div>}</section>;
}

/** The link for the others carries the whole payment, so it opens even when Safe's service is down. Only a very long list goes by its number. */
const linksOf = (safe, item) => { const full = txLink(safe, item), brief = item.listed && !item.local ? link(safe.address, 'tx', item.hash) : full; return { url: full.length < 3500 ? full : brief, qr: full.length < 900 ? full : brief }; };

function Tx({ t, safe, hash, packed, wallet, onWallet, refresh, pend, host, look }) {
  const [item, setItem] = useState(undefined), [done, setDone] = useState(null), [ask, setAsk] = useState(null), [ran, setRan] = useState({}), task = useTask(t), key = keyFor(safe.address, safe.policy) || A.okxKeyFor(safe.policy, wallet);
  const asked = useRef(0), shown = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current; // answers can arrive out of order; an older one must not put back fewer signatures
    let r = null, failed = false, raw = null;
    try { raw = packed && b64u.from(packed); } catch { /* a damaged link is the same as no link */ }
    const own = await ownOne(safe, hash, raw);
    // What the link or this device already knows is shown at once. Safe's service can take many seconds, or never answer.
    if (own && !shown.current) settleAll(safe, [own]).then(([x]) => !shown.current && setItem((i) => i || { ...x, asking: true }), () => {});
    try { r = await loadOne(safe, hash, own); } catch { failed = true; if (own) r = (await settleAll(safe, [own]).catch(() => [own]))[0]; }
    if (mine > shown.current) { shown.current = mine; setItem((i) => r || (failed ? (i?.hash ? i : 'down') : null)); } // a payment already on the screen stays there when one later question fails
  }, [safe, hash, packed]);
  useEffect(() => { load(); }, [load]);
  const real = item && item.hash ? item : null, d = useDecision(safe, real), what = useMemo(() => real && A.explain(safe, real.tx), [safe, real]);
  // An answer counts only for the approval state it was asked in, so nothing old is shown after a change.
  useEffect(() => { let on = true; if (real) A.canRunNow(safe, real).then((v) => on && setRan({ v, d: d?.approved })); return () => { on = false; }; }, [safe, real, d]);
  const runs = ran.d === d?.approved ? ran.v ?? null : null, cancels = !what?.blocked && what?.actions.length === 1 && what.actions[0].kind === 'cancel', pays = !what || what.blocked || what.actions.some((x) => x.kind === 'send');
  if (item === undefined) return <p className="load" aria-busy="true">…</p>;
  const past = real && real.tx.nonce < safe.nonce;
  // The end of an action keeps the order it was about on the screen, with its stamp, so nobody has to wonder which one it was.
  if (done) { const empty = !done.what.blocked && done.what.actions.every((a) => a.kind === 'cancel'), pays = done.what.actions.some((a) => a.kind === 'send'), end = done.no ? 'refused' : !done.ran ? '' : empty ? 'cancelled' : pays ? 'paid' : 'accepted', mayStill = !done.ran && !done.no && wallet && safe.owners.includes(wallet.address) && done.item.signatures.length < safe.threshold && !done.item.signatures.some((s) => s.owner === wallet.address);
    return <section className="page done"><h1>{done.ran ? (empty ? t.tx.cancelled : pays ? t.tx.done : t.tx.changed) : done.no ? t.pay.refused : t.tx.recorded}</h1><p className="lead">{done.ran ? (empty ? t.tx.cancelledD : pays ? t.tx.doneD : done.what.actions.some((a) => a.kind === 'admin') ? t.tx.askedD : t.tx.changedD) : done.no ? !empty && t.tx.refusedD : t.tx.recordedD}</p>
      <Order {...{ t, safe: done.safe, item: done.item, what: done.what, end }} rule={done.rule} stamp={done.no ? 'refused' : done.rule ? '' : 'approved'} />
      <div className="acts">{mayStill && <Btn onClick={() => setDone(null)}>{t.tx.signToo}</Btn>}<Btn second={mayStill} onClick={() => go(safe.address)}>{t.tx.back}</Btn>{done.no && !empty && <Btn second onClick={() => setDone(null)}>{t.tx.cancel}</Btn>}<a className="quiet" href={`${EXPLORER}tx/${done.hash}`} target="_blank" rel="noreferrer">{t.tx.view}</a></div></section>; }
  if (!real || past) return <section className="page"><h1>{item === 'down' ? t.tx.down : t.tx.gone}</h1>{item === 'down' && <p className="lead">{t.tx.downD}</p>}<div className="acts">{item === 'down' && <Btn onClick={() => { askAgain(); setItem(undefined); load(); }}>{t.retry}</Btn>}<Btn second={item === 'down'} onClick={() => go(safe.address)}>{t.tabs.pay}</Btn></div></section>;
  const ok = usable(what), stamp = stampOf(d), missing = safe.threshold - real.signatures.length, next = A.isNext(safe, real), mine = wallet && real.signatures.some((s) => s.owner === wallet.address), owner = wallet && safe.owners.includes(wallet.address);
  const way = wallet && A.wayOf(safe, wallet.address), sign = async (chain) => { if (await task.run((st) => A.ownerSign(safe, real.tx, wallet, !real.listed, st, real.local ? real.signatures : [], chain), 'owner')) load(); };
  // Owners without an ordinary key that counts, who have not agreed yet.
  const keyless = Object.keys(safe.kinds).filter((o) => !real.signatures.some((s) => s.owner === o)).length, long = owner && real.local && real.signatures.some((s) => s.owner === wallet.address && readContract(s.signature));
  const finish = async (fn) => { const r = await task.run(fn); if (r) { setAsk(null); if (r.ran && what.actions.some((a) => a.kind === 'install')) go(safe.address, 'ready'); else setDone({ item: real, ...r, safe, what, rule: r.ran && !!runs && stamp !== 'approved' }); setTimeout(refresh, 4000); } refresh(); }; // asked twice: another X Layer server may be a few blocks behind
  const approve = (signer) => finish((st) => A.approve(safe, real, signer, wallet, st));
  const useKey = (then) => (key.kind !== 'phrase' ? then({ by: 'phone', key }) : setAsk({ kind: 'phrase', then: (phrase) => then({ by: 'phone', key, phrase }) }));
  const needs = safe.on && stamp !== 'approved' && !runs, rule = (a) => a.kind === 'budget' || a.kind === 'order', warn = what.actions.some((a) => isControl(a) && a.kind !== 'install' && a.kind !== 'admin' && !rule(a)), asks = what.actions.some((a) => a.kind === 'admin'), standing = what.actions.some((a) => rule(a) && !isStop(a));
  // Refusing is for good, so a cancellation has no such button: refusing it by mistake would lock its number.
  const canRefuse = needs && key && stamp !== 'refused' && !cancels;
  const later = !next && t.pay.later(real.tx.nonce - 1n), poor = ok && next && runs !== true && A.poor(safe, what), other = pend?.items.find((i) => i.hash === A.cancelHash(safe, real.tx.nonce));
  return <section className="page tx"><Order {...{ t, safe, item: real, what, stamp }} rule={safe.on && !!runs && stamp !== 'approved'} />
    {look && <p className="note">{t.sample.look}</p>}
    {warn && ok && <p className="note strong">{t.warn}</p>}{asks && ok && <p className="note strong">{t.warnAdmin}</p>}{standing && ok && !warn && <p className="note">{t.warnRule}</p>}
    {look ? null : ask ? <Unlock t={t} kind={ask.kind} busy={task.busy} onOk={ask.then} onCancel={() => setAsk(null)} /> : <>
      {ok && needs && <p>{stamp === 'refused' ? t.tx.refusedNow : missing > 0 ? t.tx.needOwners(missing) : later || t.tx.thenRuns}</p>}
      {ok && !needs && missing <= 0 && later && <p>{later}</p>}{poor ? <p className="note">{t.tx.poor}</p> : ok && !needs && missing <= 0 && next && runs === false && <p className="note">{t.tx.cannot}</p>}
      {ok && !needs && safe.on && runs && stamp !== 'approved' && <p>{t.tx.noPhone}</p>}
      {ok && missing > 0 && owner && !mine && <div className="acts"><Btn busy={task.busy} onClick={() => sign()}>{way === 'chain' ? t.up.sign : t.tx.sign}</Btn>{(way === 'account' || task.error === t.err['use chain']) && <Btn quiet busy={task.busy} onClick={() => sign(true)}>{t.up.sign}</Btn>}</div>}
      {ok && needs && key && stamp !== 'refused' && <div className="slider"><Slide label={task.busy ? t.stage[task.stage] : t.tx.slide} tapLabel={t.tx.tap} disabled={task.busy} onDone={() => useKey(approve)} /></div>}
      {ok && needs && !key && <p className="note">{t.tx.noKey}</p>}
      {ok && missing > 0 && keyless > 0 && <p className="note">{owner && !mine && way !== 'sign' ? t.up.you[way] : t.up.some(keyless, safe.version === '1.5.0')}</p>}
      {ok && long && (missing > 0 || needs) && <div className="note"><p>{t.up.long}</p><div className="acts"><Btn quiet busy={task.busy} onClick={() => sign(true)}>{t.up.sign}</Btn></div></div>}
      <div className="acts">
        {ok && runs && <Btn busy={task.busy} onClick={() => finish(async (st) => ({ ...(await A.run(safe, real, wallet, st)), ran: true }))}>{t.tx.send}</Btn>}
        {ok && missing > 0 && !wallet && <Btn quiet={needs && !!key} onClick={onWallet}>{t.tx.sign}</Btn>}
        {ok && needs && <Btn quiet busy={task.busy} onClick={() => setAsk({ kind: 'paper', then: (words) => approve({ by: 'paper', words }) })}>{t.tx.paper}</Btn>}
        {canRefuse && <Btn quiet busy={task.busy} onClick={() => useKey((signer) => finish(async (st) => ({ ...(await A.refuse(safe, real.hash, signer, wallet, st)), no: true })))}>{t.tx.refuse}</Btn>}
      </div>{canRefuse && <p className="fine">{t.tx.refuseD}</p>}</>}
    <Status t={t} task={task} />
    {!look && (needs && !key || missing > 0 || long) && ok && <Hand t={t} {...linksOf(safe, real)} note={((real.listed && !real.local) || real.asking ? '' : `${t.tx.unlisted} `) + (needs && !key ? t.tx.askD : missing > 0 ? t.setup.sendOwner : '')} />}
    {!cancels && !ask && !look && <div className="aside"><h2>{pays ? t.tx.cancel : t.tx.cancelChange}</h2><p>{host ? t.tx.cancelHost : (pays ? t.tx.cancelD : t.tx.cancelChangeD)(real.tx.nonce, safe.on)}</p>{!host && (other ? <div className="acts"><Btn quiet onClick={() => go(safe.address, 'tx', other.hash)}>{t.tx.cancelSee}</Btn></div> : <Propose quiet {...{ t, safe, wallet, onWallet }} calls={A.cancelCalls(safe)} nonce={real.tx.nonce} label={pays ? t.tx.cancel : t.tx.cancelChange} busy={task.busy} />)}</div>}
  </section>;
}

/** Signs a new Safe transaction as an owner and opens it, or hands the calls to Safe{Wallet} when running inside it. Without `nonce` it takes the first free number. */
function Propose({ t, safe, calls, wallet, onWallet, host, nonce, label, busy, quiet, second }) {
  const task = useTask(t);
  // Safe{Wallet} would create it in the Safe that is open there, which is not the one on this screen.
  if (host && host.address !== safe.address) return <div className="note strong"><p>{t.setup.away}</p><div className="acts"><Btn quiet onClick={() => go(host.address)}>{t.setup.awayGo}</Btn></div></div>;
  const act = async (chain) => {
    const tx = host ? null : await task.run(async () => A.newTx(safe, calls, nonce ?? await A.freeNumber(safe)), 'owner');
    if (!host && !tx) return;
    const r = await task.run(async (st) => (host ? { hash: await host.propose(calls), listed: true } : A.ownerSign(safe, tx, wallet, true, st, [], chain)), 'owner');
    if (r) go(safe.address, 'tx', r.hash, ...(r.listed ? [] : [b64u.to({ ...tx, safe: safe.address, safeTxHash: r.hash, confirmations: r.signature ? [{ signature: r.signature }] : [] })]));
  };
  return <><div className="acts"><Btn quiet={quiet} second={second} busy={busy || task.busy} onClick={wallet || host ? () => act() : onWallet}>{label}</Btn>{!host && task.error && (task.error === t.err['use chain'] || (wallet && A.wayOf(safe, wallet.address) === 'account')) && <Btn quiet busy={busy || task.busy} onClick={() => act(true)}>{t.up.sign}</Btn>}</div><Status t={t} task={task} /></>;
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
      {rep && <div className="two"><div><label htmlFor="until">{t.make.until}</label><input id="until" type="date" min={isoIn(0)} value={until} onChange={(e) => setUntil(e.target.value)} /></div><label className="tick-row"><input type="checkbox" checked={now} onChange={(e) => setNow(e.target.checked)} />{t.make.now}</label><p className="fine">{rows.length > 1 ? t.make.repeatMany : t.make.repeatOne}{now && ` ${t.make.extra}`}</p></div>}</>}
    <Propose {...{ t, safe, ...p }} calls={calls} label={t.make.sign} busy={!calls} /></section>;
}

function Rules({ t, safe, look, ...p }) {
  const [list, setList] = useState(null), [down, setDown] = useState(false), [again, setAgain] = useState(0);
  useEffect(() => { let on = true; (async () => {
    const found = new Map();
    for (const raw of await ruleHistory(safe)) { let r;  try { r = await checkRecord(safe.address, raw, []); } catch { continue; }
      for (const a of A.explain(safe, r.tx).actions) if (a.kind === 'budget' || a.kind === 'order') { const id = a.kind === 'budget' ? C.ruleId.payee(safe.address, safe.generation, a.token, a.to) : a.call && C.ruleId.order(safe.address, safe.generation, a.call); if (id && !found.has(id)) found.set(id, a); } }
    const ids = [...found.keys()], out = ids.length ? await readMany(ids.flatMap((id) => [[C.abi, net.core, 'rules', [id]], [C.abi, net.core, 'remaining', [id]]])) : [];
    if (on) setDown(false); if (on) setList(ids.map((id, i) => ({ id, a: found.get(id), rule: out[2 * i], left: out[2 * i + 1] })).filter((x) => x.rule && x.rule[0] > 0n));
  })().catch(() => on && setDown(true)); return () => { on = false; }; }, [safe, again]);
  const today = safe.now / 86400;
  return <section><div className="bar"><h2>{t.rules.h}</h2></div>{safe.exit.rulesFrozen && <p className="note strong">{t.rules.frozen}</p>}{down && <div className="note"><p>{t.rules.down}</p><Btn quiet onClick={() => setAgain((x) => x + 1)}>{t.rules.retry}</Btn></div>}
    {list && !list.length && <div className="empty"><h3>{t.rules.empty}</h3><p>{t.rules.emptyD}</p>{!look && <Btn onClick={() => go(safe.address, 'new')}>{t.pay.new}</Btn>}</div>}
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
  useEffect(() => { let on = true; (async () => { for (const i of (all || []).slice(0, show)) { if (!on) return; if (i.refused || asked.current.has(i.chain)) continue; asked.current.add(i.chain); const h = await howAllowed(safe, i.hash, i.chain).catch(() => undefined); if (!h) asked.current.delete(i.chain); if (h !== undefined) setHow((m) => ({ ...m, [i.chain]: h })); } })(); return () => { on = false; }; }, [all, show, tick]);
  // The page reads the Safe again every few seconds; whatever is still missing is then tried again too.
  useEffect(() => { if (down) setAgain((n) => n + 1); if ((all || []).slice(0, show).some((i) => !i.refused && !how[i.chain]) || refused.length < (REFUSED[safe.address] || []).length) setTick((n) => n + 1); }, [safe]);
  // Safe's service lists a payment some seconds after X Layer ran it.
  useEffect(() => { if (!info.behind || late.current > 7) return; const i = setTimeout(() => { late.current++; setAgain((n) => n + 1); }, 12_000); return () => clearTimeout(i); }, [info]);
  const chain = <a className="quiet" href={`${EXPLORER}address/${safe.address}`} target="_blank" rel="noreferrer">{t.hist.onExplorer}</a>;
  return <section><div className="bar"><h2>{t.hist.h}</h2></div>{info.behind && !down && <div className="note"><p>{t.hist.behind}</p>{chain}</div>}{down && <div className="note"><p>{t.hist.down}</p><Btn quiet onClick={() => setAgain((n) => n + 1)}>{t.retry}</Btn></div>}
    {!list && !down && <p className="load" aria-busy="true">…</p>}{all && !all.length && safe.nonce === 0n && <div className="empty"><h3>{t.hist.empty}</h3></div>}{info.hidden > 0 && <p className="note">{t.rejected(info.hidden)}</p>}
    <ol className="hist">{(all || (down ? refused : [])).slice(0, show).map((i) => { const h = i.refused ? i : how[i.chain], what = A.explain(safe, i.tx), to = what.actions.filter((a) => a.kind === 'send'), by = i.refused ? 'refused' : h && (h.by === 'owners' && i.v1 ? (i.v1 === 'on' ? 'v1on' : 'v1') : h.by);
      return <li key={i.chain} className={i.refused ? 'no' : ''}><div className="h-main"><strong>{titleOf(t, what)}</strong>{to.length === 1 ? <code>{short(to[0].to)}</code> : to.length > 1 && <span>{t.rules.list(to.length)}</span>}</div>
        <div className="h-how"><b>{i.refused ? t.hist.refused : h ? t.hist.by[by] : h === null ? t.hist.unsure : '…'}</b><span>{i.refused ? t.hist.refusedD(i.signatures.length) : h && t.hist.byD[by]}</span></div>
        <div className="h-meta">{i.at > 0 && <time dateTime={new Date(i.at * 1000).toISOString()}>{when(i.at)}</time>}{h?.fee > 0n && <span>{t.hist.fee(Number(formatUnits(h.fee, 18)).toLocaleString('en-US', { maximumFractionDigits: 8 }))}</span>}<a href={`${EXPLORER}tx/${i.chain}`} target="_blank" rel="noreferrer">{t.tx.view}</a></div></li>; })}</ol>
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
    <article><h2>{t.safety.keys}</h2>{safe.policy && <><p>{t.safety.phones(safe.policy.phones.length)}. {key ? t.safety.here : t.safety.nothere}</p><h3>{t.safety.words}</h3><CheckWords policy={safe.policy.address} /></>}{!look && <div className="acts"><Btn second onClick={() => go(safe.address, 'setup')}>{t.safety.change}</Btn></div>}</article>
    {safe.on && <p className="fine"><a href={`/safe/${safe.address}${location.search}`}>{t.safety.page}</a></p>}
    {safe.level === 1 && <article className="mind"><h2>{t.state.older(safe.version)}</h2><p>{t.state.partial}</p></article>}
    <OwnersPanel {...{ t, safe }} />
    {!look && <article><h2>{t.fees.h}</h2><Fees t={t} /></article>}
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
    try { const s = await loadSafe(addr); if (late()) return; shown.current = mine; setErr(false); setSafe(s); if (!s) return; try { const r = JSON.parse(localStorage.getItem('countersign/recent') || '[]'); localStorage.setItem('countersign/recent', JSON.stringify([s.address, ...r.filter((x) => x !== s.address)].slice(0, 5))); } catch { /* private window */ }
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
  if (tab === 'ready' && !safe?.on && !(err && safe === undefined)) return <Waiting {...{ t, safe, refresh }} address={addr} />;
  if (safe === null) return <section className="page"><h1>{t.start.not}</h1><div className="acts"><Btn onClick={() => go()}>{t.back}</Btn></div></section>;
  if (!safe) return err ? <section className="page"><h1>{t.net}</h1><div className="acts"><Btn onClick={refresh}>{t.retry}</Btn></div></section> : <p className="load" aria-busy="true">…</p>;
  const own = linesOf(safe), look = safe.address === SAMPLE && !(wallet && safe.owners.includes(wallet.address)) && !keyFor(safe.address, safe.policy), held = Object.entries(safe.holds).filter(([a, n]) => a !== USDT0 && TOKENS[a] && n > 0n).map(([a, n]) => about(n, tokenOf(a))); // only names this project vouches for
  const p = { t, safe, wallet, onWallet, host, pend, refresh, look }, main = ['', 'rules', 'history', 'safety'].includes(tab);
  if (tab === 'ready') return <Ready {...p} />;
  return <>
    {safe.address === SAMPLE && <p className="ours">{t.sample.ours}</p>}
    <div className={`head ${safe.on ? 'on' : 'off'} ${main ? '' : 'slim'}`}><Field n={own} /><div data-clear><h1>{safe.on ? t.state.on : t.state.off}</h1><p>{safe.on ? t.state.onD : t.state.offD(safe.threshold)}</p>{safe.on && safe.level === 1 && main && <p className="mind"><a href={`#/${safe.address}/safety`}>{t.state.older(safe.version)}</a></p>}</div>
      <dl data-clear><dt><a href={`${EXPLORER}address/${safe.address}`} target="_blank" rel="noreferrer">{short(safe.address)}</a></dt><dd>{about(safe.usdt ?? 0n, tokenOf(USDT0))}</dd><dd>{about(safe.okb ?? 0n, OKB)}</dd>{held.slice(0, 4).map((x) => <dd key={x}>{x}</dd>)}</dl>{!safe.on && tab !== 'setup' && tab !== 'on' && tab !== 'tx' && <Btn onClick={() => go(safe.address, 'setup')}>{t.state.turnOn}</Btn>}</div>
    {err && <p className="note">{t.net}</p>}
    {safe.exit.live && tab !== 'safety' && <button type="button" className="alarm slim" onClick={() => go(safe.address, 'safety')}>{safe.exit.newPolicy === zeroAddress ? t.safety.alarm : t.safety.alarmKeys}</button>}
    {main ? <nav className="tabs" aria-label={t.tabs.all}>{[['', 'pay'], ['rules', 'rules'], ['history', 'history'], ['safety', 'safety']].filter(([h]) => safe.on || h === '' || h === 'history').map(([h, k]) => <a key={k} href={`#/${safe.address}${h && `/${h}`}`} aria-current={tab === h ? 'page' : undefined}>{t.tabs[k]}</a>)}</nav> : <a className="quiet backlink" href={`#/${safe.address}`}>{t.back}</a>}
    {tab === '' && <Payments {...p} svcDown={svcDown} />}{tab === 'new' && <New {...p} />}{tab === 'tx' && <Tx key={a1} {...p} hash={a1} packed={a2} />}{tab === 'rules' && safe.on && <Rules {...p} />}{tab === 'history' && <History key={safe.address} {...p} />}{tab === 'safety' && safe.on && <Safety {...p} sigs={a1} />}{tab === 'setup' && <Setup {...p} />}{tab === 'on' && isAddress(a1 || '') && <TurnOn {...p} propose={Propose} policy={a1} />}
  </>;
}

export default function App() {
  const t = text;
  const [path, setPath] = useState(() => location.hash.slice(2).split('/').filter(Boolean)), [wallet, setWallet] = useState(null), [pick, setPick] = useState(null), [werr, setWerr] = useState(''), [trying, setTrying] = useState(''), turn = useRef(0), [host, setHost] = useState(null), [framed, setFramed] = useState(window.parent !== window ? 'asking' : ''), box = useRef(null), [leave, setLeave] = useState(''), ask = useRef(null), here = useRef(location.hash);
  useEffect(() => { const f = () => {
    if (hold.why && location.hash !== here.current) { const to = location.hash; window.history.replaceState(null, '', location.pathname + location.search + here.current); return setLeave(to || '#/'); }
    setLeave(''); here.current = location.hash; setPath(location.hash.slice(2).split('/').filter(Boolean)); window.scrollTo(0, 0); }; window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  useEffect(() => { insideSafe().then((h) => { if (!h) return setFramed((f) => f && 'strange'); setHost(h); setFramed(''); if (location.hash.length < 3) go(h.address); }); }, []);
  useEffect(() => { atTitle(); }, [path]);
  useEffect(() => { if (leave) ask.current?.showModal(); else ask.current?.close(); }, [leave]);
  useEffect(() => { if (pick) box.current?.showModal(); else box.current?.close(); }, [pick]);
  // Only the wallet pressed last counts: a wallet whose window was closed may answer late or never.
  const choose = async (w) => { if (trying === w.name) return; const n = ++turn.current, last = () => n === turn.current; setWerr(''); setTrying(w.name); try { const got = await connect(w); if (last()) { setWallet(got); setPick(null); } } catch (e) { if (last()) setWerr(say(t, e)); } finally { if (last()) setTrying(''); } }, onWallet = () => { setWerr(''); setPick(wallets()); };
  const valid = path[0] && isAddress(path[0], { strict: false });
  return <MotionConfig reducedMotion="user"><div className="app">
    <header><a className="logo" href="#/"><svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /></svg>Countersign</a><div className="right">{!host && <button type="button" className="who" onClick={onWallet}>{wallet ? short(wallet.address) : t.wallet}</button>}</div></header>
    <main>{framed === 'asking' ? <p className="load" aria-busy="true">…</p> : framed ? <section className="page"><h1>{t.framed}</h1><div className="acts"><a className="go" href={location.href} target="_blank" rel="noreferrer">{t.framedGo}</a></div></section> : !net.core ? <section className="page"><h1>{t.closed}</h1></section> : valid ? <Net at={path.join('/')} t={t}><SafePage key={path[0]} {...{ t, wallet, onWallet, host }} path={path} /></Net> : path[0] === 'new' ? <Create key={`${path[1] || ''}/${path[2] || ''}`} at={path[1]} found={path[2]} {...{ t, wallet, onWallet }} /> : path[0] === 'phone' && isAddress(path[1] || '', { strict: false }) ? <PhoneKey key={path[1]} {...{ t, wallet }} safe={getAddress(path[1])} a1={path[2]} /> : <Start {...{ t, wallet, onWallet }} />}</main>
    <footer><p>{t.footer}</p><nav aria-label={t.about}><a href="/" target={host || path[0] === 'new' || path[0] === 'phone' || path[1] === 'setup' ? '_blank' : undefined} rel="noreferrer">{t.site}</a><a href={MODEL} target="_blank" rel="noreferrer">{t.model}</a><Icons /></nav></footer>
    <Wallets {...{ t, list: pick, wallet, trying, error: werr }} at={box} onPick={choose} onClose={() => { setPick(null); setTrying(''); }} />
    <dialog ref={ask} onClose={() => setLeave('')}><h2>{t.setup.leave.h}</h2><p>{t.setup.leave.d}</p><div className="acts"><Btn onClick={() => setLeave('')}>{t.setup.leave.stay}</Btn><Btn quiet onClick={() => { const to = leave; hold.why = ''; setLeave(''); location.hash = to.slice(1); }}>{t.setup.leave.go}</Btn></div></dialog>
  </div></MotionConfig>;
}
