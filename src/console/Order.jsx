// A payment as a paper order: what it does, who signed, and the line that waits for the countersignature. The same sheet as on
// the front page, with the lines of this Safe's own key. Everything on it was worked out on this device.
import { motion } from 'motion/react';
import { WORDS } from '../../core/paper.js';
import { isControl, isStop } from '../../core/decode.js';
import * as C from '../../core/countersign.js';
import { short } from '../chain.js';
import { Field } from '../guard.jsx';
import { Cross, Sign } from '../parts.jsx';
import { dayName, digits, linesOf, money, nameOf, sums, tokenOf } from './ui.jsx';

const same = (a, b) => JSON.stringify(a, (_, v) => (typeof v === 'bigint' ? String(v) : v)) === JSON.stringify(b, (_, v) => (typeof v === 'bigint' ? String(v) : v));
export const CheckWords = ({ policy }) => <ol className="seven" translate="no">{C.fingerprint(policy, WORDS).map((w, i) => <li key={i}>{w}</li>)}</ol>;
const Unlisted = ({ t, token }) => token?.unlisted && <span className="odd">{t.act.unlisted} <code>{token.address}</code></span>;

/** A request to a contract: what it is asked, in full, and never what it will do. */
function Admin({ t, a, safe }) {
  const w = t.act.ask, at = (k, v) => v && <><span>{k}</span><code>{v}</code>{v === safe.address ? <span>{w.self}</span> : BigInt(v) === 0n && <span className="odd">{w.nobody}</span>}</>;
  return <li className="ctl"><b>{t.act.admin[a.name]}</b>{at(w.contract, a.contract)}{at(w.proxy, a.proxy)}{at(w.code, a.code)}
    {a.role && <><span>{w.role}</span>{a.roleName ? <strong>{a.roleName}</strong> : <span className="odd">{w.noName}</span>}<code>{a.role}</code></>}
    {a.token && <strong>{money(a.amount, a.token)}</strong>}{at(a.name === 'transferOwnership' ? w.owner : /admin$/i.test(a.name) ? w.admin : a.name === 'mint' ? w.mint : w.account, a.account)}<Unlisted {...{ t }} token={a.token} />
    <span>{w.fn}</span><code>{a.signature}</code></li>;
}
/** Every step of a transaction, in its own words. What changes who controls the Safe is marked. */
export function Actions({ t, list, safe }) {
  const sends = list.filter((a) => a.kind === 'send'), firstInstall = list.findIndex((a) => a.kind === 'install');
  let need = BigInt(safe.threshold), of = safe.owners.length;
  return <ul className="actions">{list.map((a, i) => {
    const was = [need, of];
    if (a.kind === 'addOwner') of++; if (a.kind === 'removeOwner') of--; if (a.threshold !== undefined) need = a.threshold;
    if (a.kind === 'admin') return <Admin key={i} {...{ t, a, safe }} />;
    if (isStop(a)) return <li key={i}><b>{t.act.stop}</b>{a.kind === 'budget' ? <><strong>{nameOf(tokenOf(a.token))}</strong><code>{a.to}</code></> : a.inner && <Actions {...{ t, safe }} list={a.inner.actions} />}</li>;
    if (a.kind === 'keys') return <li key={i} className="ctl"><b>{t.act.keys}</b><code>{a.policy}</code><CheckWords policy={a.policy} /><span>{t.act.keysD}</span></li>;
    if (a.kind === 'swapOwner') return <li key={i} className="ctl"><b>{t.act.swapOwner}</b><code>{a.owner}</code><b>{t.act.by}</b><code>{a.newOwner}</code></li>;
    if (a.kind === 'pull') return <li key={i} className="ctl"><b>{t.act.pull}</b><strong>{money(a.amount, a.token)}</strong><span>{t.act.from}</span><code>{a.from}</code><span>{t.act.to}</span><code>{a.to}</code><Unlisted {...{ t }} token={a.token} /></li>;
    const amount = a.amount !== undefined && a.token ? money(a.amount, a.token) : '', who = a.to || a.spender || a.owner || a.module || a.guard || a.handler;
    if (a.kind === 'budget') return <li key={i} className="ctl"><b>{t.act.budget(t.period[a.period])}</b><strong>{money(a.cap, tokenOf(a.token))}</strong><code>{a.to}</code><span>{t.act.until} {dayName(a.lastDay)}</span><Unlisted {...{ t }} token={tokenOf(a.token)} />{tokenOf(a.token).strange && <span className="oops">{t.blocked.unknown}</span>}</li>;
    if (a.kind === 'order') return <li key={i} className="ctl"><b>{t.act.order(a.runs, t.period[a.period])}</b><span>{t.act.until} {dayName(a.lastDay)}</span>{a.inner && (same(a.inner.actions, sends) ? <span>{t.act.same}</span> : <Actions {...{ t, safe }} list={a.inner.actions} />)}{(!a.inner || a.inner.blocked) && <span className="oops">{t.blocked.unknown}</span>}</li>;
    if (a.kind === 'install') return i === firstInstall ? <li key={i} className="ctl"><b>{list.some((x) => x.kind === 'install' && x.part === 'setGuard') ? t.act.install : t.act.reconnect}</b></li> : null;
    if (a.kind === 'cancel') return <li key={i}><b>{list.length === 1 ? t.act.cancel : t.act.nothing}</b>{list.length === 1 && <span>{t.act.cancelD}</span>}</li>;
    const label = a.kind === 'allow' ? t.act.allow(a.unlimited) : a.kind === 'threshold' ? t.act.threshold(a.threshold) : t.act[a.kind];
    return <li key={i} className={isControl(a) ? 'ctl' : ''}><b>{label}</b>{amount && !a.unlimited && <strong>{amount}</strong>}{who && <code>{who}</code>}{a.token && <Unlisted {...{ t }} token={a.token} />}{a.threshold !== undefined && (was[0] === need ? <span>{t.act.need(...was, need, of)}</span> : <strong>{t.act.need(...was, need, of)}</strong>)}</li>;
  })}</ul>;
}
const titleFor = (t, what) => (what.actions.every((a) => a.kind === 'admin') ? t.po.asks : t.po.change);
/** Can this be approved at all? Not when any part of it, or of a standing list inside it, is not understood. */
export const usable = (what) => !what.blocked && !what.actions.some((a) => (a.kind === 'order' && !isStop(a) && (!a.inner || a.inner.blocked)) || (a.kind === 'budget' && !isStop(a) && tokenOf(a.token).strange));

/** @param stamp what was decided about it: '', 'approved' or 'refused'  @param end what became of it: 'paid', 'accepted', 'cancelled' or 'refused'  @param rule it fits a rule approved earlier */
export function Order({ t, safe, item, what, stamp, end, rule }) {
  const sends = what.actions.filter((a) => a.kind === 'send'), sum = sums(what.actions), need = safe.threshold, have = Math.min(item.signatures.length, need), one = !what.blocked && what.actions.length === 1 && sends.length === 1 ? sends[0] : null;
  const change = !what.blocked && !sum.length, third = safe.on, no = stamp === 'refused';
  return (
    <div className="po" aria-label={t.pay.num(item.tx.nonce)}>
      <Field n={linesOf(safe)} />
      <div className="po-top"><h2 data-clear>{change ? titleFor(t, what) : t.po.title}</h2><span data-clear>{t.pay.num(item.tx.nonce)} · Safe {short(safe.address)}</span></div>
      {what.blocked ? <p className="po-bad" data-clear>{t.blocked[what.blocked]}</p> : sum.length > 0 && <div className="po-main">
        <div className="po-to" data-clear><small>{t.po.to}</small>{one ? <><strong>{short(one.to)}</strong><code>{one.to}</code></> : <strong>{t.rules.list(sends.length)}</strong>}</div>
        <div className="po-amt" data-clear><small>{sum.length > 1 ? t.tx.total : t.po.amount}</small>{sum.map((x) => { const n = digits(x.n, x.t.decimals); return <strong key={x.t.address} className={n.length > 9 || sum.length > 1 ? 'long' : ''}>{n} <i>{nameOf(x.t)}</i></strong>; })}</div>
      </div>}
      {one?.token.unlisted && <p className="po-odd"><Unlisted {...{ t }} token={one.token} /></p>}
      {!what.blocked && !one && <Actions {...{ t, safe }} list={what.actions} />}
      <div className="po-lines">
        {need <= 4 && Array.from({ length: need }, (_, i) => <div key={i} className="po-line"><div className="ink">{i < have && <Sign i={i % 3} after={i * 0.2} />}</div><span data-clear>{i < have ? t.po.signed(short(item.signatures[i].owner)) : t.po.key(i + 1)}</span></div>)}
        {third && <div className={`po-line third ${no ? 'bad' : ''}`}><div className="ink"><Cross />{stamp === 'approved' ? <Sign i={2} ink="#5a1fe0" /> : <em data-clear>{no ? t.pay.refused : rule ? t.po.none : t.pay.waiting}</em>}</div><span data-clear>{t.po.counter}{stamp === 'approved' && ` · ${t.po.valid}`}</span></div>}
      </div>
      <p className="po-foot" data-clear>{t.pay.owners(have, need)}</p>
      {end && <motion.div className={`stamp ${end}`} initial={{ opacity: 0, scale: 1.8, rotate: -11 }} animate={{ opacity: 1, scale: [1.8, 0.94, 1], rotate: -4 }} transition={{ duration: 0.4, delay: 0.25, opacity: { duration: 0.12, delay: 0.25 } }}>{t.po.stamp[end]}</motion.div>}
    </div>
  );
}
/** The same order in a list: number, amount, payee, and what it waits for. */
export function Slip({ t, safe, item, what, stamp }) {
  const sends = what.actions.filter((a) => a.kind === 'send'), sum = sums(what.actions), need = safe.threshold, have = Math.min(item.signatures.length, need), left = need - have;
  return <div className="slip-row">
    <div><strong>{what.blocked ? t.po.unclear : sum.length ? sum.map((x) => money(x.n, x.t)).join(' + ') : titleFor(t, what)}</strong><span>{sends.length === 1 ? <code>{short(sends[0].to)}</code> : sends.length > 1 ? t.rules.list(sends.length) : what.blocked ? t.blocked[what.blocked] : <Titles {...{ t, what }} />}</span></div>
    <div className="slip-state"><b className={stamp === 'refused' ? 'no' : stamp === 'approved' && !left ? 'yes' : ''}>{stamp ? t.pay[stamp] : safe.on ? t.pay.waiting : left ? t.po.waitsOwners : t.pay.ready}</b><span>{t.pay.num(item.tx.nonce)} · {t.pay.owners(have, need)}</span></div>
  </div>;
}
const Titles = ({ t, what }) => { const a = what.actions.find((x) => x.kind !== 'install') || what.actions[0]; return what.actions.some((x) => x.kind === 'install') ? t.act.install : isStop(a) ? t.act.stop : a.kind === 'threshold' ? t.act.threshold(a.threshold) : a.kind === 'allow' ? t.act.allow(a.unlimited) : a.kind === 'budget' ? t.act.budget(t.period[a.period]) : a.kind === 'order' ? t.act.order(a.runs, t.period[a.period]) : a.kind === 'admin' ? t.act.admin[a.name] : t.act[a.kind]; };
