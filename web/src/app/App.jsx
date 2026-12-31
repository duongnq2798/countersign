import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { renderSVG } from 'uqr';
import { formatUnits, getAddress, isAddress, zeroAddress } from 'viem';
import { WORDS } from '../../../core/paper.js';
import { isControl } from '../../../core/decode.js';
import * as C from '../../../core/countersign.js';
import { checkRecord } from '../../../core/safe-service.js';
import { NetworkError, short } from '../chain.js';
import { Pattern, SIGNS, Sign, Slide, Tick } from '../parts.jsx';
import * as A from './actions.js';
import { EXPLORER, Reverted, USDT0, loadOne, loadPending, loadPolicy, loadSafe, net, readMany, ruleHistory, safesOf } from './net.js';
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
const OKB = { symbol: 'OKB', decimals: 18 }, USDT = { symbol: 'USDT0', decimals: 6 };
const say = (t, e) => t.err[e?.reason] || t.err[e?.message] || (e instanceof NetworkError ? t.net : e?.code === 4001 || e?.name === 'NotAllowedError' ? t.err.user : /24 words|checksum|wordlist|mnemonic/i.test(e?.message || '') ? t.err.words : t.err.other);

/** One action at a time, with its progress and its failure in plain words. */
function useTask(t) {
  const [s, set] = useState({ stage: '', error: '' }), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const run = useCallback(async (fn, first = 'signing') => {
    set({ stage: first, error: '' });
    try { const r = await fn((stage) => alive.current && set({ stage, error: '' })); if (alive.current) set({ stage: '', error: '' }); return r ?? true; } catch (e) { console.warn(e); if (alive.current) set({ stage: '', error: say(t, e) }); return null; }
  }, [t]);
  return { ...s, busy: !!s.stage, run };
}
const Status = ({ t, task }) => <div className="status" aria-live="polite">{task.stage && <p className="work"><i />{t.stage[task.stage]}</p>}{task.error && <p className="oops" role="alert">{task.error}</p>}</div>;
const Btn = ({ quiet, busy, ...p }) => <button type="button" className={quiet ? 'quiet' : 'go'} disabled={busy} {...p} />;

function Hand({ t, url, note }) {
  const [ok, setOk] = useState(false), svg = useMemo(() => { try { return renderSVG(url, { border: 2, ecc: 'L' }); } catch { return ''; } }, [url]);
  return <div className="hand">{url.length < 900 && <div className="qr" role="img" aria-label="QR" dangerouslySetInnerHTML={{ __html: svg }} />}<div><p>{note}</p><div className="acts"><Btn onClick={async () => { await navigator.clipboard.writeText(url).catch(() => {}); setOk(true); setTimeout(() => setOk(false), 2000); }}>{ok ? t.copied : t.copy}</Btn>{navigator.share && <Btn quiet onClick={() => navigator.share({ url }).catch(() => {})}>{t.share}</Btn>}</div></div></div>;
}

// ------------------------------------------------------------------------------------------------------- what a payment does
const same = (a, b) => JSON.stringify(a, (_, v) => (typeof v === 'bigint' ? String(v) : v)) === JSON.stringify(b, (_, v) => (typeof v === 'bigint' ? String(v) : v));
function Actions({ t, lang, list }) {
  const sends = list.filter((a) => a.kind === 'send');
  return <ul className="actions">{list.map((a, i) => {
    const amount = a.amount !== undefined && a.token ? money(lang, a.amount, a.token) : '', who = a.to || a.spender || a.newOwner || a.owner || a.module || a.policy || a.guard || a.handler;
    if (a.kind === 'budget') return <li key={i} className="ctl"><b>{t.act.budget(t.period[a.period])}</b><strong>{money(lang, a.cap, a.token === zeroAddress ? OKB : a.token === USDT0 ? USDT : { symbol: short(a.token), decimals: 0 })}</strong><code>{a.to}</code><span>{t.act.until} {dayName(lang, a.lastDay)}</span></li>;
    if (a.kind === 'order') return <li key={i} className="ctl"><b>{t.act.order(a.runs, t.period[a.period])}</b><span>{t.act.until} {dayName(lang, a.lastDay)}</span>{a.inner && (same(a.inner.actions, sends) ? <span>{t.act.same}</span> : <Actions t={t} lang={lang} list={a.inner.actions} />)}{(!a.inner || a.inner.blocked) && <span className="oops">{t.blocked.unknown}</span>}</li>;
    if (a.kind === 'install') return a.part === 'setGuard' ? <li key={i} className="ctl"><b>{t.act.install}</b></li> : null;
    if (a.kind === 'cancel') return <li key={i}><b>{t.act.cancel}</b></li>;
    const label = a.kind === 'allow' ? t.act.allow(a.unlimited) : a.kind === 'threshold' ? t.act.threshold(a.threshold) : t.act[a.kind];
    return <li key={i} className={isControl(a) ? 'ctl' : ''}><b>{label}</b>{amount && !a.unlimited && <strong>{amount}</strong>}{who && <code>{who}</code>}</li>;
  })}</ul>;
}
const usable = (what) => !what.blocked && !what.actions.some((a) => a.kind === 'order' && (!a.inner || a.inner.blocked));
function totals(actions, lang) { const m = new Map(); for (const a of actions) if (a.kind === 'send') m.set(a.token.symbol, { t: a.token, n: (m.get(a.token.symbol)?.n || 0n) + a.amount }); return [...m.values()].map((x) => money(lang, x.n, x.t)); }

function Order({ t, lang, safe, item, what, stamp, compact }) {
  const sends = what.actions.filter((a) => a.kind === 'send'), sum = totals(what.actions, lang), need = safe.threshold, have = Math.min(item.signatures.length, need);
  return (
    <div className={`cheque ${compact ? 'compact' : ''}`}>
      <Pattern />
      <div className="c-top"><b>{t.pay.num(item.tx.nonce)}</b><span>Safe {short(safe.address)}</span></div>
      {what.blocked ? <p className="c-bad">{t.blocked[what.blocked]}</p> : sum.length ? <div className="c-sum"><strong>{sum.join(' + ')}</strong>{sends.length === 1 ? <code>{compact ? short(sends[0].to) : sends[0].to}</code> : <span>{t.rules.list(sends.length)}</span>}</div> : null}
      {!what.blocked && (!compact || !sum.length) && (sends.length !== 1 || what.actions.length > 1) && <Actions t={t} lang={lang} list={what.actions} />}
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

function Tx({ t, lang, safe, hash, packed, wallet, onWallet, refresh }) {
  const [item, setItem] = useState(undefined), [done, setDone] = useState(null), [ask, setAsk] = useState(null), [runs, setRuns] = useState(false), task = useTask(t), key = keyFor(safe.address, safe.policy);
  const load = useCallback(async () => {
    let r = null, failed = false;
    try { r = await loadOne(safe, hash); } catch { failed = true; }
    if (packed) try { const p = await checkRecord(safe.address, b64u.from(packed), safe.owners); if (p.hash === hash.toLowerCase() && (!r || p.signatures.length > r.signatures.length)) r = p; } catch { /* a damaged link is the same as no link */ }
    setItem(r || (failed ? 'down' : null));
  }, [safe, hash, packed]);
  useEffect(() => { load(); }, [load]);
  const real = item && item.hash ? item : null, d = useDecision(safe, real), what = useMemo(() => real && A.explain(safe, real.tx), [safe, real]);
  useEffect(() => { let on = true; setRuns(false); if (real) A.canRunNow(safe, real).then((x) => on && setRuns(x)); return () => { on = false; }; }, [safe, real, d]);
  if (item === undefined) return <p className="load" aria-busy="true">…</p>;
  const past = real && real.tx.nonce < safe.nonce;
  if (done) return <section className="page done"><Tick /><h1>{done.ran ? t.tx.done : done.no ? t.pay.refused : t.tx.recorded}</h1><p className="lead">{done.ran ? t.tx.doneD : done.no ? '' : t.tx.recordedD}</p>{done.free && <p>{t.tx.free}</p>}<div className="acts"><Btn onClick={() => go(safe.address)}>{t.tabs.pay}</Btn><a className="quiet" href={`${EXPLORER}tx/${done.hash}`} target="_blank" rel="noreferrer">{t.tx.view}</a></div></section>;
  if (!real || past) return <section className="page"><h1>{item === 'down' ? t.svc : t.tx.gone}</h1><div className="acts"><Btn onClick={() => go(safe.address)}>{t.tabs.pay}</Btn></div></section>;
  const ok = usable(what), stamp = stampOf(d), missing = safe.threshold - real.signatures.length, next = A.isNext(safe, real), mine = wallet && real.signatures.some((s) => s.owner === wallet.address), owner = wallet && safe.owners.includes(wallet.address);
  const finish = async (fn) => { const r = await task.run(fn); if (r) { setAsk(null); setDone(r); refresh(); } };
  const approve = (signer) => finish((st) => A.approve(safe, real, signer, wallet, st));
  const useKey = (then) => (key.kind === 'passkey' ? then({ by: 'phone', key }) : setAsk({ kind: 'phrase', then: (phrase) => then({ by: 'phone', key, phrase }) }));
  const needs = safe.on && stamp !== 'approved' && !runs, rule = (a) => a.kind === 'budget' || a.kind === 'order', warn = what.actions.some((a) => isControl(a) && a.kind !== 'install' && !rule(a)), standing = what.actions.some(rule);
  return <section className="page tx"><Order {...{ t, lang, safe, item: real, what, stamp }} />
    {warn && ok && <p className="note strong">{t.warn}</p>}{standing && ok && !warn && <p className="note">{t.warnRule}</p>}
    {ask ? <Unlock t={t} kind={ask.kind} busy={task.busy} onOk={ask.then} onCancel={() => setAsk(null)} /> : <>
      {ok && needs && <p>{missing > 0 ? t.tx.needOwners(missing) : next ? t.tx.thenRuns : t.pay.later(real.tx.nonce - 1n)}</p>}
      {ok && !needs && safe.on && runs && stamp !== 'approved' && <p>{t.tx.noPhone}</p>}
      {ok && needs && key && stamp !== 'refused' && <div className="slider"><Slide label={task.busy ? t.stage[task.stage] : t.tx.slide} tapLabel={t.tx.tap} disabled={task.busy} onDone={() => useKey(approve)} /></div>}
      {ok && needs && !key && <p className="note">{t.tx.noKey}</p>}
      <div className="acts">
        {ok && runs && <Btn busy={task.busy} onClick={() => finish(async (st) => ({ ...(await A.run(safe, real, wallet, st)), ran: true }))}>{t.tx.send}</Btn>}
        {ok && missing > 0 && !mine && (wallet ? owner && <Btn quiet={needs && !!key} busy={task.busy} onClick={async () => { if (await task.run(() => A.ownerSign(safe, real.tx, wallet, false), 'owner')) load(); }}>{t.tx.sign}</Btn> : <Btn quiet={needs && !!key} onClick={onWallet}>{t.tx.sign}</Btn>)}
        {ok && needs && <Btn quiet busy={task.busy} onClick={() => setAsk({ kind: 'paper', then: (words) => approve({ by: 'paper', words }) })}>{t.tx.paper}</Btn>}
        {needs && key && stamp !== 'refused' && <Btn quiet busy={task.busy} onClick={() => useKey((signer) => finish(async (st) => ({ ...(await A.refuse(safe, real.hash, signer, wallet, st)), no: true })))} title={t.tx.refuseD}>{t.tx.refuse}</Btn>}
      </div></>}
    <Status t={t} task={task} />
    {(needs && !key || missing > 0) && ok && <Hand t={t} url={txLink(safe, real).length < 900 ? txLink(safe, real) : link(safe.address, 'tx', real.hash)} note={needs && !key ? t.tx.askD : t.setup.sendOwner} />}
  </section>;
}

/** Signs a new Safe transaction as an owner and opens it, or hands the calls to Safe{Wallet} when running inside it. */
function Propose({ t, safe, calls, wallet, onWallet, host, nonce, label, busy }) {
  const task = useTask(t);
  const act = async () => {
    const hash = await task.run(async () => (host ? host.propose(calls) : A.ownerSign(safe, A.newTx(safe, calls, nonce), wallet, true)), 'owner');
    if (hash) go(safe.address, 'tx', hash);
  };
  return <><div className="acts"><Btn busy={busy || task.busy} onClick={wallet || host ? act : onWallet}>{label}</Btn></div><Status t={t} task={task} /></>;
}
const freeNonce = (safe, pend) => (pend?.items || []).reduce((n, i) => (i.tx.nonce >= n ? i.tx.nonce + 1n : n), safe.nonce);
const isoIn = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

function New({ t, lang, safe, ...p }) {
  const [token, setToken] = useState('USDT0'), [who, setWho] = useState(''), [rep, setRep] = useState(''), [until, setUntil] = useState(() => isoIn(365)), [now, setNow] = useState(true);
  const { rows, bad } = useMemo(() => A.readPayments(who, token), [who, token]), sum = rows.reduce((s, r) => s + r.amount, 0n), tok = token === 'OKB' ? OKB : USDT, over = sum > (token === 'OKB' ? safe.okb : safe.usdt), dup = new Set(rows.map((r) => r.to)).size !== rows.length;
  const valid = rows.length && !bad.length && !(over && (now || !rep)) && (!rep || until >= isoIn(0));
  const calls = useMemo(() => (valid ? [...(now || !rep ? A.paymentCalls(rows, token) : []), ...(rep ? [A.ruleCall(rows, token, rep, until)] : [])] : null), [valid, rows, token, rep, until, now]);
  return <section className="page make"><h1>{t.make.h}</h1>
    <fieldset className="seg"><legend>{t.make.token}</legend>{['USDT0', 'OKB'].map((x) => <button type="button" key={x} aria-pressed={token === x} onClick={() => setToken(x)}>{x}</button>)}</fieldset>
    <label htmlFor="who">{t.make.who}</label><p className="fine">{t.make.whoD}</p><textarea id="who" rows="5" value={who} onChange={(e) => setWho(e.target.value)} placeholder={'0x…, 250'} spellCheck="false" autoComplete="off" />
    {bad.length > 0 && <p className="oops" role="alert">{t.make.bad(bad)}</p>}{rows.length > 0 && !bad.length && <p className="sum">{t.make.sum(rows.length, money(lang, sum, tok))}</p>}{dup && <p className="note">{t.make.dup}</p>}{over && (now || !rep) && <p className="oops">{t.make.over}</p>}
    {safe.on && <><label htmlFor="rep">{t.make.repeat}</label><select id="rep" value={rep} onChange={(e) => setRep(e.target.value)}><option value="">{t.make.no}</option>{C.PERIODS.map((x) => <option key={x} value={x}>{t.rules.per(t.period[x])}</option>)}</select>
      {rep && <div className="two"><div><label htmlFor="until">{t.make.until}</label><input id="until" type="date" min={isoIn(0)} value={until} onChange={(e) => setUntil(e.target.value)} /></div><label className="tick-row"><input type="checkbox" checked={now} onChange={(e) => setNow(e.target.checked)} />{t.make.now}</label><p className="fine">{rows.length > 1 ? t.make.repeatMany : t.make.repeatOne}{now && ` ${t.make.extra}`}</p></div>}</>}
    <Propose {...{ t, safe, ...p }} calls={calls} nonce={freeNonce(safe, p.pend)} label={t.make.sign} busy={!calls} /></section>;
}

function Rules({ t, lang, safe, pend, ...p }) {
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
    <div className="rules">{list?.map(({ id, a, rule, left }) => { const tok = a.kind === 'budget' ? (a.token === zeroAddress ? OKB : USDT) : null, ended = today > Number(rule[3]) + 1, call = a.kind === 'order' ? a.call : null;
      return <article key={id}><div>{tok ? <><strong>{money(lang, rule[0], tok)}</strong> {t.rules.per(t.period[C.PERIODS[rule[4]]])}<code>{a.to}</code></> : <><strong>{totals(a.inner.actions, lang).join(' + ')}</strong> {t.rules.per(t.period[C.PERIODS[rule[4]]])}</>}<p className="fine">{[!tok && t.rules.list(a.inner.actions.length), ended ? t.rules.ended : tok ? t.rules.left(money(lang, left, tok)) : left > 0n ? '' : t.rules.used, `${t.act.until} ${dayName(lang, rule[3])}`].filter(Boolean).join(' · ')}</p></div>
        {!ended && left > 0n && !safe.exit.rulesFrozen && <Propose {...{ t, safe, ...p }} nonce={freeNonce(safe, pend)} calls={call ? [call] : A.paymentCalls([{ to: a.to, amount: left }], tok.symbol)} label={t.rules.payAgain} />}</article>; })}</div></section>;
}

const Words4 = ({ policy }) => <p className="four" translate="no">{C.fingerprint(policy, WORDS).map((w) => <span key={w}>{w}</span>)}</p>;
function Safety({ t, lang, safe, wallet, onWallet, sigs, pend, host, refresh }) {
  const task = useTask(t), [ask, setAsk] = useState(null), [open, setOpen] = useState(!!sigs), key = keyFor(safe.address, safe.policy), x = safe.exit;
  // All owners sign the same deadline. The first one sets it; when it has passed, they start again.
  const { list: signed, deadline } = useMemo(() => { try { const o = sigs && b64u.from(sigs); if (o && String(o.since) === String(x.since) && o.deadline > safe.now) return o; } catch { /* a damaged link starts afresh */ } return { list: [], deadline: safe.now + 6 * 86400 }; }, [sigs, x.since]);
  const object = (signer) => task.run((st) => A.veto(safe, signer, wallet, st)).then((r) => { if (r) { setAsk(null); refresh(); } });
  const mine = wallet && signed.some((s) => s.owner === wallet.address);
  return <section className="safety">
    {(x.live || x.contested) && <div className="alarm"><h2>{x.live ? (x.newPolicy === zeroAddress ? t.safety.alarm : t.safety.alarmKeys) : t.safety.veto + ' ' + when(lang, x.vetoEndsAt)}</h2><p>{x.live ? (x.usable ? t.safety.alarmNow(when(lang, x.endsAt)) : t.safety.alarmD(when(lang, x.readyAt))) : ''}</p>{x.contested && <p>{t.safety.vetoD(when(lang, x.vetoEndsAt))}</p>}
      {x.live && x.canVeto && (ask ? <Unlock t={t} kind={ask} busy={task.busy} onCancel={() => setAsk(null)} onOk={(v) => object(ask === 'paper' ? { by: 'paper', words: v } : { by: 'phone', key, phrase: v })} /> : <div className="acts">{key && <Btn busy={task.busy} onClick={() => (key.kind === 'passkey' ? object({ by: 'phone', key }) : setAsk('phrase'))}>{t.safety.object}</Btn>}<Btn quiet busy={task.busy} onClick={() => setAsk('paper')}>{t.tx.paper}</Btn></div>)}
      {x.usable && <Propose {...{ t, safe, wallet, onWallet, host }} nonce={safe.nonce} calls={x.newPolicy === zeroAddress ? [A.removeCalls(safe).at(-1)] : A.changeKeysCall(x.newPolicy)} label={t.safety.finish} />}</div>}
    {net.bot && <article><h2>{t.safety.alerts}</h2><p>{t.safety.alertsD}</p><div className="acts"><a className="go" href={`https://t.me/${net.bot}?start=${safe.address}_${lang}`} target="_blank" rel="noreferrer">{t.safety.alertsGo}</a></div></article>}
    <article><h2>{t.safety.keys}</h2>{safe.policy && <><p>{t.safety.phones(safe.policy.phones.length)}. {key ? t.safety.here : t.safety.nothere}</p><h3>{t.safety.words}</h3><Words4 policy={safe.policy.address} /></>}<div className="acts"><Btn onClick={() => go(safe.address, 'setup')}>{t.safety.change}</Btn></div></article>
    <article><h2>{t.safety.off}</h2><p>{t.safety.offD}</p><Propose {...{ t, safe, wallet, onWallet, host }} nonce={freeNonce(safe, pend)} calls={A.removeCalls(safe)} label={t.safety.off} /></article>
    {!x.live && <article><h2>{t.safety.lost}</h2><p>{t.safety.lostD(when(lang, x.earliest))}</p>{!open ? <div className="acts"><Btn quiet onClick={() => setOpen(true)}>{t.safety.exit}</Btn></div> : <><p>{t.safety.exitSig(Math.min(signed.length, safe.threshold), safe.threshold)}</p><div className="acts">
      {signed.length >= safe.threshold ? <Btn busy={task.busy} onClick={async () => { if (await task.run((st) => A.queueExit(safe, zeroAddress, deadline, signed, wallet, st), 'checking')) { go(safe.address, 'safety'); refresh(); } }}>{t.safety.exitGo}</Btn> : !mine && <Btn busy={task.busy} onClick={wallet ? async () => { const s = await task.run(() => A.signExit(safe, zeroAddress, deadline, wallet), 'owner'); if (s) go(safe.address, 'safety', b64u.to({ since: String(x.since), deadline, list: [...signed, s] })); } : onWallet}>{wallet ? t.tx.sign : t.wallet}</Btn>}</div>
      {signed.length > 0 && signed.length < safe.threshold && <Hand t={t} url={link(safe.address, 'safety', sigs)} note={t.safety.exitNext} />}</>}</article>}
    <Status t={t} task={task} /></section>;
}

// ------------------------------------------------------------------------------------------------------------------ setup
const shuffle = (a) => { const r = a.map((w, i) => ({ w, i })); for (let i = r.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; };
function Setup({ t, safe, wallet }) {
  const [step, setStep] = useState(0), [paper, setPaper] = useState(null), [pick, setPick] = useState([]), [miss, setMiss] = useState(false), [pass, setPass] = useState(false), [phrase, setPhrase] = useState(''), [byPhrase, setByPhrase] = useState(false), made = useRef(null), task = useTask(t);
  const words = useMemo(() => paper?.words.split(' ') || [], [paper]), chips = useMemo(() => shuffle(words), [words]), phone = matchMedia('(pointer: coarse)').matches, ios = /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
  useEffect(() => { canPasskey().then((x) => { setPass(x); setByPhrase(!x); }); }, []);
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
    {step === 3 && <><h1>{t.setup.lock}</h1><p className="lead">{t.setup.lockD}</p>{byPhrase ? <form onSubmit={(e) => { e.preventDefault(); finish('phrase'); }}><label htmlFor="ph">{t.setup.phraseL}</label><input id="ph" type="password" value={phrase} onChange={(e) => { setPhrase(e.target.value); if (made.current?.kind === 'phrase') made.current = null; }} autoComplete="new-password" minLength={12} /><p className="fine">{t.setup.phraseD}</p><div className="acts"><button className="go" disabled={task.busy || phrase.length < 12}>{t.setup.publish}</button>{pass && <Btn quiet busy={task.busy} onClick={() => setByPhrase(false)}>{t.setup.pass}</Btn>}</div></form> : <div className="acts"><Btn busy={task.busy} onClick={() => finish('passkey')}>{t.setup.pass}</Btn><Btn quiet busy={task.busy} onClick={() => setByPhrase(true)}>{t.setup.phrase}</Btn></div>}</>}
    <Status t={t} task={task} /></section>;
}
function TurnOn({ t, safe, policy, pend, ...p }) {
  const [ok, setOk] = useState(undefined);
  useEffect(() => { let on = true; loadPolicy(policy).then((x) => on && setOk(!!x && x.safe === safe.address), () => on && setOk(null)); return () => { on = false; }; }, [policy, safe.address]);
  const calls = useMemo(() => (safe.on ? A.changeKeysCall(policy) : A.installCalls(safe, policy)), [safe, policy]);
  if (ok === undefined) return <p className="load" aria-busy="true">…</p>;
  if (!ok) return <section className="page"><h1>{ok === null ? t.net : t.setup.cannot}</h1></section>;
  const save = () => { const u = URL.createObjectURL(new Blob([A.builderFile(calls, 'Countersign')], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = 'countersign-setup.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  return <section className="page"><h1>{t.setup.ready}</h1><p className="lead">{t.setup.readyD}</p><Words4 policy={policy} /><h2>{t.setup.install}</h2><p>{safe.on ? t.setup.change : t.setup.installD(safe.threshold)}</p>
    <Propose {...{ t, safe, ...p }} calls={calls} nonce={freeNonce(safe, pend)} label={t.setup.propose} /><Hand t={t} url={link(safe.address, 'on', policy)} note={t.setup.sendOwner} /><Btn quiet onClick={save}>{t.setup.file}</Btn></section>;
}

// ------------------------------------------------------------------------------------------------------------------ frame
function SafePage({ t, lang, path, wallet, onWallet, host }) {
  const [addr, tab = '', a1, a2] = path, [safe, setSafe] = useState(undefined), [err, setErr] = useState(false), [pend, setPend] = useState(null), [svcDown, setSvc] = useState(false);
  const refresh = useCallback(async () => {
    try { const s = await loadSafe(addr); setErr(false); setSafe(s); if (!s) return; try { const r = JSON.parse(localStorage.getItem('countersign/recent') || '[]'); localStorage.setItem('countersign/recent', JSON.stringify([s.address, ...r.filter((x) => x !== s.address)].slice(0, 5))); } catch { /* private window */ }
      try { setPend(await loadPending(s)); setSvc(false); } catch { setSvc(true); } } catch (e) { console.warn(e); setErr(true); }
  }, [addr]);
  // Polls gently, never while hidden, and not during setup, where new data could disturb what someone is copying.
  useEffect(() => { refresh(); }, [refresh, tab]);
  useEffect(() => { const id = setInterval(() => !document.hidden && tab !== 'setup' && refresh(), 15000); return () => clearInterval(id); }, [refresh, tab]);
  if (safe === null) return <section className="page"><h1>{t.start.not}</h1><div className="acts"><Btn onClick={() => go()}>{t.back}</Btn></div></section>;
  if (!safe) return err ? <section className="page"><h1>{t.net}</h1><div className="acts"><Btn onClick={refresh}>{t.retry}</Btn></div></section> : <p className="load" aria-busy="true">…</p>;
  const p = { t, lang, safe, wallet, onWallet, host, pend, refresh }, main = ['', 'rules', 'safety'].includes(tab);
  return <>
    <div className={`head ${safe.on ? 'on' : 'off'} ${main ? '' : 'slim'}`}><div><h1>{safe.on ? t.state.on : t.state.off}</h1><p>{safe.on ? t.state.onD : t.state.offD(safe.threshold)}</p>{safe.on && safe.level === 1 && <details><summary>{t.more}</summary><p>{t.state.partial}</p></details>}</div>
      <dl><dt><a href={`${EXPLORER}address/${safe.address}`} target="_blank" rel="noreferrer">{short(safe.address)}</a></dt><dd>{money(lang, safe.usdt ?? 0n, USDT)}</dd><dd>{money(lang, safe.okb ?? 0n, OKB)}</dd></dl>{!safe.on && tab !== 'setup' && tab !== 'on' && tab !== 'tx' && <Btn onClick={() => go(safe.address, 'setup')}>{t.state.turnOn}</Btn>}</div>
    {err && <p className="note">{t.net}</p>}
    {safe.exit.live && tab !== 'safety' && <button type="button" className="alarm slim" onClick={() => go(safe.address, 'safety')}>{safe.exit.newPolicy === zeroAddress ? t.safety.alarm : t.safety.alarmKeys}</button>}
    {main && safe.on ? <nav className="tabs">{[['', 'pay'], ['rules', 'rules'], ['safety', 'safety']].map(([h, k]) => <a key={k} href={`#/${safe.address}${h && `/${h}`}`} aria-current={tab === h ? 'page' : undefined}>{t.tabs[k]}</a>)}</nav> : !main && <a className="quiet backlink" href={`#/${safe.address}`}>{t.back}</a>}
    {tab === '' && <Payments {...p} svcDown={svcDown} />}{tab === 'new' && <New {...p} />}{tab === 'tx' && <Tx key={a1} {...p} hash={a1} packed={a2} />}{tab === 'rules' && safe.on && <Rules {...p} />}{tab === 'safety' && safe.on && <Safety {...p} sigs={a1} />}{tab === 'setup' && <Setup {...p} />}{tab === 'on' && isAddress(a1 || '') && <TurnOn {...p} policy={a1} />}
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
    <main>{framed === 'asking' ? <p className="load" aria-busy="true">…</p> : framed ? <section className="page"><h1>{t.framed}</h1><div className="acts"><a className="go" href={location.href} target="_blank" rel="noreferrer">{t.framedGo}</a></div></section> : !net.core ? <section className="page"><h1>{t.closed}</h1></section> : valid ? <SafePage key={path[0]} {...{ t, lang, wallet, onWallet, host }} path={path} /> : <Start {...{ t, lang, wallet, onWallet }} />}</main>
    <footer>{t.footer}</footer>
    <dialog ref={box} onClose={() => setPick(null)}><h2>{t.wallet}</h2>{pick?.length ? pick.map((w) => <button type="button" key={w.name} onClick={() => choose(w)}>{w.icon && <img src={w.icon} alt="" width="28" height="28" />}{w.name}</button>) : <p>{t.noWallet}</p>}{werr && <p className="oops" role="alert">{werr}</p>}<Btn quiet onClick={() => setPick(null)}>{t.cancel}</Btn></dialog>
  </div></MotionConfig>;
}
