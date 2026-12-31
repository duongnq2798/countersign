import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { renderSVG } from 'uqr';
import { formatUnits, getAddress, isAddress, zeroAddress } from 'viem';
import { WORDS } from '../../../core/paper.js';
import { isControl, isStop } from '../../../core/decode.js';
import * as C from '../../../core/countersign.js';
import { ServiceDown, checkRecord } from '../../../core/safe-service.js';
import { NetworkError, short } from '../chain.js';
import { Pattern, SIGNS, Sign, Slide, Tick } from '../parts.jsx';
import * as A from './actions.js';
import { EXPLORER, USDT0, executed, feesHere, howAllowed, loadOne, loadPending, loadPolicy, loadSafe, net, readMany, readRefused, ruleHistory, safesOf, settleAll, switchedOff } from './net.js';
import { purse } from './purse.js';
import { REFUSED, SAMPLE } from './sample.js';
import { text } from './text.js';
import { canPasskey, createKey, job, keyFor } from './vault.js';
import { connect, insideSafe, wallets } from './wallet.js';

const go = (...p) => { location.hash = `/${p.join('/')}`; };
const link = (...p) => `${location.origin}${location.pathname}${location.search}#/${p.join('/')}`;
const b64u = { to: (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o, (_, v) => (typeof v === 'bigint' ? v.toString() : v))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), from: (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))) };
/** Carries the whole transaction, so it opens even when Safe's service is down. Nothing in it is trusted. */
const txLink = (safe, item) => link(safe.address, 'tx', item.hash, b64u.to({ ...item.tx, safe: safe.address, safeTxHash: item.hash, confirmations: item.signatures.map(({ signature }) => ({ signature })) }));
const money = (lang, amount, t) => `${Number(formatUnits(amount, t.decimals)).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US', { maximumFractionDigits: t.decimals === 6 ? 6 : 8 })} ${t.symbol}`;
const when = (lang, s) => new Date(s * 1000).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });
const dayName = (lang, d) => new Date(Number(d) * 864e5).toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const OKB = { symbol: 'OKB', decimals: 18 }, USDT = { symbol: 'USDT0', decimals: 6 }, tokenOf = (a) => (a === zeroAddress ? OKB : a === USDT0 ? USDT : { symbol: short(a), decimals: 0 });
const say = (t, e) => t.err[e?.reason] || t.err[e?.message] || (e instanceof ServiceDown ? t.err.service : e instanceof NetworkError ? t.net : e?.code === 4001 || e?.name === 'NotAllowedError' ? t.err.user : /24 words|checksum|wordlist|mnemonic/i.test(e?.message || '') ? t.err.words : t.err.other);

/** One action at a time, with its progress and its failure in plain words. */
function useTask(t) {
  const [s, set] = useState({ stage: '', error: '' }), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const run = useCallback(async (fn, first = 'signing') => {
    set({ stage: first, error: '' });
    try { const r = await fn((stage) => alive.current && set({ stage, error: '' })); if (alive.current) set({ stage: '', error: '' }); return r ?? true; } catch (e) { console.warn(e); if (alive.current) set({ stage: '', error: say(t, e), fee: e.message === 'needs wallet' }); return null; }
  }, [t]);
  return { ...s, busy: !!s.stage, run };
}
const Status = ({ t, task }) => <div className="status" aria-live="polite">{task.stage && <p className="work"><i />{t.stage[task.stage]}</p>}{task.error && <p className="oops" role="alert">{task.error}</p>}{task.fee && <Fees t={t} />}</div>;
const Btn = ({ quiet, busy, ...p }) => <button type="button" className={quiet ? 'quiet' : 'go'} disabled={busy} {...p} />;

function Hand({ t, url, note }) {
  const [ok, setOk] = useState(false), svg = useMemo(() => { try { return renderSVG(url, { border: 2, ecc: 'L' }); } catch { return ''; } }, [url]);
  return <div className="hand">{url.length < 900 && <div className="qr" role="img" aria-label="QR" dangerouslySetInnerHTML={{ __html: svg }} />}<div><p>{note}</p><div className="acts"><Btn onClick={async () => { await navigator.clipboard.writeText(url).catch(() => {}); setOk(true); setTimeout(() => setOk(false), 2000); }}>{ok ? t.copied : t.copy}</Btn>{navigator.share && <Btn quiet onClick={() => navigator.share({ url }).catch(() => {})}>{t.share}</Btn>}</div></div></div>;
}

/** This device's own small balance for X Layer's fee. */
const FEE_LOW = 30000000000000n;
function Fees({ t }) {
  const [have, setHave] = useState(null), [ok, setOk] = useState(false), me = useMemo(() => { try { return purse().address; } catch { return null; } }, []);
  const svg = useMemo(() => (me ? renderSVG(me, { border: 2, ecc: 'L' }) : ''), [me]);
  useEffect(() => { let on = true; const look = () => feesHere().then((b) => on && setHave(b)).catch(() => {}), i = setInterval(look, 5000); look(); return () => { on = false; clearInterval(i); }; }, []);
  if (!me) return null;
  return <div className="hand fees"><div className="qr" role="img" aria-label="QR" dangerouslySetInnerHTML={{ __html: svg }} /><div>
    <p>{have === null ? t.fees.look : have < FEE_LOW ? t.fees.low : t.fees.ready}</p><code>{me}</code>{have !== null && <p>{t.fees.have(Number(formatUnits(have, 18)).toFixed(6))}</p>}<p className="fine">{t.fees.d}</p>
    <div className="acts"><Btn onClick={async () => { await navigator.clipboard.writeText(me).catch(() => {}); setOk(true); setTimeout(() => setOk(false), 2000); }}>{ok ? t.copied : t.fees.copy}</Btn></div></div></div>;
}

// ------------------------------------------------------------------------------------------------------- what a payment does
const same = (a, b) => JSON.stringify(a, (_, v) => (typeof v === 'bigint' ? String(v) : v)) === JSON.stringify(b, (_, v) => (typeof v === 'bigint' ? String(v) : v));
const CheckWords = ({ policy }) => <ol className="seven" translate="no">{C.fingerprint(policy, WORDS).map((w, i) => <li key={i}>{w}</li>)}</ol>;
function Actions({ t, lang, list, safe }) {
  const sends = list.filter((a) => a.kind === 'send');
  let need = BigInt(safe.threshold), of = safe.owners.length;
  return <ul className="actions">{list.map((a, i) => {
    const was = [need, of];
    if (a.kind === 'addOwner') of++; if (a.kind === 'removeOwner') of--; if (a.threshold !== undefined) need = a.threshold;
    if (isStop(a)) return <li key={i}><b>{t.act.stop}</b>{a.kind === 'budget' ? <><strong>{tokenOf(a.token).symbol}</strong><code>{a.to}</code></> : a.inner && <Actions {...{ t, lang, safe }} list={a.inner.actions} />}</li>;
    if (a.kind === 'keys') return <li key={i} className="ctl"><b>{t.act.keys}</b><code>{a.policy}</code><CheckWords policy={a.policy} /><span>{t.act.keysD}</span></li>;
    if (a.kind === 'swapOwner') return <li key={i} className="ctl"><b>{t.act.swapOwner}</b><code>{a.owner}</code><b>{t.act.by}</b><code>{a.newOwner}</code></li>;
    if (a.kind === 'pull') return <li key={i} className="ctl"><b>{t.act.pull}</b><strong>{money(lang, a.amount, a.token)}</strong><span>{t.act.from}</span><code>{a.from}</code><span>{t.act.to}</span><code>{a.to}</code></li>;
    const amount = a.amount !== undefined && a.token ? money(lang, a.amount, a.token) : '', who = a.to || a.spender || a.owner || a.module || a.guard || a.handler;
    if (a.kind === 'budget') return <li key={i} className="ctl"><b>{t.act.budget(t.period[a.period])}</b><strong>{money(lang, a.cap, tokenOf(a.token))}</strong><code>{a.to}</code><span>{t.act.until} {dayName(lang, a.lastDay)}</span></li>;
    if (a.kind === 'order') return <li key={i} className="ctl"><b>{t.act.order(a.runs, t.period[a.period])}</b><span>{t.act.until} {dayName(lang, a.lastDay)}</span>{a.inner && (same(a.inner.actions, sends) ? <span>{t.act.same}</span> : <Actions {...{ t, lang, safe }} list={a.inner.actions} />)}{(!a.inner || a.inner.blocked) && <span className="oops">{t.blocked.unknown}</span>}</li>;
    if (a.kind === 'install') return a.part === 'setGuard' ? <li key={i} className="ctl"><b>{t.act.install}</b></li> : null;
    if (a.kind === 'cancel') return <li key={i}><b>{list.length === 1 ? t.act.cancel : t.act.nothing}</b>{list.length === 1 && <span>{t.act.cancelD}</span>}</li>;
    const label = a.kind === 'allow' ? t.act.allow(a.unlimited) : a.kind === 'threshold' ? t.act.threshold(a.threshold) : t.act[a.kind];
    return <li key={i} className={isControl(a) ? 'ctl' : ''}><b>{label}</b>{amount && !a.unlimited && <strong>{amount}</strong>}{who && <code>{who}</code>}{a.threshold !== undefined && (was[0] === need ? <span>{t.act.need(...was, need, of)}</span> : <strong>{t.act.need(...was, need, of)}</strong>)}</li>;
  })}</ul>;
}
const usable = (what) => !what.blocked && !what.actions.some((a) => a.kind === 'order' && !isStop(a) && (!a.inner || a.inner.blocked));
function totals(actions, lang) { const m = new Map(); for (const a of actions) if (a.kind === 'send') m.set(a.token.symbol, { t: a.token, n: (m.get(a.token.symbol)?.n || 0n) + a.amount }); return [...m.values()].map((x) => money(lang, x.n, x.t)); }

function Order({ t, lang, safe, item, what, stamp, compact }) {
  const sends = what.actions.filter((a) => a.kind === 'send'), sum = totals(what.actions, lang), need = safe.threshold, have = Math.min(item.signatures.length, need);
  return (
    <div className={`cheque ${compact ? 'compact' : ''}`}>
      <Pattern />
      <div className="c-top"><b>{t.pay.num(item.tx.nonce)}</b><span>Safe {short(safe.address)}</span></div>
      {what.blocked ? <p className="c-bad">{t.blocked[what.blocked]}</p> : sum.length ? <div className="c-sum"><strong>{sum.join(' + ')}</strong>{sends.length === 1 ? <code>{compact ? short(sends[0].to) : sends[0].to}</code> : <span>{t.rules.list(sends.length)}</span>}</div> : null}
      {!what.blocked && (!compact || !sum.length) && (sends.length !== 1 || what.actions.length > 1) && <Actions {...{ t, lang, safe }} list={what.actions} />}
      <div className="c-signs">{Array.from({ length: Math.min(need, 5) }, (_, i) => <span key={i} className="ink">{i < have && <Sign i={i % 3} />}</span>)}{safe.on && <span className="ink mine">{stamp === 'approved' && <Sign i={2} ink="#5a1fe0" />}</span>}</div>
      <p className="c-foot">{t.pay.owners(have, need)}{safe.on && ` · ${stamp ? t.pay[stamp] : t.pay.waiting}`}</p>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------------------------ pages
function Start({ t, lang, wallet, onWallet }) {
  const [v, setV] = useState(''), [err, setErr] = useState(''), [mine, setMine] = useState(null), recent = useMemo(() => { try { return JSON.parse(localStorage.getItem('countersign/recent')) || []; } catch { return []; } }, []);
  useEffect(() => { let on = true; setMine(null); if (wallet) safesOf(wallet.address).then((s) => on && setMine(s), () => on && setMine(undefined)); return () => { on = false; }; }, [wallet]);
  const List = ({ h, items }) => <div className="safes"><h2>{h}</h2>{items.map((a) => <button type="button" key={a} onClick={() => go(a)}><code>{a}</code></button>)}</div>;
  return <section className="page start"><h1>{t.start.h}</h1><p className="lead">{t.start.d}</p>
    <form onSubmit={(e) => { e.preventDefault(); const a = v.trim(); isAddress(a, { strict: false }) ? go(getAddress(a.toLowerCase())) : setErr(t.start.bad); }}><label htmlFor="a">{t.start.label}</label><div className="field"><input id="a" value={v} onChange={(e) => { setV(e.target.value); setErr(''); }} placeholder="0x…" autoComplete="off" spellCheck="false" /><button>{t.start.open}</button></div>{err && <p className="oops" role="alert">{err}</p>}</form>
    {!wallet && <Btn quiet onClick={onWallet}>{t.wallet}</Btn>}
    {!net.dev && <button type="button" className="sample" onClick={() => go(SAMPLE, 'history')}><b>{t.sample.h}</b><span>{t.sample.d}</span></button>}
    {mine?.length > 0 && <List h={t.start.yours} items={mine} />}{mine?.length === 0 && <p className="fine">{t.start.none}</p>}{recent.length > 0 && <List h={t.start.recent} items={recent} />}
  </section>;
}

function useDecision(safe, item) {
  const [d, set] = useState(null);
  useEffect(() => { let on = true; if (safe?.policy && item) readMany([[C.abi, net.core, 'decision', [safe.address, item.hash]]]).then(([w]) => on && set(C.readDecision(w ?? 0n, safe.now)), () => {}); return () => { on = false; }; }, [safe, item?.hash]);
  return d;
}
const stampOf = (d) => (!d ? '' : d.approved ? 'approved' : d.refusedByPhone || d.refusedByPaper ? 'refused' : '');
function Row({ t, lang, safe, item }) {
  const d = useDecision(safe, item), what = useMemo(() => A.explain(safe, item.tx), [safe, item]);
  return <button type="button" className="row" onClick={() => go(safe.address, 'tx', item.hash)}><Order compact {...{ t, lang, safe, item, what }} stamp={stampOf(d)} /></button>;
}
function Payments({ t, lang, safe, pend, svcDown }) {
  return <section><div className="bar"><h2>{t.tabs.pay}</h2><Btn onClick={() => go(safe.address, 'new')}>{t.pay.new}</Btn></div>
    {svcDown && <p className="note">{t.svc}</p>}{pend?.rejected > 0 && <p className="note">{t.rejected(pend.rejected)}</p>}
    {pend && !pend.items.length ? <div className="empty"><h3>{t.pay.empty}</h3><p>{t.pay.emptyD}</p></div> : <div className="rows">{pend?.items.map((i) => <Row key={i.hash} {...{ t, lang, safe }} item={i} />)}</div>}</section>;
}

/** Collects what is needed to use a key: nothing for a passkey, a passphrase, or the 24 words. */
function Unlock({ t, kind, busy, onOk, onCancel }) {
  const [v, setV] = useState('');
  return <form className="unlock" onSubmit={(e) => { e.preventDefault(); const x = v; setV(''); onOk(x); }}><label htmlFor="u">{kind === 'paper' ? t.unlock.paper : t.unlock.phrase}</label>
    {kind === 'paper' ? <><p className="fine">{t.unlock.paperD}</p><textarea id="u" rows="4" value={v} onChange={(e) => setV(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck="false" autoFocus /></> : <input id="u" type="password" value={v} onChange={(e) => setV(e.target.value)} autoComplete="off" autoFocus />}
    <div className="acts"><button className="go" disabled={busy || !v.trim()}>{t.unlock.ok}</button><Btn quiet busy={busy} onClick={onCancel}>{t.cancel}</Btn></div></form>;
}

function Tx({ t, lang, safe, hash, packed, wallet, onWallet, refresh, pend, host }) {
  const [item, setItem] = useState(undefined), [done, setDone] = useState(null), [ask, setAsk] = useState(null), [ran, setRan] = useState({}), task = useTask(t), key = keyFor(safe.address, safe.policy) || A.okxKeyFor(safe.policy, wallet);
  const asked = useRef(0), shown = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current; // answers can arrive out of order; an older one must not put back fewer signatures
    let r = null, failed = false;
    try { r = await loadOne(safe, hash); } catch { failed = true; }
    if (packed) try { const [p] = await settleAll(safe, [await checkRecord(safe.address, b64u.from(packed), safe.owners)]); if (p.hash === hash.toLowerCase() && (!r || p.signatures.length > r.signatures.length)) r = { ...p, listed: !!r?.listed }; } catch { /* a damaged link is the same as no link */ }
    if (mine > shown.current) { shown.current = mine; setItem(r || (failed ? 'down' : null)); }
  }, [safe, hash, packed]);
  useEffect(() => { load(); }, [load]);
  const real = item && item.hash ? item : null, d = useDecision(safe, real), what = useMemo(() => real && A.explain(safe, real.tx), [safe, real]);
  // An answer counts only for the approval state it was asked in, so nothing old is shown after a change.
  useEffect(() => { let on = true; if (real) A.canRunNow(safe, real).then((v) => on && setRan({ v, d: d?.approved })); return () => { on = false; }; }, [safe, real, d]);
  const runs = ran.d === d?.approved ? ran.v ?? null : null, cancels = !what?.blocked && what?.actions.length === 1 && what.actions[0].kind === 'cancel';
  if (item === undefined) return <p className="load" aria-busy="true">…</p>;
  const past = real && real.tx.nonce < safe.nonce;
  if (done) return <section className="page done"><Tick /><h1>{done.ran ? (cancels ? t.tx.cancelled : t.tx.done) : done.no ? t.pay.refused : t.tx.recorded}</h1><p className="lead">{done.ran ? (cancels ? t.tx.cancelledD : t.tx.doneD) : done.no ? !cancels && t.tx.refusedD : t.tx.recordedD}</p><div className="acts"><Btn onClick={() => go(safe.address)}>{t.tabs.pay}</Btn>{done.no && !cancels && <Btn quiet onClick={() => setDone(null)}>{t.tx.cancel}</Btn>}<a className="quiet" href={`${EXPLORER}tx/${done.hash}`} target="_blank" rel="noreferrer">{t.tx.view}</a></div></section>;
  if (!real || past) return <section className="page"><h1>{item === 'down' ? t.svc : t.tx.gone}</h1><div className="acts"><Btn onClick={() => go(safe.address)}>{t.tabs.pay}</Btn></div></section>;
  const ok = usable(what), stamp = stampOf(d), missing = safe.threshold - real.signatures.length, next = A.isNext(safe, real), mine = wallet && real.signatures.some((s) => s.owner === wallet.address), owner = wallet && safe.owners.includes(wallet.address);
  const finish = async (fn) => { const r = await task.run(fn); if (r) { setAsk(null); setDone(r); } refresh(); };
  const approve = (signer) => finish((st) => A.approve(safe, real, signer, wallet, st));
  const useKey = (then) => (key.kind !== 'phrase' ? then({ by: 'phone', key }) : setAsk({ kind: 'phrase', then: (phrase) => then({ by: 'phone', key, phrase }) }));
  const needs = safe.on && stamp !== 'approved' && !runs, rule = (a) => a.kind === 'budget' || a.kind === 'order', warn = what.actions.some((a) => isControl(a) && a.kind !== 'install' && !rule(a)), standing = what.actions.some((a) => rule(a) && !isStop(a));
  // Refusing is for good, so a cancellation has no such button: refusing it by mistake would lock its number.
  const canRefuse = needs && key && stamp !== 'refused' && !cancels;
  const later = !next && t.pay.later(real.tx.nonce - 1n), poor = ok && next && runs !== true && A.poor(safe, what), other = pend?.items.find((i) => i.hash === A.cancelHash(safe, real.tx.nonce));
  return <section className="page tx"><Order {...{ t, lang, safe, item: real, what, stamp }} />
    {warn && ok && <p className="note strong">{t.warn}</p>}{standing && ok && !warn && <p className="note">{t.warnRule}</p>}
    {ask ? <Unlock t={t} kind={ask.kind} busy={task.busy} onOk={ask.then} onCancel={() => setAsk(null)} /> : <>
      {ok && needs && <p>{missing > 0 ? t.tx.needOwners(missing) : later || t.tx.thenRuns}</p>}
      {ok && !needs && missing <= 0 && later && <p>{later}</p>}{poor ? <p className="note">{t.tx.poor}</p> : ok && !needs && missing <= 0 && next && runs === false && <p className="note">{t.tx.cannot}</p>}
      {ok && !needs && safe.on && runs && stamp !== 'approved' && <p>{t.tx.noPhone}</p>}
      {ok && needs && key && stamp !== 'refused' && <div className="slider"><Slide label={task.busy ? t.stage[task.stage] : t.tx.slide} tapLabel={t.tx.tap} disabled={task.busy} onDone={() => useKey(approve)} /></div>}
      {ok && needs && !key && <p className="note">{t.tx.noKey}</p>}
      {ok && missing > 0 && safe.upgraded.length > 0 && <p className="note">{owner && !mine && safe.upgraded.includes(wallet.address) ? t.up.you : t.up.some(safe.upgraded.filter((o) => !real.signatures.some((s) => s.owner === o)).length)}</p>}
      <div className="acts">
        {ok && runs && <Btn busy={task.busy} onClick={() => finish(async (st) => ({ ...(await A.run(safe, real, wallet, st)), ran: true }))}>{t.tx.send}</Btn>}
        {ok && missing > 0 && !mine && (wallet ? owner && <Btn quiet={needs && !!key} busy={task.busy} onClick={async () => { if (await task.run((st) => A.ownerSign(safe, real.tx, wallet, !real.listed, st), 'owner')) load(); }}>{safe.upgraded.includes(wallet.address) ? t.up.sign : t.tx.sign}</Btn> : <Btn quiet={needs && !!key} onClick={onWallet}>{t.tx.sign}</Btn>)}
        {ok && needs && <Btn quiet busy={task.busy} onClick={() => setAsk({ kind: 'paper', then: (words) => approve({ by: 'paper', words }) })}>{t.tx.paper}</Btn>}
        {canRefuse && <Btn quiet busy={task.busy} onClick={() => useKey((signer) => finish(async (st) => ({ ...(await A.refuse(safe, real.hash, signer, wallet, st)), no: true })))}>{t.tx.refuse}</Btn>}
      </div>{canRefuse && <p className="fine">{t.tx.refuseD}</p>}</>}
    <Status t={t} task={task} />
    {(needs && !key || missing > 0) && ok && <Hand t={t} url={!real.listed || txLink(safe, real).length < 900 ? txLink(safe, real) : link(safe.address, 'tx', real.hash)} note={needs && !key ? t.tx.askD : t.setup.sendOwner} />}
    {!cancels && !ask && <div className="aside"><h2>{t.tx.cancel}</h2><p>{host ? t.tx.cancelHost : t.tx.cancelD(real.tx.nonce, safe.on)}</p>{!host && (other ? <div className="acts"><Btn quiet onClick={() => go(safe.address, 'tx', other.hash)}>{t.tx.cancelSee}</Btn></div> : <Propose quiet {...{ t, safe, wallet, onWallet }} calls={A.cancelCalls(safe)} nonce={real.tx.nonce} label={t.tx.cancel} busy={task.busy} />)}</div>}
  </section>;
}

/** Signs a new Safe transaction as an owner and opens it, or hands the calls to Safe{Wallet} when running inside it. Without `nonce` it takes the first free number. */
function Propose({ t, safe, calls, wallet, onWallet, host, nonce, label, busy, quiet }) {
  const task = useTask(t);
  // Safe{Wallet} would create it in the Safe that is open there, which is not the one on this screen.
  if (host && host.address !== safe.address) return <div className="note strong"><p>{t.setup.away}</p><div className="acts"><Btn quiet onClick={() => go(host.address)}>{t.setup.awayGo}</Btn></div></div>;
  const act = async () => {
    const tx = host ? null : await task.run(async () => A.newTx(safe, calls, nonce ?? await A.freeNumber(safe)), 'owner');
    if (!host && !tx) return;
    const r = await task.run(async (st) => (host ? { hash: await host.propose(calls), listed: true } : A.ownerSign(safe, tx, wallet, true, st)), 'owner');
    if (r) go(safe.address, 'tx', r.hash, ...(r.listed ? [] : [b64u.to({ ...tx, safe: safe.address, safeTxHash: r.hash, confirmations: [] })]));
  };
  return <><div className="acts"><Btn quiet={quiet} busy={busy || task.busy} onClick={wallet || host ? act : onWallet}>{label}</Btn></div><Status t={t} task={task} /></>;
}
const isoIn = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

function New({ t, lang, safe, ...p }) {
  const [token, setToken] = useState('USDT0'), [who, setWho] = useState(''), [rep, setRep] = useState(''), [until, setUntil] = useState(() => isoIn(365)), [now, setNow] = useState(true);
  const { rows, bad, vague } = useMemo(() => A.readPayments(who, token, lang), [who, token, lang]), sum = rows.reduce((s, r) => s + r.amount, 0n), tok = token === 'OKB' ? OKB : USDT, over = sum > (token === 'OKB' ? safe.okb : safe.usdt), dup = new Set(rows.map((r) => r.to)).size !== rows.length;
  const valid = rows.length && !bad.length && !vague.length && !(over && (now || !rep)) && (!rep || until >= isoIn(0));
  const calls = useMemo(() => (valid ? [...(now || !rep ? A.paymentCalls(rows, token) : []), ...(rep ? [A.ruleCall(rows, token, rep, until)] : [])] : null), [valid, rows, token, rep, until, now]);
  return <section className="page make"><h1>{t.make.h}</h1>
    <fieldset className="seg"><legend>{t.make.token}</legend>{['USDT0', 'OKB'].map((x) => <button type="button" key={x} aria-pressed={token === x} onClick={() => setToken(x)}>{x}</button>)}</fieldset>
    <label htmlFor="who">{t.make.who}</label><p className="fine">{t.make.whoD}</p><textarea id="who" rows="5" value={who} onChange={(e) => setWho(e.target.value)} placeholder={'0x…, 250'} spellCheck="false" autoComplete="off" />
    {bad.length > 0 && <p className="oops" role="alert">{t.make.bad(bad)}</p>}{vague.length > 0 && <p className="oops" role="alert">{t.make.vague(vague)}</p>}{rows.length > 0 && !bad.length && !vague.length && <p className="sum">{t.make.sum(rows.length, money(lang, sum, tok))}</p>}{dup && <p className="note">{t.make.dup}</p>}{over && (now || !rep) && <p className="oops">{t.make.over}</p>}
    {safe.on && <><label htmlFor="rep">{t.make.repeat}</label><select id="rep" value={rep} onChange={(e) => setRep(e.target.value)}><option value="">{t.make.no}</option>{C.PERIODS.map((x) => <option key={x} value={x}>{t.rules.per(t.period[x])}</option>)}</select>
      {rep && <div className="two"><div><label htmlFor="until">{t.make.until}</label><input id="until" type="date" min={isoIn(0)} value={until} onChange={(e) => setUntil(e.target.value)} /></div><label className="tick-row"><input type="checkbox" checked={now} onChange={(e) => setNow(e.target.checked)} />{t.make.now}</label><p className="fine">{rows.length > 1 ? t.make.repeatMany : t.make.repeatOne}{now && ` ${t.make.extra}`}</p></div>}</>}
    <Propose {...{ t, safe, ...p }} calls={calls} label={t.make.sign} busy={!calls} /></section>;
}

function Rules({ t, lang, safe, ...p }) {
  const [list, setList] = useState(null), [down, setDown] = useState(false);
  useEffect(() => { let on = true; (async () => {
    const found = new Map();
    for (const raw of await ruleHistory(safe)) { let r; try { r = await checkRecord(safe.address, raw, []); } catch { continue; }
      for (const a of A.explain(safe, r.tx).actions) if (a.kind === 'budget' || a.kind === 'order') { const id = a.kind === 'budget' ? C.ruleId.payee(safe.address, safe.generation, a.token, a.to) : a.call && C.ruleId.order(safe.address, safe.generation, a.call); if (id && !found.has(id)) found.set(id, a); } }
    const ids = [...found.keys()], out = ids.length ? await readMany(ids.flatMap((id) => [[C.abi, net.core, 'rules', [id]], [C.abi, net.core, 'remaining', [id]]])) : [];
    if (on) setList(ids.map((id, i) => ({ id, a: found.get(id), rule: out[2 * i], left: out[2 * i + 1] })).filter((x) => x.rule && x.rule[0] > 0n));
  })().catch(() => on && setDown(true)); return () => { on = false; }; }, [safe]);
  const today = safe.now / 86400;
  return <section><div className="bar"><h2>{t.rules.h}</h2></div>{safe.exit.rulesFrozen && <p className="note strong">{t.rules.frozen}</p>}{down && <p className="note">{t.svc}</p>}
    {list && !list.length && <div className="empty"><h3>{t.rules.empty}</h3><p>{t.rules.emptyD}</p><Btn onClick={() => go(safe.address, 'new')}>{t.pay.new}</Btn></div>}
    <div className="rules">{list?.map(({ id, a, rule, left }) => { const tok = a.kind === 'budget' ? tokenOf(a.token) : null, known = !tok || tok.decimals > 0, ended = today > Number(rule[3]) + 1, call = a.kind === 'order' ? a.call : null;
      return <article key={id}><div>{tok ? <><strong>{money(lang, rule[0], tok)}</strong> {t.rules.per(t.period[C.PERIODS[rule[4]]])}<code>{a.to}</code></> : <><strong>{totals(a.inner.actions, lang).join(' + ')}</strong> {t.rules.per(t.period[C.PERIODS[rule[4]]])}</>}<p className="fine">{[!tok && t.rules.list(a.inner.actions.length), ended ? t.rules.ended : tok ? t.rules.left(money(lang, left, tok)) : left > 0n ? '' : t.rules.used, `${t.act.until} ${dayName(lang, rule[3])}`].filter(Boolean).join(' · ')}</p></div>
        {!ended && known && left > 0n && !safe.exit.rulesFrozen && <Propose {...{ t, safe, ...p }} calls={call ? [call] : A.paymentCalls([{ to: a.to, amount: left }], tok.symbol)} label={t.rules.payAgain} />}{!ended && <Propose quiet {...{ t, safe, ...p }} calls={[A.stopCall(a, rule)]} label={t.rules.stop} />}</article>; })}</div></section>;
}

const PAGE = 8, V1 = '0x6107ADE0C3179612F175A7c323131B4d1afE3a05'; // our first version, which only our own test Safe used
/** Everything a transaction did, in a few words: money first, then each other thing. */
function titleOf(t, lang, what) {
  const name = (a) => (isStop(a) ? t.act.stop : a.kind === 'budget' ? `${t.act.budget(t.period[a.period])}: ${money(lang, a.cap, tokenOf(a.token))}` : a.kind === 'order' ? t.act.order(a.runs, t.period[a.period]) : a.kind === 'allow' ? `${t.act.allow(a.unlimited)} ${short(a.spender)}` : a.kind === 'threshold' ? t.act.threshold(a.threshold) : a.kind === 'unknown' ? `${t.act.unknown} ${short(a.to)}` : a.kind === 'pull' ? `${t.act.pull}: ${money(lang, a.amount, a.token)}` : t.act[a.kind] || t.hist.other);
  if (what.actions.some((a) => a.kind === 'setGuard' && a.guard === V1)) return t.act.install;
  const on = what.actions.some((a) => a.kind === 'install'), rest = what.actions.filter((a) => a.kind !== 'send' && a.kind !== 'install' && !(on && a.kind === 'keys')), parts = [...totals(what.actions, lang), ...(on ? [t.act.install] : []), ...new Set(rest.map(name))];
  return !parts.length ? t.hist.other : parts.length > 3 ? `${parts.slice(0, 2).join(' + ')} + ${t.hist.others(parts.length - 2)}` : parts.join(' + ');
}
/** What already happened. The list comes from Safe's service, but a line is only shown as done when the chain's own receipt says so. */
function History({ t, lang, safe }) {
  const [list, setList] = useState(null), [refused, setRefused] = useState([]), [info, setInfo] = useState({}), [down, setDown] = useState(false), [show, setShow] = useState(PAGE), [how, setHow] = useState({}), [again, setAgain] = useState(0), [tick, setTick] = useState(0), asked = useRef(new Set());
  useEffect(() => { let on = true; (async () => {
    const page = await executed(safe), out = [];
    for (const raw of page.results) try { const r = await checkRecord(safe.address, raw, []); if (/^0x[0-9a-f]{64}$/i.test(raw.transactionHash || '')) out.push({ ...r, chain: raw.transactionHash, at: Date.parse(raw.executionDate) / 1000 || 0 }); } catch { /* not what it claims to be */ }
    // Number by number: which ones ran while version 1 was the Safe's guard.
    let v1 = false;
    for (const i of [...out].sort((a, b) => (a.tx.nonce < b.tx.nonce ? -1 : 1))) { const acts = A.explain(safe, i.tx).actions; if (acts.some((a) => a.kind === 'setGuard' && a.guard === V1)) { v1 = true; i.v1 = 'on'; } else if (acts.some((a) => a.kind === 'install' || a.kind === 'removeGuard' || a.kind === 'setGuard')) v1 = false; else if (v1) i.v1 = 'was'; }
    if (on) { setDown(false); setList(out); setInfo({ more: page.more, hidden: page.results.length - out.length }); }
  })().catch(() => on && setDown(true)); return () => { on = false; }; }, [safe.address, safe.nonce, again]);
  useEffect(() => { let on = true; const known = REFUSED[safe.address] || []; if (refused.length < known.length) Promise.all(known.map((x) => readRefused(safe, x.tx, x.nonce).catch(() => null))).then((l) => on && setRefused(l.filter(Boolean))); return () => { on = false; }; }, [safe.address, tick]);
  const all = useMemo(() => list && [...list, ...refused].sort((a, b) => b.at - a.at), [list, refused]);
  // One receipt after another: X Layer's public node takes only a few requests at a time. A line that got no answer is asked again.
  useEffect(() => { let on = true; (async () => { for (const i of (all || []).slice(0, show)) { if (!on) return; if (i.refused || asked.current.has(i.chain)) continue; asked.current.add(i.chain); const h = await howAllowed(safe, i.hash, i.chain).catch(() => undefined); if (!h) asked.current.delete(i.chain); if (h !== undefined) setHow((m) => ({ ...m, [i.chain]: h })); } })(); return () => { on = false; }; }, [all, show, tick]);
  // The page reads the Safe again every few seconds; whatever is still missing is then tried again too.
  useEffect(() => { if (down) setAgain((n) => n + 1); if ((all || []).slice(0, show).some((i) => !i.refused && !how[i.chain]) || refused.length < (REFUSED[safe.address] || []).length) setTick((n) => n + 1); }, [safe]);
  return <section><div className="bar"><h2>{t.hist.h}</h2></div>{down && <div className="note"><p>{t.hist.down}</p><Btn quiet onClick={() => setAgain((n) => n + 1)}>{t.retry}</Btn></div>}
    {!list && !down && <p className="load" aria-busy="true">…</p>}{all && !all.length && <div className="empty"><h3>{t.hist.empty}</h3></div>}{info.hidden > 0 && <p className="note">{t.rejected(info.hidden)}</p>}
    <ol className="hist">{(all || (down ? refused : [])).slice(0, show).map((i) => { const h = i.refused ? i : how[i.chain], what = A.explain(safe, i.tx), to = what.actions.filter((a) => a.kind === 'send'), by = i.refused ? 'refused' : h && (h.by === 'owners' && i.v1 ? (i.v1 === 'on' ? 'v1on' : 'v1') : h.by);
      return <li key={i.chain} className={i.refused ? 'no' : ''}><div className="h-main"><strong>{titleOf(t, lang, what)}</strong>{to.length === 1 ? <code>{short(to[0].to)}</code> : to.length > 1 && <span>{t.rules.list(to.length)}</span>}</div>
        <div className="h-how"><b>{i.refused ? t.hist.refused : h ? t.hist.by[by] : h === null ? t.hist.unsure : '…'}</b><span>{i.refused ? t.hist.refusedD(i.signatures.length) : h && t.hist.byD[by]}</span></div>
        <div className="h-meta">{i.at > 0 && <time dateTime={new Date(i.at * 1000).toISOString()}>{when(lang, i.at)}</time>}{h?.fee > 0n && <span>{t.hist.fee(Number(formatUnits(h.fee, 18)).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 8 }))}</span>}<a href={`${EXPLORER}tx/${i.chain}`} target="_blank" rel="noreferrer">{t.tx.view}</a></div></li>; })}</ol>
    {all?.length > show && <Btn quiet onClick={() => setShow(show + PAGE)}>{t.hist.more}</Btn>}{all?.length > 0 && <p className="fine">{info.more && `${t.hist.latest} `}{t.hist.note}</p>}</section>;
}
/** One bad record must not blank the app. */
class Net extends Component {
  state = { broke: false };
  static getDerivedStateFromError() { return { broke: true }; }
  componentDidUpdate(was) { if (this.state.broke && was.at !== this.props.at) this.setState({ broke: false }); }
  render() { return this.state.broke ? <section className="page"><h1>{this.props.t.broke}</h1><div className="acts"><Btn onClick={() => location.reload()}>{this.props.t.retry}</Btn></div></section> : this.props.children; }
}

function Safety({ t, lang, safe, wallet, onWallet, sigs, host, refresh }) {
  const task = useTask(t), [ask, setAsk] = useState(null), [open, setOpen] = useState(!!sigs), key = keyFor(safe.address, safe.policy) || A.okxKeyFor(safe.policy, wallet), x = safe.exit;
  // All owners sign the same deadline. The first one sets it; when it has passed, they start again.
  // A link proves nothing: a deadline the contract would not take today is dropped, and only real owner signatures count.
  const { list, deadline } = useMemo(() => { try { const o = sigs && b64u.from(sigs); if (o && Array.isArray(o.list) && Number.isInteger(o.deadline) && String(o.since) === String(x.since) && o.deadline > safe.now && o.deadline <= safe.now + 7 * 86400) return o; } catch { /* a damaged link starts afresh */ } return { list: null, deadline: safe.now + 6 * 86400 }; }, [sigs, x.since]);
  const [real, setReal] = useState({}), signed = !list ? [] : real.list === list ? real.ok : null, everyone = safe.owners.join();
  useEffect(() => { let on = true; if (list) A.checkExit(safe, zeroAddress, deadline, list).then((ok) => on && setReal({ list, ok })); return () => { on = false; }; }, [list, deadline, everyone]);
  const object = (signer) => task.run((st) => A.veto(safe, signer, wallet, st)).then((r) => { if (r) { setAsk(null); refresh(); } });
  const mine = wallet && signed?.some((s) => s.owner === wallet.address);
  return <section className="safety">
    {(x.live || x.contested) && <div className="alarm"><h2>{x.live ? (x.newPolicy === zeroAddress ? t.safety.alarm : t.safety.alarmKeys) : t.safety.veto + ' ' + when(lang, x.vetoEndsAt)}</h2><p>{x.live ? (x.usable ? t.safety.alarmNow(when(lang, x.endsAt)) : t.safety.alarmD(when(lang, x.readyAt))) : ''}</p>{x.contested && <p>{t.safety.vetoD(when(lang, x.vetoEndsAt))}</p>}
      {x.live && x.canVeto && (ask ? <Unlock t={t} kind={ask} busy={task.busy} onCancel={() => setAsk(null)} onOk={(v) => object(ask === 'paper' ? { by: 'paper', words: v } : { by: 'phone', key, phrase: v })} /> : <div className="acts">{key && <Btn busy={task.busy} onClick={() => (key.kind !== 'phrase' ? object({ by: 'phone', key }) : setAsk('phrase'))}>{t.safety.object}</Btn>}<Btn quiet busy={task.busy} onClick={() => setAsk('paper')}>{t.tx.paper}</Btn></div>)}
      {x.usable && <Propose {...{ t, safe, wallet, onWallet, host }} nonce={safe.nonce} calls={x.newPolicy === zeroAddress ? [A.removeCalls(safe).at(-1)] : A.changeKeysCall(x.newPolicy)} label={t.safety.finish} />}</div>}
    {net.bot && <article><h2>{t.safety.alerts}</h2><p>{t.safety.alertsD}</p><div className="acts"><a className="go" href={`https://t.me/${net.bot}?start=${safe.address}_${lang}`} target="_blank" rel="noreferrer">{t.safety.alertsGo}</a></div></article>}
    <article><h2>{t.safety.keys}</h2>{safe.policy && <><p>{t.safety.phones(safe.policy.phones.length)}. {key ? t.safety.here : t.safety.nothere}</p><h3>{t.safety.words}</h3><CheckWords policy={safe.policy.address} /></>}<div className="acts"><Btn onClick={() => go(safe.address, 'setup')}>{t.safety.change}</Btn></div></article>
    <article><h2>{t.up.h}</h2>{safe.upgraded.length ? <><p>{t.up.d(safe.upgraded.length)}</p>{safe.upgraded.map((o) => <code key={o}>{o}</code>)}</> : <p>{t.up.none}</p>}</article>
    <article><h2>{t.fees.h}</h2><Fees t={t} /></article>
    <article><h2>{t.safety.off}</h2><p>{t.safety.offD}</p><Propose {...{ t, safe, wallet, onWallet, host }} calls={A.removeCalls(safe)} label={t.safety.off} /></article>
    {!x.live && <article><h2>{t.safety.lost}</h2><p>{t.safety.lostD(when(lang, x.earliest))}</p>{!open ? <div className="acts"><Btn quiet onClick={() => setOpen(true)}>{t.safety.exit}</Btn></div> : signed && <>{sigs && !list && <p className="note">{t.safety.exitOld}</p>}<p>{t.safety.exitSig(Math.min(signed.length, safe.threshold), safe.threshold)}</p><div className="acts">
      {signed.length >= safe.threshold ? <Btn busy={task.busy} onClick={async () => { if (await task.run((st) => A.queueExit(safe, zeroAddress, deadline, signed, wallet, st), 'checking')) { go(safe.address, 'safety'); refresh(); } }}>{t.safety.exitGo}</Btn> : !mine && <Btn busy={task.busy} onClick={wallet ? async () => { const s = await task.run((st) => A.signExit(safe, zeroAddress, deadline, wallet, st), 'owner'); if (s) { go(safe.address, 'safety', b64u.to({ since: String(s.since), deadline, list: s.since === x.since ? [...signed, s.signed] : [s.signed] })); refresh(); } } : onWallet}>{wallet ? t.tx.sign : t.wallet}</Btn>}</div>
      {signed.length > 0 && signed.length < safe.threshold && <Hand t={t} url={link(safe.address, 'safety', sigs)} note={t.safety.exitNext} />}</>}</article>}
    <Status t={t} task={task} /></section>;
}

// ------------------------------------------------------------------------------------------------------------------ setup
const shuffle = (a) => { const r = a.map((w, i) => ({ w, i })); for (let i = r.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; };
function Setup({ t, safe, wallet }) {
  const [step, setStep] = useState(0), [paper, setPaper] = useState(null), [pick, setPick] = useState([]), [miss, setMiss] = useState(false), [pass, setPass] = useState(false), [phrase, setPhrase] = useState(''), [byPhrase, setByPhrase] = useState(false), made = useRef(null), task = useTask(t);
  const words = useMemo(() => paper?.words.split(' ') || [], [paper]), chips = useMemo(() => shuffle(words), [words]), phone = matchMedia('(pointer: coarse)').matches, ios = /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
  useEffect(() => { canPasskey().then((x) => { setPass(x); setByPhrase(!x); }); }, []);
  // Offered only to an account that already took the post-quantum upgrade; any other could not answer.
  const [okx, setOkx] = useState(false);
  useEffect(() => { let on = true; setOkx(false); if (wallet) switchedOff([wallet.address]).then((l) => on && setOkx(l.length > 0), () => {}); return () => { on = false; }; }, [wallet]);
  const finishOkx = () => task.run(async (st) => { const policy = await A.publishOkx(safe, paper.words, paper.publicKey, wallet, st); setPaper(null); go(safe.address, 'on', policy); }, 'owner');
  useEffect(() => { if (!step) return; const stop = (e) => e.preventDefault(); window.addEventListener('beforeunload', stop); return () => window.removeEventListener('beforeunload', stop); }, [step]);
  const tapWord = (c) => { if (pick.some((x) => x.i === c.i)) return; if (c.w !== words[pick.length]) return setMiss(true); setMiss(false); setPick([...pick, c]); };
  const finish = (kind) => task.run(async (st) => {
    if (made.current?.kind !== kind) made.current = await createKey(safe.address, kind === 'passkey' ? { kind, name: `Countersign ${short(safe.address)}` } : { kind, phrase });
    const policy = await A.publishKeys(safe, paper.words, paper.publicKey, made.current, phrase, wallet, st);
    setPaper(null); setPhrase(''); go(safe.address, 'on', policy);
  });
  if (safe.modules.length && safe.version !== '1.5.0') return <section className="page"><h1>{t.setup.h}</h1><p className="note strong">{t.state.modules}</p></section>;
  return <section className="page setup"><ol className="steps">{t.setup.steps.map((s, i) => <li key={s} aria-current={i === Math.max(0, step - 1) ? 'step' : undefined} className={i < step - 1 ? 'past' : ''}>{s}</li>)}</ol>
    {step === 0 && <><h1>{t.setup.h}</h1><p className="lead">{t.setup.intro}</p>{ios && <p className="note strong">{t.setup.ios}</p>}<div className="acts"><Btn busy={task.busy} onClick={async () => { const p = await task.run(() => job('paperNew')); if (p) { setPaper(p); setStep(1); } }}>{t.setup.begin}</Btn></div>{!phone && <Hand t={t} url={link(safe.address, 'setup')} note={t.setup.onPhone} />}</>}
    {step === 1 && <><h1>{t.setup.write}</h1><p className="lead">{t.setup.writeD}</p><ol className="words" translate="no">{words.map((w, i) => <li key={i}>{w}</li>)}</ol><div className="acts"><Btn onClick={() => setStep(2)}>{t.setup.wrote}</Btn></div></>}
    {step === 2 && <><h1>{pick.length === 24 ? t.setup.checked : t.setup.check}</h1>{pick.length < 24 ? <><p className="lead">{t.setup.checkD}</p><p className="nth" aria-live="polite">{miss ? <span className="oops">{t.setup.wrong}</span> : t.setup.next(pick.length + 1)}</p><div className="pool" translate="no">{chips.map((c) => <button type="button" key={c.i} disabled={pick.some((x) => x.i === c.i)} onClick={() => tapWord(c)}>{c.w}</button>)}</div><div className="acts"><Btn quiet onClick={() => { setStep(1); setPick([]); setMiss(false); }}>{t.back}</Btn></div></> : <div className="acts"><Btn onClick={() => setStep(3)}>{t.make.next}</Btn></div>}</>}
    {step === 3 && <><h1>{t.setup.lock}</h1><p className="lead">{t.setup.lockD}</p>{byPhrase ? <form onSubmit={(e) => { e.preventDefault(); finish('phrase'); }}><label htmlFor="ph">{t.setup.phraseL}</label><input id="ph" type="password" value={phrase} onChange={(e) => { setPhrase(e.target.value); if (made.current?.kind === 'phrase') made.current = null; }} autoComplete="new-password" minLength={12} /><p className="fine">{t.setup.phraseD}</p><div className="acts"><button className="go" disabled={task.busy || phrase.length < 12}>{t.setup.publish}</button>{pass && <Btn quiet busy={task.busy} onClick={() => setByPhrase(false)}>{t.setup.pass}</Btn>}</div></form> : <div className="acts"><Btn busy={task.busy} onClick={() => finish('passkey')}>{t.setup.pass}</Btn><Btn quiet busy={task.busy} onClick={() => setByPhrase(true)}>{t.setup.phrase}</Btn></div>}{okx && <div className="aside"><h2>{t.up.key}</h2><p>{t.up.keyD}</p>{safe.owners.includes(wallet.address) && <p className="note">{t.up.keyOwner}</p>}<div className="acts"><Btn quiet busy={task.busy} onClick={finishOkx}>{t.up.keyGo}</Btn></div></div>}</>}
    <Status t={t} task={task} /></section>;
}
function TurnOn({ t, safe, policy, ...p }) {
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
  return <section className="page"><h1>{t.setup.ready}</h1><p className="lead">{t.setup.readyD}</p><CheckWords policy={policy} /><h2>{t.setup.install}</h2><p>{safe.on ? t.setup.change : t.setup.installD(safe.threshold)}</p>
    <Propose {...{ t, safe, ...p }} calls={calls} label={t.setup.propose} /><Hand t={t} url={link(safe.address, 'on', policy)} note={t.setup.sendOwner} /><Btn quiet onClick={save}>{t.setup.file}</Btn></section>;
}

// ------------------------------------------------------------------------------------------------------------------ frame
function SafePage({ t, lang, path, wallet, onWallet, host }) {
  const [addr, tab = '', a1, a2] = path, [safe, setSafe] = useState(undefined), [err, setErr] = useState(false), [pend, setPend] = useState(null), [svcDown, setSvc] = useState(false), asked = useRef(0), shown = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++asked.current, late = () => mine < shown.current; // an answer older than what is on screen is dropped
    try { const s = await loadSafe(addr); if (late()) return; shown.current = mine; setErr(false); setSafe(s); if (!s) return; try { const r = JSON.parse(localStorage.getItem('countersign/recent') || '[]'); localStorage.setItem('countersign/recent', JSON.stringify([s.address, ...r.filter((x) => x !== s.address)].slice(0, 5))); } catch { /* private window */ }
      try { const l = await loadPending(s); if (late()) return; setPend(l); setSvc(false); } catch { if (!late()) setSvc(true); } } catch (e) { console.warn(e); if (!late()) setErr(true); }
  }, [addr]);
  // Polls gently, never while hidden, and not during setup, where new data could disturb what someone is copying.
  useEffect(() => { refresh(); }, [refresh, tab, a1]);
  useEffect(() => { const id = setInterval(() => !document.hidden && tab !== 'setup' && refresh(), 15000); return () => clearInterval(id); }, [refresh, tab]);
  if (safe === null) return <section className="page"><h1>{t.start.not}</h1><div className="acts"><Btn onClick={() => go()}>{t.back}</Btn></div></section>;
  if (!safe) return err ? <section className="page"><h1>{t.net}</h1><div className="acts"><Btn onClick={refresh}>{t.retry}</Btn></div></section> : <p className="load" aria-busy="true">…</p>;
  const p = { t, lang, safe, wallet, onWallet, host, pend, refresh }, main = ['', 'rules', 'history', 'safety'].includes(tab);
  return <>
    {safe.address === SAMPLE && <p className="ours">{t.sample.ours}</p>}
    <div className={`head ${safe.on ? 'on' : 'off'} ${main ? '' : 'slim'}`}><div><h1>{safe.on ? t.state.on : t.state.off}</h1><p>{safe.on ? t.state.onD : t.state.offD(safe.threshold)}</p>{safe.on && safe.level === 1 && <details><summary>{t.more}</summary><p>{t.state.partial}</p></details>}</div>
      <dl><dt><a href={`${EXPLORER}address/${safe.address}`} target="_blank" rel="noreferrer">{short(safe.address)}</a></dt><dd>{money(lang, safe.usdt ?? 0n, USDT)}</dd><dd>{money(lang, safe.okb ?? 0n, OKB)}</dd></dl>{!safe.on && tab !== 'setup' && tab !== 'on' && tab !== 'tx' && <Btn onClick={() => go(safe.address, 'setup')}>{t.state.turnOn}</Btn>}</div>
    {err && <p className="note">{t.net}</p>}
    {safe.exit.live && tab !== 'safety' && <button type="button" className="alarm slim" onClick={() => go(safe.address, 'safety')}>{safe.exit.newPolicy === zeroAddress ? t.safety.alarm : t.safety.alarmKeys}</button>}
    {main ? <nav className="tabs">{[['', 'pay'], ['rules', 'rules'], ['history', 'history'], ['safety', 'safety']].filter(([h]) => safe.on || h === '' || h === 'history').map(([h, k]) => <a key={k} href={`#/${safe.address}${h && `/${h}`}`} aria-current={tab === h ? 'page' : undefined}>{t.tabs[k]}</a>)}</nav> : <a className="quiet backlink" href={`#/${safe.address}`}>{t.back}</a>}
    {tab === '' && <Payments {...p} svcDown={svcDown} />}{tab === 'new' && <New {...p} />}{tab === 'tx' && <Tx key={a1} {...p} hash={a1} packed={a2} />}{tab === 'rules' && safe.on && <Rules {...p} />}{tab === 'history' && <History key={safe.address} {...p} />}{tab === 'safety' && safe.on && <Safety {...p} sigs={a1} />}{tab === 'setup' && <Setup {...p} />}{tab === 'on' && isAddress(a1 || '') && <TurnOn {...p} policy={a1} />}
  </>;
}

export default function App() {
  const [lang, setLang] = useState(() => { try { const s = localStorage.getItem('lang'); if (text[s]) return s; } catch { /* private window */ } return navigator.language?.startsWith('vi') ? 'vi' : 'en'; }), t = text[lang];
  const [path, setPath] = useState(() => location.hash.slice(2).split('/').filter(Boolean)), [wallet, setWallet] = useState(null), [pick, setPick] = useState(null), [werr, setWerr] = useState(''), [host, setHost] = useState(null), [framed, setFramed] = useState(window.parent !== window ? 'asking' : ''), box = useRef(null);
  useEffect(() => { document.documentElement.lang = lang; try { localStorage.setItem('lang', lang); } catch { /* private window */ } }, [lang]);
  useEffect(() => { const f = () => { setPath(location.hash.slice(2).split('/').filter(Boolean)); window.scrollTo(0, 0); }; window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  useEffect(() => { insideSafe().then((h) => { if (!h) return setFramed((f) => f && 'strange'); setHost(h); setFramed(''); if (location.hash.length < 3) go(h.address); }); }, []);
  useEffect(() => { if (pick) box.current?.showModal(); else box.current?.close(); }, [pick]);
  const choose = async (w) => { setWerr(''); try { setWallet(await connect(w)); setPick(null); } catch (e) { setWerr(say(t, e)); } }, onWallet = () => { setWerr(''); setPick(wallets()); };
  const valid = path[0] && isAddress(path[0], { strict: false });
  return <MotionConfig reducedMotion="user"><div className="app">
    <header><a className="logo" href="#/"><svg viewBox="0 0 126 46" aria-hidden="true"><path d={SIGNS[2]} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" /></svg>Countersign</a><div className="right">{!host && <button type="button" className="who" onClick={onWallet}>{wallet ? short(wallet.address) : t.wallet}</button>}<button type="button" className="who" onClick={() => setLang(lang === 'en' ? 'vi' : 'en')}>{lang === 'en' ? 'Tiếng Việt' : 'English'}</button></div></header>
    <main>{framed === 'asking' ? <p className="load" aria-busy="true">…</p> : framed ? <section className="page"><h1>{t.framed}</h1><div className="acts"><a className="go" href={location.href} target="_blank" rel="noreferrer">{t.framedGo}</a></div></section> : !net.core ? <section className="page"><h1>{t.closed}</h1></section> : valid ? <Net at={path.join('/')} t={t}><SafePage key={path[0]} {...{ t, lang, wallet, onWallet, host }} path={path} /></Net> : <Start {...{ t, lang, wallet, onWallet }} />}</main>
    <footer>{t.footer}</footer>
    <dialog ref={box} onClose={() => setPick(null)}><h2>{t.wallet}</h2>{pick?.length ? pick.map((w) => <button type="button" key={w.name} onClick={() => choose(w)}>{w.icon && <img src={w.icon} alt="" width="28" height="28" />}{w.name}</button>) : <p>{t.noWallet}</p>}{werr && <p className="oops" role="alert">{werr}</p>}<Btn quiet onClick={() => setPick(null)}>{t.cancel}</Btn></dialog>
  </div></MotionConfig>;
}
