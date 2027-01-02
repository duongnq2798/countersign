// A second approver: one more device that can approve, made there and added with the paper key. Also the way back to one.
import { useEffect, useRef, useState } from 'react';
import { zeroAddress } from 'viem';
import { short } from '../chain.js';
import * as A from './actions.js';
import { asking, joining } from './drafts.js';
import { LockForm, OnIos, Steps } from './Create.jsx';
import { CheckWords } from './Order.jsx';
import { loadSafe } from './net.js';
import { takePurse } from './purse.js';
import { Btn, Hand, Status, atTitle, go, link, useTask } from './ui.jsx';
import { createKey, keyFor, readVault } from './vault.js';

const isCode = (k) => /^0x[0-9a-f]{64}$/i.test(k || '');
/** The 24 words and this device's own key, once, for a new key set. */
function Confirm({ t, safe, own, task, label, onOk }) {
  const [words, setWords] = useState(''), [phrase, setPhrase] = useState(''), locked = own.kind === 'phrase', n = words.trim() ? words.trim().split(/\s+/).length : 0;
  return <form className="unlock" onSubmit={(e) => { e.preventDefault(); onOk({ key: own, words, phrase }); }}>
    <label htmlFor="w24">{t.unlock.paper}</label><p className="fine">{t.second.paperD}</p><textarea id="w24" rows="4" value={words} onChange={(e) => setWords(e.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck="false" translate="no" /><p className="fine" role="status">{t.second.counted(n)}</p>
    {locked && <><label htmlFor="own">{t.second.phrase}</label><input id="own" type="password" value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" /></>}
    <div className="acts"><button className="go" disabled={task.busy || n !== 24 || (locked && !phrase)}>{label}</button></div></form>;
}
const Page = ({ t, at, names = t.second.steps, h, d, children }) => { useEffect(() => { window.scrollTo(0, 0); atTitle(); }, [h]); return <section className="page setup">{at !== undefined && <Steps names={names} at={at} />}<h1>{h}</h1>{d && <p className="lead">{d}</p>}{children}</section>; };
const Away = ({ t, safe }) => <Page t={t} h={t.second.away} d={t.second.awayD}><div className="acts"><Btn second onClick={() => go(safe.address, 'safety')}>{t.back}</Btn></div></Page>;

/** On a device that approves now. */
export function Second({ t, safe, wallet, onWallet }) {
  const own = keyFor(safe.address, safe.policy), task = useTask(t), [ask, setAsk] = useState(() => asking.of(safe.address)), [found, setFound] = useState(null), [sure, setSure] = useState(false), [no, setNo] = useState(false), [by, setBy] = useState(null), [slow, setSlow] = useState(false), [both, setBoth] = useState(() => !!ask?.both), now = useRef(safe); now.current = safe;
  const keep = (a) => { asking.keep(safe.address, a); setAsk(a); }, can = A.canAdd(safe.policy), paid = !!ask?.paid && !ask.policy;
  useEffect(() => { let on = true; A.whoPays(wallet, both).then((w) => on && setBy(w), () => {}); return () => { on = false; }; }, [wallet, task.busy, both]);
  // What is on the screen stays there: a later answer must not replace words that somebody is comparing.
  useEffect(() => {
    if (!paid || found || !can || !own) return;
    let on = true, next;
    const look = async () => { if (!document.hidden) try { const k = await A.findJoin(now.current, ask); if (!on) return; setSlow(false); if (k) return setFound(k); } catch (e) { console.warn(e); if (on) setSlow(true); } if (on) next = setTimeout(look, 3000); };
    look(); return () => { on = false; clearTimeout(next); };
  }, [paid, found, can, ask?.key]);
  if (!own) return <Away {...{ t, safe }} />;
  if (!can) return <Page t={t} h={safe.policy.phones.length > 1 ? t.second.two : t.second.cannot} d={safe.policy.phones.length > 1 ? t.second.twoD : t.second.cannotD}><div className="acts"><Btn onClick={() => go(safe.address, 'safety')}>{t.back}</Btn></div></Page>;
  const begin = () => task.run(async (st) => { const a = ask && !ask.policy && !no && !!ask.both === both ? ask : await A.askSecond(both); keep(a); await A.payJoin(a, wallet, st); keep({ ...a, paid: true }); setNo(false); setFound(null); setSure(false); }, 'checking');
  if (no) return <Page t={t} at={1} h={t.second.no} d={t.second.noD}><div className="acts"><Btn busy={task.busy} onClick={begin}>{t.byPhone.noGo}</Btn><Btn quiet onClick={() => setNo(false)}>{t.back}</Btn></div><Status t={t} task={task} /></Page>;
  if (found && sure) return <Page t={t} at={2} h={t.second.confirm} d={t.second.confirmD}>{found.need > 1 && <p className="note strong">{t.pair.confirm}</p>}<Confirm {...{ t, safe, own, task }} label={t.second.publish} onOk={(signer) => task.run(async (st) => { const policy = await A.publishBoth(safe, found, signer, wallet, st); keep({ policy }); go(safe.address, 'on', policy); })} /><Status t={t} task={task} /></Page>;
  if (found) return <Page t={t} at={1} h={t.byPhone.same} d={t.second.sameD}><CheckWords policy={found.policy} /><p className="note">{t.second.noWords}</p><div className="acts"><Btn onClick={() => setSure(true)}>{t.byPhone.yes}</Btn><Btn quiet onClick={() => setNo(true)}>{t.byPhone.no}</Btn></div></Page>;
  if (paid) return <Page t={t} at={0} h={t.second.scan} d={t.second.scanD}><Hand t={t} url={link('join', safe.address, ask.key, ...(ask.both ? ['2'] : []))} note={t.second.note} /><div className="status" aria-live="polite"><p className="work"><i />{slow ? t.byPhone.slow : t.second.wait}</p></div><div className="acts"><Btn quiet onClick={() => { keep(null); go(safe.address, 'safety'); }}>{t.cancel}</Btn></div></Page>;
  return <Page t={t} at={0} h={t.second.h} d={t.second.d}><fieldset className="choose"><legend>{t.pair.ask}</legend>{[false, true].map((v) => <label key={String(v)} className={v === both ? 'on' : ''}><input type="radio" name="need" checked={v === both} onChange={() => setBoth(v)} disabled={task.busy} /><span><b>{v ? t.pair.both : t.pair.either}</b><span>{v ? t.pair.bothD : t.pair.eitherD}</span></span></label>)}</fieldset>
    <ul className="plain">{(both ? t.pair.know : t.second.know).map((x) => <li key={x}>{x}</li>)}</ul>
    <div className="acts"><Btn busy={task.busy || by === null} onClick={by || wallet ? begin : onWallet}>{by === 'here' ? t.second.code : by === 'wallet' || wallet ? t.byPhone.payGo : t.wallet}</Btn></div><p className="fine">{by === 'here' ? t.second.fromHere(both) : t.second.fromWallet}</p><Status t={t} task={task} /></Page>;
}
/** Back to one: this device stays, the other one no longer counts once the owners have signed. */
export function Only({ t, safe, wallet }) {
  const own = keyFor(safe.address, safe.policy), task = useTask(t), [known, setKnown] = useState(null), on = (policy) => { asking.keep(safe.address, { policy }); go(safe.address, 'on', policy); };
  useEffect(() => { let live = true; if (own && safe.policy.phones.length > 1) A.onlyHere(safe, own).then((x) => live && setKnown(x), () => live && setKnown('')); return () => { live = false; }; }, [own?.publicKey, safe.policy.address]);
  if (!own) return <Away {...{ t, safe }} />;
  if (safe.policy.phones.length < 2) return <Page t={t} h={t.second.one}><div className="acts"><Btn onClick={() => go(safe.address, 'safety')}>{t.back}</Btn></div></Page>;
  return <Page t={t} h={t.second.only} d={t.second.onlyD}>{known === null ? <p className="load" aria-busy="true">…</p> : known ? <div className="acts"><Btn onClick={() => on(known)}>{t.second.onlyGo}</Btn></div> : <Confirm {...{ t, safe, own, task }} label={t.second.onlyGo} onOk={(signer) => task.run(async (st) => on(await A.publishOnly(safe, signer, wallet, st)))} />}<Status t={t} task={task} /></Page>;
}
/** On the new device. It reads the Safe's keys from X Layer itself and takes nothing from the link but the small purse for fees. */
export function Join({ t, wallet, address, code, pair }) {
  const [safe, setSafe] = useState(undefined), [err, setErr] = useState(false), [mine, setMine] = useState(() => { const m = joining.of(address); return m && isCode(code) && m.code !== code ? null : m; /* a new code asks for a new key */ }), [begun, setBegun] = useState(false), task = useTask(t), tried = useRef(false), made = useRef(null);
  useEffect(() => { let on = true; const look = () => !document.hidden && loadSafe(address).then((s) => { if (on) { setSafe(s); setErr(false); } }, () => on && setErr(true)), i = setInterval(look, 4000); look(); return () => { on = false; clearInterval(i); }; }, [address]);
  const keep = (m) => { joining.keep(address, m); setMine(m); }, post = () => task.run(async (st) => { await A.postJoin(mine, mine.code, st); keep({ ...mine, sent: true }); }, 'checking');
  useEffect(() => { if (mine && !mine.sent && !tried.current) { tried.current = true; post(); } }, [mine]);
  const at = safe?.policy?.address, counts = safe?.on && keyFor(address, safe.policy);
  if (counts) return <Page t={t} h={t.second.joined} d={t.second.joinedD}><div className="acts"><Btn onClick={() => { joining.keep(address, null); go(address); }}>{t.ready.go}</Btn></div></Page>;
  if (safe === undefined) return err ? <Page t={t} h={t.net} /> : <p className="load" aria-busy="true">…</p>;
  if (!safe?.on) return <Page t={t} h={t.second.bad} d={t.second.badD} />;
  if (mine && mine.was !== at) return <Page t={t} h={t.second.changed} d={t.second.changedD}><div className="acts"><Btn second onClick={() => { keep(null); setBegun(false); made.current = null; tried.current = false; }}>{t.byPhone.noGo}</Btn></div></Page>;
  if (mine && !mine.sent) return <Page t={t} names={t.second.joinSteps} at={1} h={t.second.send} d={t.phone.publishD}><div className="acts"><Btn busy={task.busy} onClick={post}>{t.retry}</Btn></div><Status t={t} task={task} /></Page>;
  if (mine) return <Page t={t} names={t.second.joinSteps} at={2} h={t.second.ready} d={t.second.readyD}><CheckWords policy={mine.policy} /><div className="status" aria-live="polite"><p className="work"><i />{t.second.owners}</p></div></Page>;
  if (!isCode(code)) return <Page t={t} h={t.second.bad} d={t.second.badD} />;
  if (asking.of(address)?.key === code) return <Page t={t} h={t.second.here} d={t.second.hereD}><Hand t={t} url={link('join', address, code, ...(pair ? ['2'] : []))} note={t.second.note} /></Page>;
  if (!A.canAdd(safe.policy)) return <Page t={t} h={safe.policy.phones.length > 1 ? t.second.two : t.second.cannot} d={safe.policy.phones.length > 1 ? t.second.twoJoin : t.second.cannotD} />;
  if (!begun) return <Page t={t} names={t.second.joinSteps} at={0} h={t.second.join} d={t.second.joinD}><dl className="facts"><div><dt>{t.second.safe}</dt><dd><code>{address}</code></dd></div></dl><p>{pair ? t.pair.join : t.pair.joinEither}</p><p>{t.second.noPaper}</p>{wallet && safe.owners.includes(wallet.address) && <p className="note strong">{t.second.nextTo}</p>}<OnIos t={t} /><div className="acts"><Btn onClick={() => setBegun(true)}>{t.second.joinGo}</Btn></div></Page>;
  // A second try, after a refusal by the network or the browser, uses the key that was made the first time.
  const finish = (kind, phrase) => task.run(async (st) => {
    takePurse(code);
    if (made.current?.kind !== kind) made.current = await createKey(address, kind === 'passkey' ? { kind, name: `Countersign ${short(address)}` } : { kind, phrase }, st);
    st(kind === 'passkey' ? 'again' : 'signing');
    keep({ ...await A.joinSafe(safe, made.current, phrase, pair), code });
  });
  return <Page t={t} names={t.second.joinSteps} at={0} h={t.setup.lockHere} d={t.setup.lockD}><LockForm t={t} task={task} onFinish={finish} onType={() => { made.current = null; }} note={t.second.phraseD} /><Status t={t} task={task} /></Page>;
}
/** What the Safety page says about the approval keys, and what can be changed there. */
export function Approvers({ t, safe, own, look }) {
  const left = asking.of(safe.address), list = safe.policy.phones, mine = readVault(safe.address);
  useEffect(() => { if (left?.policy === safe.policy.address) asking.keep(safe.address, null); }, [left?.policy, safe.policy.address]);
  return <><ul className="people keys">{list.map((p, i) => <li key={p.publicKey}><b>{list.length > 1 ? t.second.nth(i + 1) : t.second.sole}</b><span className={p.publicKey === own?.publicKey ? 'yes' : ''}>{p.account !== zeroAddress ? t.up.okx : mine.some((k) => k.publicKey === p.publicKey) ? t.second.thisOne : t.second.otherOne}</span></li>)}<li><b>{t.second.paper}</b><span>{t.second.paperIs}</span></li></ul>
    {list.length > 1 && <p>{safe.policy.threshold === 1 ? t.second.either : t.pair.need}</p>}
    {!look && left?.policy && left.policy !== safe.policy.address ? <div className="note"><p>{t.second.left}</p><div className="acts"><Btn onClick={() => go(safe.address, 'on', left.policy)}>{t.second.leftGo}</Btn><Btn quiet onClick={() => { asking.keep(safe.address, null); go(safe.address, 'second'); }}>{t.byPhone.noGo}</Btn></div></div>
      : !look && A.canAdd(safe.policy) ? <><p>{t.second.why}</p>{own ? <div className="acts"><Btn onClick={() => go(safe.address, 'second')}>{t.second.h}</Btn></div> : <p className="fine">{t.second.awayD}</p>}</>
        : !look && list.length > 1 && own?.kind !== 'okx' && own ? <div className="acts"><Btn quiet onClick={() => go(safe.address, 'only')}>{t.second.only}</Btn></div> : null}</>;
}
