// Small parts every screen of the app uses, and how it writes amounts, dates and links.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { renderSVG } from 'uqr';
import { formatUnits, zeroAddress } from 'viem';
import { packLink } from '../../core/link.js';
import { ServiceDown } from '../../core/safe-service.js';
import { NetworkError, short } from '../chain.js';
import { numbers } from '../weave.js';
import { EXPLORER, feesHere, tokenAt } from './net.js';
import { purse } from './purse.js';

export const go = (...p) => { location.hash = `/${p.join('/')}`; };
export const link = (...p) => `${location.origin}${location.pathname}${location.search}#/${p.join('/')}`;
export const b64u = { to: (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o, (_, v) => (typeof v === 'bigint' ? v.toString() : v))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), from: (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))) };
/** Carries the whole transaction, so it opens even when Safe's service is down. Nothing in it is trusted. */
export const packed = ({ tx, signatures = [], chain }) => packLink({ tx, signatures: signatures.map((x) => x.signature), chain });
export const txLink = (safe, item) => link(safe.address, 'tx', item.hash, packed(item));

/** Every digit, because people compare amounts here. Nothing is rounded. */
export const digits = (amount, decimals) => { const [whole, part] = formatUnits(amount, decimals).split('.'); return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (part ? `.${part}` : ''); };
/** A token that is not on our list never stands there with only the name it gave itself. */
export const nameOf = (t) => (t.unlisted && !t.symbol.startsWith('token ') ? `${t.symbol} (${short(t.address)})` : t.symbol);
export const money = (amount, t) => `${digits(amount, t.decimals)} ${nameOf(t)}`;
/** For a balance in passing: at most six decimals, cut and not rounded up. */
export const about = (amount, t) => { const cut = t.decimals > 6 ? 10n ** BigInt(t.decimals - 6) : 1n, n = (amount / cut) * cut; return n === 0n && amount > 0n ? `under 0.000001 ${nameOf(t)}` : money(n, t); };
/** For a sentence: the year only when it is not this one. */
export const dayIn = (s) => { const d = new Date(s * 1000); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }); };
/** `zone` for a page that people in other places read too: the hour alone would mean another moment there. */
export const when = (s, zone) => new Date(s * 1000).toLocaleString('en-US', zone ? { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' } : { dateStyle: 'medium', timeStyle: 'short' });
/** X Layer's fee, which is so small that it needs many digits. */
export const feeIn = (n) => Number(formatUnits(n, 18)).toLocaleString('en-US', { maximumFractionDigits: 8 });
export const dayName = (d) => new Date(Number(d) * 864e5).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
export const OKB = { symbol: 'OKB', decimals: 18, address: null };
export const tokenOf = (a) => (a === zeroAddress ? OKB : tokenAt(a) || { symbol: short(a), decimals: 0, address: a, strange: true });
/** Sums of what a transaction pays out, one per token. By address: two tokens can have the same name. */
export function sums(actions) { const m = new Map(); for (const a of actions) if (a.kind === 'send') m.set(a.token.address, { t: a.token, n: (m.get(a.token.address)?.n || 0n) + a.amount }); return [...m.values()]; }
export const totals = (actions) => sums(actions).map((x) => money(x.n, x.t));
/** The lines of a Safe's orders are drawn from its own approval key, as read from X Layer. */
const drawn = new Map();
export const linesOf = (safe) => { const key = safe?.on && safe.policy?.phones[0].publicKey; if (!key) return null; if (!drawn.has(key)) drawn.set(key, numbers(key)); return drawn.get(key); };

export const say = (t, e) => t.err[e?.reason] || t.err[e?.message] || (e instanceof ServiceDown ? t.err.service : e instanceof NetworkError ? t.net : e?.code === -32002 ? t.err.pending : e?.code === 4100 ? t.err.unseen : e?.code === 4001 || e?.name === 'NotAllowedError' ? t.err.user : /insufficient funds/i.test(e?.message || '') ? t.err['needs wallet'] : /24 words|checksum|wordlist|mnemonic/i.test(e?.message || '') ? t.err.words : t.err.other);
/** One action at a time, with its progress and its failure in plain words. */
export function useTask(t) {
  const [s, set] = useState({ stage: '', error: '' }), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const run = useCallback(async (fn, first = 'signing') => {
    set({ stage: first, error: '' });
    try { const r = await fn((stage) => alive.current && set({ stage, error: '' })); if (alive.current) set({ stage: '', error: '' }); return r ?? true; } catch (e) { console.warn(e); if (alive.current) set({ stage: '', error: say(t, e), fee: e.message === 'needs wallet' || /insufficient funds/i.test(e?.message || '') }); return null; }
  }, [t]);
  return { ...s, busy: !!s.stage, run };
}
/**
 * Asks again and again while the page is visible. `pace(idle, age)` is the pause before the next time, 0 to stop: see core/pace.js.
 * `later`: the first answer is there already. A stopped one goes on as soon as somebody touches the page or comes back to it.
 */
export function useBeat(job, pace, on = true, later = false) {
  const now = useRef(null); now.current = { job, pace };
  useEffect(() => {
    if (!on) return;
    let live = true, timer = 0, busy = false, failed = false, born = Date.now(), seen = born;
    const plan = () => { clearTimeout(timer); timer = 0; const ms = now.current.pace(Date.now() - seen, Date.now() - born); if (live && !document.hidden && ms) timer = setTimeout(beat, failed ? Math.max(ms, 5000) : ms); }; // a server that refuses is not asked again each second
    const beat = async () => { if (busy || !live || document.hidden) return; clearTimeout(timer); timer = 0; busy = true; try { await now.current.job(); failed = false; } catch { failed = true; } busy = false; plan(); };
    const touch = () => { seen = Date.now(); if (!timer && !busy) { born = seen; beat(); } }, back = () => { if (document.hidden) { clearTimeout(timer); timer = 0; } else touch(); };
    const acts = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'focus'];
    acts.forEach((e) => window.addEventListener(e, touch, { passive: true })); document.addEventListener('visibilitychange', back);
    if (later) plan(); else beat();
    return () => { live = false; clearTimeout(timer); acts.forEach((e) => window.removeEventListener(e, touch)); document.removeEventListener('visibilitychange', back); };
  }, [on]);
}
/** What a screen reader says when something changed by itself. It is always there, or its first words would be missed. */
export const Said = ({ children }) => <p className="said" role="status" aria-live="polite">{children}</p>;
export const Status = ({ t, task }) => <div className="status" aria-live="polite">{task.stage && <p className="work"><i />{t.stage[task.stage]}</p>}{task.error && <p className="oops" role="alert">{task.error}</p>}{task.fee && <Fees t={t} />}</div>;
export const Btn = ({ quiet, second, busy, ...p }) => <button type="button" className={quiet ? 'quiet' : second ? 'go second' : 'go'} disabled={busy} {...p} />;
export function CopyBtn({ t, value, label, ...p }) { const [ok, setOk] = useState(false), [by, setBy] = useState(false); return <><Btn {...p} onClick={async () => { try { await navigator.clipboard.writeText(value); setBy(false); setOk(true); setTimeout(() => setOk(false), 2000); } catch { setBy(true); } }}>{ok ? t.copied : label}</Btn>{by && <label className="byhand">{t.copyBy}<input readOnly value={value} autoFocus onFocus={(e) => e.target.select()} /></label>}</>; }
export const Qr = ({ value, label }) => { const svg = useMemo(() => { try { return renderSVG(value, { border: 2, ecc: 'L' }); } catch { return ''; } }, [value]); return svg ? <div className="qr" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} /> : null; };

/** @param qr what the code shows, when the link itself is too long for one. '' for none  @param big the code is what this screen is for */
/** A longer link makes a code too fine for a phone's camera. */
export const CODE = 900;
export const Hand = ({ t, url, qr = url, note, big, h }) => <div className={`hand ${big ? 'big' : ''}`}>{qr && qr.length < CODE && <Qr value={qr} label={t.qrLink} />}<div>{h && <h2>{h}</h2>}<p>{note}</p>{url.length > 3500 && <p className="fine">{t.longLink}</p>}<div className="acts"><CopyBtn second t={t} value={url} label={t.copy} />{navigator.share && <Btn quiet onClick={() => navigator.share({ url }).catch(() => {})}>{t.share}</Btn>}</div></div></div>;
/** An address someone should send money to: whole, with a code to scan. */
export const Address = ({ t, value, note }) => <div className="hand"><Qr value={value} label={t.qrAddress} /><div><p>{note}</p><code className="whole">{value}</code><div className="acts"><CopyBtn second t={t} value={value} label={t.copyAddress} /><a className="quiet" href={`${EXPLORER}address/${value}`} target="_blank" rel="noreferrer">{t.explorer}</a></div></div></div>;

/** This device's own small balance for X Layer's fee. */
const FEE_LOW = 30000000000000n;
export function Fees({ t, pair }) {
  const [have, setHave] = useState(null), me = useMemo(() => { try { return purse().address; } catch { return null; } }, []);
  useEffect(() => { let on = true; const look = () => !document.hidden && feesHere().then((b) => on && setHave(b)).catch(() => {}), i = setInterval(look, 5000); look(); return () => { on = false; clearInterval(i); }; }, []);
  if (!me) return null;
  return <div className="hand fees"><Qr value={me} label={t.qrAddress} /><div>
    <p>{have === null ? t.fees.look : have < FEE_LOW ? t.fees.low(pair) : t.fees.ready}</p><code>{me}</code>{have !== null && <p>{t.fees.have(Number(formatUnits(have, 18)).toFixed(6))}</p>}<p className="fine">{t.fees.d}</p>
    <div className="acts"><CopyBtn second t={t} value={me} label={t.fees.copy} /></div></div></div>;
}
/** Leaving some screens would lose something. While `why` is set, turning to another page asks first. */
export const hold = { why: '' };
/** After a new screen: its title becomes the tab's name, and gets the focus when the button that led here is gone. A screen reader then starts there. */
let turn = 0, waits = 0, name = '';
const entitle = () => { if (name) document.title = `${waits ? `(${waits}) ` : ''}${name} · Countersign`; };
/** How many payments wait for the person at this screen. It stands in front of the tab's name, where it is seen from another tab. */
export const countWaiting = (n) => { if (n !== waits) { waits = n; entitle(); } };
export function atTitle(focus = true) {
  const mine = ++turn, end = Date.now() + 8000, look = () => {
    if (mine !== turn) return;
    const h = document.querySelector(document.querySelector('.app .page') ? '.app .page h1, .app .page .po h2' : '.app main h1');
    if (!h) return void (Date.now() < end && setTimeout(look, 120));
    const tab = document.querySelector('.tabs [aria-current]');
    name = tab ? tab.textContent : h.textContent; entitle();
    if (focus && (!document.activeElement || document.activeElement === document.body)) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  };
  setTimeout(look, 0);
}
export const coarse = () => matchMedia('(pointer: coarse)').matches;
/** No wallet in this browser. On a phone the way on is the wallet's own browser, so the page can be opened there or its link copied. */
export function NoWallet({ t, url = location.href }) {
  const okx = `https://web3.okx.com/download?deeplink=${encodeURIComponent(`okx://wallet/dapp/url?dappUrl=${encodeURIComponent(url)}`)}`;
  return <><p>{coarse() ? t.noWalletPhone : t.noWallet}</p><div className="acts">{coarse() && <a className="go" href={okx} target="_blank" rel="noreferrer">{t.inOkx}</a>}<CopyBtn second t={t} value={url} label={t.copy} /></div></>;
}
/** Collects what is needed to use a key: nothing for a passkey, a passphrase, or the 24 words. */
export function Unlock({ t, kind, busy, onOk, onCancel, onPaper, note }) {
  const [v, setV] = useState('');
  return <form className="unlock" onSubmit={(e) => { e.preventDefault(); const x = v; setV(''); onOk(x); }}><label htmlFor="u">{kind === 'paper' ? t.unlock.paper : t.unlock.phrase}</label>
    {kind === 'paper' ? <>{note && <p>{note}</p>}<p className="fine">{t.unlock.paperD}</p><textarea id="u" rows="4" value={v} onChange={(e) => setV(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck="false" autoFocus /></> : <input id="u" type="password" value={v} onChange={(e) => setV(e.target.value)} autoComplete="off" autoFocus />}
    <div className="acts"><button className="go" disabled={busy || !v.trim()}>{t.unlock.ok}</button><Btn quiet busy={busy} onClick={onCancel}>{t.cancel}</Btn>{onPaper && <Btn quiet busy={busy} onClick={() => { setV(''); onPaper(); }}>{t.tx.paper}</Btn>}</div></form>;
}
