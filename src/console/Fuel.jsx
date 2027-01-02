// X Layer's fee, said before the work begins. Nobody should write down 24 words, sign, and only then learn that the wallet is empty.
import { useEffect, useState } from 'react';
import { PHONE_FEES, walletHolds } from './actions.js';
import { feesHere } from './net.js';
import { CopyBtn, Fees, OKB, about } from './ui.jsx';

/** Creating a Safe took 0.000023 to 0.000028 OKB on mainnet. The device's own small key keeps half as much again in reserve,
 * and a wallet wants to see twice the price before it sends. */
export const OPEN = 70_000_000_000_000n;
/** With the key on a phone, the wallet fills the phone's small key first and then pays for the opening. */
export const BY_PHONE = PHONE_FEES + OPEN;

/** What the connected wallet and this device hold, asked again every few seconds. Null while it is not known: then nothing is claimed. */
export function useFuel(wallet) {
  const [held, setHeld] = useState({}), me = wallet?.address || '';
  useEffect(() => {
    let on = true;
    const look = async () => {
      if (document.hidden) return;
      const [mine, here] = await Promise.all([me ? walletHolds(OKB, me).catch(() => null) : null, feesHere().catch(() => null)]);
      if (on) setHeld((was) => ({ of: me, mine: mine ?? (was.of === me ? was.mine : null), here: here ?? was.here ?? null }));
    }, i = setInterval(look, 5000);
    look(); return () => { on = false; clearInterval(i); };
  }, [me]);
  const mine = held.of === me ? held.mine ?? null : null, here = held.here ?? null;
  return { mine, here, pays: (need) => (here !== null && here >= need ? 'here' : mine !== null && mine >= need ? 'mine' : ''), short: (need) => here !== null && here < need && (me ? mine !== null && mine < need : true) };
}
/** One quiet line when there is enough. When there is not: what is missing, and where to send it. */
export function Fuel({ t, wallet, fuel, need = OPEN, cost, later, quiet }) {
  const f = t.fuel, who = fuel.pays(need), low = fuel.short(need);
  if (!low) return quiet ? null : <p className="fine fuel" role="status">{cost}{who && ` ${f[who](about(fuel[who], OKB))}`}</p>;
  if (!wallet) return <div className="fuel"><p className="note" role="status">{cost} {f.none}</p>{later ? null : <Fees t={t} />}</div>;
  return <div className="note fuel" role="status"><p>{cost} <b>{f.low(about(fuel.mine, OKB))}</b> {f.send}{later && ` ${later}`}</p><div className="acts"><CopyBtn second t={t} value={wallet.address} label={f.copy} /></div></div>;
}
