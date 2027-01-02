// Putting money into the Safe. An owner does it from the connected wallet; anyone can send to the address from anywhere else.
import { useEffect, useState } from 'react';
import { isAddressEqual, parseUnits } from 'viem';
import * as A from './actions.js';
import { short } from '../chain.js';
import { USDT0, tokenAt } from './net.js';
import { Address, Btn, OKB, Status, about, money, nameOf, useTask } from './ui.jsx';

/** @param token the currency to send. Without it, the person chooses between OKB and USDT0. */
export function Fund({ t, safe, wallet, onWallet, host, token, refresh }) {
  const [pick, setPick] = useState(OKB), [v, setV] = useState(''), [have, setHave] = useState(null), [sent, setSent] = useState(''), [n, setN] = useState(0), task = useTask(t), cur = token || pick;
  // Only owners get the button, so that a link to a stranger's Safe never asks a visitor for money.
  const owner = wallet && safe.owners.some((o) => isAddressEqual(o, wallet.address)), typed = v.trim().replace(',', '.');
  const good = /^\d+(\.\d+)?$/.test(typed) && (typed.split('.')[1] || '').length <= cur.decimals, amount = good ? parseUnits(typed, cur.decimals) : 0n, vague = /^[1-9]\d{0,2}[.,]\d{3}$/.test(v.trim());
  useEffect(() => { let on = true; setHave(null); if (owner) A.walletHolds(cur, wallet.address).then((x) => on && setHave(x), () => {}); return () => { on = false; }; }, [owner, wallet, cur.address, n]);
  const send = async (e) => { e.preventDefault(); setSent(''); if (await task.run((st) => A.fund(safe, cur, amount, wallet, st), 'checking')) { setSent(money(amount, cur)); setV(''); setN(n + 1); refresh?.(); setTimeout(() => refresh?.(), 4000); } };
  return <section className="fund"><h2>{t.fund.h}</h2>
    {!token && !host && <fieldset className="seg"><legend>{t.make.token}</legend>{[OKB, tokenAt(USDT0)].map((x) => <button type="button" key={x.symbol} aria-pressed={cur.address === x.address} onClick={() => { setPick(x); setSent(''); }}>{nameOf(x)}</button>)}</fieldset>}
    {owner && !host ? <form onSubmit={send}><label htmlFor="put">{t.fund.amount(nameOf(cur))}</label>
      <div className="field"><input id="put" inputMode="decimal" value={v} onChange={(e) => { setV(e.target.value); setSent(''); }} placeholder="0.001" autoComplete="off" /><button disabled={task.busy || !amount || vague}>{t.fund.go}</button></div>
      {vague ? <p className="oops" role="alert">{t.fund.vague}</p> : <p className="fine">{v.trim() && !good ? t.fund.bad : amount > 0n ? t.fund.exact(money(amount, cur)) : have !== null ? t.fund.have(about(have, cur)) : ' '}</p>}
      <Status t={t} task={task} />{sent && <p className="good" role="status">{t.fund.done(sent)}</p>}</form>
      : !wallet && !host && onWallet && <div className="acts"><Btn onClick={onWallet}>{t.fund.connect}</Btn></div>}
    {wallet && !owner && !host && <p className="note">{t.fund.stranger(short(wallet.address), safe.owners.map(short))}</p>}
    <Address t={t} value={safe.address} note={owner && !host ? t.fund.or : t.fund.to(token ? nameOf(token) : t.fund.both)} /></section>;
}
