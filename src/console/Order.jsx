// A payment as a paper order: what it does, who signed, and the line that waits for the countersignature. The same sheet as on
// the front page, with the lines of this Safe's own key. Everything on it was worked out on this device.
import { useEffect, useState } from 'react';
import { zeroAddress } from 'viem';
import { motion } from 'motion/react';
import { WORDS } from '../../core/paper.js';
import { isControl, isStop } from '../../core/decode.js';
import * as C from '../../core/countersign.js';
import { isPair } from '../../core/pair.js';
import { differences } from '../../core/payees.js';
import { short } from '../chain.js';
import { Field } from '../guard.jsx';
import { Cross, Sign } from '../parts.jsx';
import { payeeRule } from './actions.js';
import { asking, joining } from './drafts.js';
import { loadPolicy } from './net.js';
import { dayIn, dayName, digits, linesOf, money, nameOf, sums, tokenOf } from './ui.jsx';
import { keyFor } from './vault.js';

const same = (a, b) => JSON.stringify(a, (_, v) => (typeof v === 'bigint' ? String(v) : v)) === JSON.stringify(b, (_, v) => (typeof v === 'bigint' ? String(v) : v));
/** A new key set: how many devices can approve with it, read from X Layer, and the words to compare. */
function KeySet({ t, a, safe, past }) {
  // A comparison counts for the change it was made for. Once that is in force, a later change is another matter.
  const [set, setSet] = useState(null), now = !past && safe.on ? safe.policy : null, compared = !past && [asking, joining].map((x) => x.of(safe.address)?.policy).find((x) => x && x !== safe.policy?.address), here = now && set && !!keyFor(safe.address, set), was = now && !!keyFor(safe.address, now);
  useEffect(() => { let on = true; loadPolicy(a.policy).then((p) => on && setSet(p), () => {}); return () => { on = false; }; }, [a.policy]);
  return <li className="ctl"><b>{t.act.keys}</b>{set && <strong>{t.act.keysN(set.threshold, set.phones.length)}</strong>}<code>{a.policy}</code><CheckWords policy={a.policy} /><span>{set?.phones.length > 1 ? (set.threshold > 1 ? t.act.keysBoth : t.act.keysTwo) : now?.phones.length > 1 ? t.act.keysOne : t.act.keysD}</span>
    {compared && (compared === a.policy ? <span>{t.act.keysSame}</span> : <strong className="oops">{t.act.keysOther}</strong>)}{now && set && now.address !== set.address && <span>{set.paper === now.paper ? t.act.paperSame : t.act.paperNew}{(was || here) && ` ${here ? t.act.keysHere : t.act.keysAway}`}</span>}</li>;
}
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
/** An address whose differing characters are marked. A screen reader hears the whole address. */
const Marked = ({ a, b }) => <code>{differences(a, b).map((x, i) => (x.diff ? <mark key={i}>{x.text}</mark> : x.text))}</code>;
/** Was the payee paid before? `who` is what actions.js found: null while it is looked up. */
export function Who({ t, who, safe }) {
  const w = t.who, list = who?.list || [], one = list.length === 1 ? list[0] : null, n = list.filter((x) => x.kind !== 'before').length, m = list.length;
  const line = !who ? w.look : who.unread || list.some((x) => x.kind === 'unknown') ? (one || who.one ? w.unknown : w.manyUnknown)
    : one ? (one.kind === 'before' ? w.before(one.times, one.least, one.at && dayIn(one.at)) : one.kind === 'first' ? w.first : w.absent(one.checked))
      : !n ? w.manyOld(m) : list.some((x) => x.kind === 'absent') ? w.manyAbsent(n, m, list.find((x) => x.kind === 'absent').checked) : w.manyNew(n, m);
  return <div className="po-who" data-clear role="status"><p>{line}</p>{one && safe.owners.includes(one.to) && <p>{w.owner}</p>}
    {list.flatMap((x) => x.alike.map(({ to, sure }) => <div key={x.to + to} className="alike"><p>{w.alike(x.kind === 'before', sure)}</p><span>{w.now}</span><Marked a={x.to} b={to} /><span>{w.was(sure)}</span><Marked a={to} b={x.to} /></div>))}</div>;
}
/** Every step of a transaction, in its own words. What changes who controls the Safe is marked. */
export function Actions({ t, list, safe, past, who }) {
  const sends = list.filter((a) => a.kind === 'send'), firstInstall = list.findIndex((a) => a.kind === 'install');
  let need = BigInt(safe.threshold), of = safe.owners.length;
  const fresh = (to) => { const x = who?.list?.length > 1 && who.list.find((y) => y.to === to); return x && (x.kind === 'first' ? t.who.isNew : x.kind === 'absent' ? t.who.isAbsent : ''); };
  return <ul className="actions">{list.map((a, i) => {
    const was = [need, of];
    if (a.kind === 'addOwner') of++; if (a.kind === 'removeOwner') of--; if (a.threshold !== undefined) need = a.threshold;
    if (a.kind === 'admin') return <Admin key={i} {...{ t, a, safe }} />;
    if (isStop(a)) return <li key={i}><b>{t.act.stop}</b>{a.kind === 'budget' ? <><strong>{nameOf(tokenOf(a.token))}</strong><code>{a.to}</code></> : a.inner && <Actions {...{ t, safe }} list={a.inner.actions} />}</li>;
    if (a.kind === 'keys') return <KeySet key={i} {...{ t, a, safe, past }} />;
    if (a.kind === 'swapOwner') return <li key={i} className="ctl"><b>{t.act.swapOwner}</b><code>{a.owner}</code><b>{t.act.by}</b><code>{a.newOwner}</code></li>;
    if (a.kind === 'pull') return <li key={i} className="ctl"><b>{t.act.pull}</b><strong>{money(a.amount, a.token)}</strong><span>{t.act.from}</span><code>{a.from}</code><span>{t.act.to}</span><code>{a.to}</code><Unlisted {...{ t }} token={a.token} /></li>;
    const amount = a.amount !== undefined && a.token ? money(a.amount, a.token) : '', at = a.to || a.spender || a.owner || a.module || a.guard || a.handler;
    if (a.kind === 'budget') return <li key={i} className="ctl"><b>{t.act.budget(t.period[a.period])}</b><strong>{money(a.cap, tokenOf(a.token))}</strong><code>{a.to}</code><span>{t.act.until} {dayName(a.lastDay)}</span>{!past && <Replaces {...{ t, safe }} token={a.token} to={a.to} />}<Unlisted {...{ t }} token={tokenOf(a.token)} />{tokenOf(a.token).strange && <span className="oops">{t.blocked.unknown}</span>}</li>;
    if (a.kind === 'order') return <li key={i} className="ctl"><b>{t.act.order(a.runs, t.period[a.period])}</b><span>{t.act.until} {dayName(a.lastDay)}</span>{a.inner && (same(a.inner.actions, sends) ? <span>{t.act.same}</span> : <Actions {...{ t, safe }} list={a.inner.actions} />)}{(!a.inner || a.inner.blocked) && <span className="oops">{t.blocked.unknown}</span>}</li>;
    if (a.kind === 'install') return i === firstInstall ? <li key={i} className="ctl"><b>{list.some((x) => x.kind === 'install' && x.part === 'setGuard') ? t.act.install : t.act.reconnect}</b></li> : null;
    if (a.kind === 'cancel') return <li key={i}><b>{list.length === 1 ? t.act.cancel : t.act.nothing}</b>{list.length === 1 && <span>{t.act.cancelD}</span>}</li>;
    const label = a.kind === 'allow' ? t.act.allow(a.unlimited) : a.kind === 'threshold' ? t.act.threshold(a.threshold) : t.act[a.kind];
    return <li key={i} className={isControl(a) ? 'ctl' : ''}><b>{label}</b>{amount && !a.unlimited && <strong>{amount}</strong>}{at && <code>{at}</code>}{a.kind === 'send' && fresh(a.to) && <span className="new">{fresh(a.to)}</span>}{a.token && <Unlisted {...{ t }} token={a.token} />}{a.threshold !== undefined && !past && (was[0] === need ? <span>{t.act.need(...was, need, of)}</span> : <strong>{t.act.need(...was, need, of)}</strong>)}</li>;
  })}</ul>;
}
/** One payee has one regular payment in each currency: a new one takes the place of the old one, and that is said before anybody agrees. */
export function Replaces({ t, safe, token, to }) {
  const [was, setWas] = useState(null);
  useEffect(() => { let on = true; setWas(null); if (safe.on) payeeRule(safe, token, to).then((r) => on && setWas(r), () => {}); return () => { on = false; }; }, [safe, token, to]);
  return was && <span className="oops">{t.rules.replaces(money(was[0], tokenOf(token || zeroAddress)), t.rules.per(t.period[C.PERIODS[was[4]]]))}</span>;
}
const titleFor = (t, what) => (what.actions.every((a) => a.kind === 'admin') ? t.po.asks : t.po.change);

/** @param stamp what was decided about it: '', 'approved' or 'refused'  @param end what became of it: 'paid', 'accepted', 'cancelled' or 'refused'  @param rule it fits a rule approved earlier
 * @param past its number has been used, so nothing is waited for any more  @param third is there a line for the countersignature?
 * @param names who signed it, for one that ran: a list, or null when that is not certain. Left out while it waits
 * @param seals how many approvals it has and needs: [1, 2] when one of two approvers has signed
 * @param who what is known about the payees, null while that is looked up, left out when it is not a question here
 */
export function Order({ t, safe, item, what, stamp, end, rule, past, who, names, third = safe.on, seals }) {
  const sends = what.actions.filter((a) => a.kind === 'send'), sum = sums(what.actions), signed = names || item.signatures, need = names === undefined ? safe.threshold : names?.length || 0, have = Math.min(signed.length, need), only = !what.blocked && sends.length === 1 ? sends[0] : null, one = what.actions.length === 1 ? only : null;
  const change = !what.blocked && !sum.length, no = stamp === 'refused';
  const payees = who !== undefined && <Who {...{ t, who, safe }} />;
  const [put, of] = seals || (stamp === 'approved' ? [1, 1] : [0, isPair(safe.policy) && !rule && !past ? 2 : 1]);
  const dry = stamp === 'approved' ? 0.65 : 0.25; // the stamp waits for the ink of the countersignature
  return (
    <div className="po" aria-label={t.pay.num(item.tx.nonce)}>
      <Field n={linesOf(safe)} />
      <div className="po-top"><h2 data-clear>{change ? titleFor(t, what) : t.po.title}</h2><span data-clear>{t.pay.num(item.tx.nonce)} · Safe {short(safe.address)}</span></div>
      {what.blocked ? <p className="po-bad" data-clear>{past ? t.rec.unclear : t.blocked[what.blocked]}</p> : sum.length > 0 && <div className="po-main">
        <div className="po-to" data-clear><small>{t.po.to}</small>{only ? <><strong>{short(only.to)}</strong><code>{only.to}</code>{one && payees}</> : <strong>{t.rules.list(sends.length)}</strong>}</div>
        <div className="po-amt" data-clear><small>{sum.length > 1 ? t.tx.total : t.po.amount}</small>{sum.map((x) => { const n = digits(x.n, x.t.decimals); return <strong key={x.t.address} className={n.length > 9 || sum.length > 1 ? 'long' : ''}>{n} <i>{nameOf(x.t)}</i></strong>; })}</div>
      </div>}
      {one?.token.unlisted && <p className="po-odd"><Unlisted {...{ t }} token={one.token} /></p>}
      {!what.blocked && !one && <Actions {...{ t, safe, past }} who={who} list={what.actions} />}{!what.blocked && !one && payees}
      <div className="po-lines">
        {need <= 4 && Array.from({ length: need }, (_, i) => <div key={i} className="po-line"><div className="ink">{i < have && <Sign i={i % 3} after={i * 0.2} />}</div><span data-clear>{i < have ? t.po.signed(short(signed[i].owner)) : t.po.key(i + 1)}</span></div>)}
        {third && Array.from({ length: no ? 1 : of }, (_, i) => <div key={`c${i}`} className={`po-line third ${no ? 'bad' : ''} ${of > 1 && !no ? 'half' : ''}`}><div className="ink"><Cross />{!no && i < put ? <Sign i={2 - i} ink="#5a1fe0" after={i * 0.2} /> : <em data-clear>{no ? t.pay.refused : rule ? t.po.none : past ? '' : t.pay.waiting}</em>}</div><span data-clear>{t.po.counter}{of > 1 && !no && ` ${i + 1}`}{!no && i < put && (of > 1 ? <><br />{t.po.valid}</> : ` · ${t.po.valid}`)}</span></div>)}
      </div>
      <p className="po-foot" data-clear>{names === undefined ? t.pay.owners(have, need) : names ? t.rec.signed(need) : t.rec.unsigned}</p>
      {end && <motion.div key={end} className={`stamp ${end} ${end === 'paid' && !third ? 'plain' : ''}`} initial={{ opacity: 0, scale: 1.8, rotate: -11 }} animate={{ opacity: 1, scale: [1.8, 0.94, 1], rotate: -4 }} transition={{ duration: 0.4, delay: dry, opacity: { duration: 0.12, delay: dry } }}>{t.po.stamp[end]}</motion.div>}
    </div>
  );
}
/** The same order in a list: number, amount, payee, and what it waits for. */
export function Slip({ t, safe, item, what, stamp, half }) {
  const sends = what.actions.filter((a) => a.kind === 'send'), sum = sums(what.actions), need = safe.threshold, have = Math.min(item.signatures.length, need), left = need - have;
  return <div className="slip-row">
    <div><strong>{what.blocked ? t.po.unclear : sum.length ? sum.map((x) => money(x.n, x.t)).join(' + ') : titleFor(t, what)}</strong><span>{sends.length === 1 ? <code>{short(sends[0].to)}</code> : sends.length > 1 ? t.rules.list(sends.length) : what.blocked ? t.blocked[what.blocked] : <Titles {...{ t, what }} />}</span></div>
    <div className="slip-state"><b className={stamp === 'refused' ? 'no' : stamp === 'approved' && !left ? 'yes' : ''}>{stamp ? t.pay[stamp] : half ? t.pay.half(half) : safe.on ? t.pay.waiting : left ? t.po.waitsOwners : t.pay.ready}</b><span>{t.pay.num(item.tx.nonce)} · {t.pay.owners(have, need)}</span></div>
  </div>;
}
const Titles = ({ t, what }) => { const a = what.actions.find((x) => x.kind !== 'install') || what.actions[0]; return what.actions.some((x) => x.kind === 'install') ? t.act.install : isStop(a) ? t.act.stop : a.kind === 'threshold' ? t.act.threshold(a.threshold) : a.kind === 'allow' ? t.act.allow(a.unlimited) : a.kind === 'budget' ? t.act.budget(t.period[a.period]) : a.kind === 'order' ? t.act.order(a.runs, t.period[a.period]) : a.kind === 'admin' ? t.act.admin[a.name] : t.act[a.kind]; };
