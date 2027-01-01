// Small parts every screen of the app uses, and how it writes amounts, dates and links.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { renderSVG } from 'uqr';
import { formatUnits, zeroAddress } from 'viem';
import { ServiceDown } from '../../core/safe-service.js';
import { NetworkError, short } from '../chain.js';
import { numbers } from '../weave.js';
import { EXPLORER, feesHere, tokenAt } from './net.js';
import { purse } from './purse.js';

export const go = (...p) => { location.hash = `/${p.join('/')}`; };
export const link = (...p) => `${location.origin}${location.pathname}${location.search}#/${p.join('/')}`;
export const b64u = { to: (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o, (_, v) => (typeof v === 'bigint' ? v.toString() : v))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), from: (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))) };
/** Carries the whole transaction, so it opens even when Safe's service is down. Nothing in it is trusted. */
export const txLink = (safe, item) => link(safe.address, 'tx', item.hash, b64u.to({ ...item.tx, safe: safe.address, safeTxHash: item.hash, confirmations: item.signatures.map(({ signature }) => ({ signature })) }));

/** Every digit, because people compare amounts here. Nothing is rounded. */
export const digits = (amount, decimals) => { const [whole, part] = formatUnits(amount, decimals).split('.'); return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (part ? `.${part}` : ''); };
/** A token that is not on our list never stands there with only the name it gave itself. */
export const nameOf = (t) => (t.unlisted && !t.symbol.startsWith('token ') ? `${t.symbol} (${short(t.address)})` : t.symbol);
export const money = (amount, t) => `${digits(amount, t.decimals)} ${nameOf(t)}`;
/** For a balance in passing: at most six decimals, cut and not rounded up. */
export const about = (amount, t) => { const cut = t.decimals > 6 ? 10n ** BigInt(t.decimals - 6) : 1n, n = (amount / cut) * cut; return n === 0n && amount > 0n ? `under 0.000001 ${nameOf(t)}` : money(n, t); };
export const when = (s) => new Date(s * 1000).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
export const dayName = (d) => new Date(Number(d) * 864e5).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
export const OKB = { symbol: 'OKB', decimals: 18, address: null };
export const tokenOf = (a) => (a === zeroAddress ? OKB : tokenAt(a) || { symbol: short(a), decimals: 0, address: a, strange: true });
/** Sums of what a transaction pays out, one per token. By address: two tokens can have the same name. */
export function sums(actions) { const m = new Map(); for (const a of actions) if (a.kind === 'send') m.set(a.token.address, { t: a.token, n: (m.get(a.token.address)?.n || 0n) + a.amount }); return [...m.values()]; }
export const totals = (actions) => sums(actions).map((x) => money(x.n, x.t));
/** The lines of a Safe's orders are drawn from its own approval key, as read from X Layer. */
const drawn = new Map();
export const linesOf = (safe) => { const key = safe?.on && safe.policy?.phones[0].publicKey; if (!key) return null; if (!drawn.has(key)) drawn.set(key, numbers(key)); return drawn.get(key); };

export const say = (t, e) => t.err[e?.reason] || t.err[e?.message] || (e instanceof ServiceDown ? t.err.service : e instanceof NetworkError ? t.net : e?.code === 4001 || e?.name === 'NotAllowedError' ? t.err.user : /insufficient funds/i.test(e?.message || '') ? t.err['needs wallet'] : /24 words|checksum|wordlist|mnemonic/i.test(e?.message || '') ? t.err.words : t.err.other);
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
export const Status = ({ t, task }) => <div className="status" aria-live="polite">{task.stage && <p className="work"><i />{t.stage[task.stage]}</p>}{task.error && <p className="oops" role="alert">{task.error}</p>}{task.fee && <Fees t={t} />}</div>;
export const Btn = ({ quiet, second, busy, ...p }) => <button type="button" className={quiet ? 'quiet' : second ? 'go second' : 'go'} disabled={busy} {...p} />;
export function CopyBtn({ t, value, label, ...p }) { const [ok, setOk] = useState(false); return <Btn {...p} onClick={async () => { await navigator.clipboard.writeText(value).catch(() => {}); setOk(true); setTimeout(() => setOk(false), 2000); }}>{ok ? t.copied : label}</Btn>; }
export const Qr = ({ value, label }) => { const svg = useMemo(() => { try { return renderSVG(value, { border: 2, ecc: 'L' }); } catch { return ''; } }, [value]); return svg ? <div className="qr" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} /> : null; };

/** @param qr what the code shows, when the link itself is too long for one */
export const Hand = ({ t, url, qr = url, note }) => <div className="hand">{qr.length < 900 && <Qr value={qr} label={t.qrLink} />}<div><p>{note}</p>{url.length > 3500 && <p className="fine">{t.longLink}</p>}<div className="acts"><CopyBtn second t={t} value={url} label={t.copy} />{navigator.share && <Btn quiet onClick={() => navigator.share({ url }).catch(() => {})}>{t.share}</Btn>}</div></div></div>;
/** An address someone should send money to: whole, with a code to scan. */
export const Address = ({ t, value, note }) => <div className="hand"><Qr value={value} label={t.qrAddress} /><div><p>{note}</p><code className="whole">{value}</code><div className="acts"><CopyBtn second t={t} value={value} label={t.copyAddress} /><a className="quiet" href={`${EXPLORER}address/${value}`} target="_blank" rel="noreferrer">{t.explorer}</a></div></div></div>;

/** This device's own small balance for X Layer's fee. */
const FEE_LOW = 30000000000000n;
export function Fees({ t }) {
  const [have, setHave] = useState(null), me = useMemo(() => { try { return purse().address; } catch { return null; } }, []);
  useEffect(() => { let on = true; const look = () => !document.hidden && feesHere().then((b) => on && setHave(b)).catch(() => {}), i = setInterval(look, 5000); look(); return () => { on = false; clearInterval(i); }; }, []);
  if (!me) return null;
  return <div className="hand fees"><Qr value={me} label={t.qrAddress} /><div>
    <p>{have === null ? t.fees.look : have < FEE_LOW ? t.fees.low : t.fees.ready}</p><code>{me}</code>{have !== null && <p>{t.fees.have(Number(formatUnits(have, 18)).toFixed(6))}</p>}<p className="fine">{t.fees.d}</p>
    <div className="acts"><CopyBtn second t={t} value={me} label={t.fees.copy} /></div></div></div>;
}
/** Leaving some screens would lose something. While `why` is set, turning to another page asks first. */
export const hold = { why: '' };
/** After a new screen: its title becomes the tab's name, and gets the focus when the button that led here is gone. A screen reader then starts there. */
let turn = 0;
export function atTitle() {
  const mine = ++turn, end = Date.now() + 8000, look = () => {
    if (mine !== turn) return;
    const h = document.querySelector(document.querySelector('.app .page') ? '.app .page h1' : '.app main h1');
    if (!h) return void (Date.now() < end && setTimeout(look, 120));
    const tab = document.querySelector('.tabs [aria-current]');
    document.title = `${tab ? tab.textContent : h.textContent} · Countersign`;
    if (!document.activeElement || document.activeElement === document.body) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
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
export function Unlock({ t, kind, busy, onOk, onCancel }) {
  const [v, setV] = useState('');
  return <form className="unlock" onSubmit={(e) => { e.preventDefault(); const x = v; setV(''); onOk(x); }}><label htmlFor="u">{kind === 'paper' ? t.unlock.paper : t.unlock.phrase}</label>
    {kind === 'paper' ? <><p className="fine">{t.unlock.paperD}</p><textarea id="u" rows="4" value={v} onChange={(e) => setV(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck="false" autoFocus /></> : <input id="u" type="password" value={v} onChange={(e) => setV(e.target.value)} autoComplete="off" autoFocus />}
    <div className="acts"><button className="go" disabled={busy || !v.trim()}>{t.unlock.ok}</button><Btn quiet busy={busy} onClick={onCancel}>{t.cancel}</Btn></div></form>;
}
