// The dialog that connects an owner's wallet. Its head is a strip of the same paper as the payment order.
import { useEffect, useRef } from 'react';
import { short } from '../chain.js';
import { Field } from '../guard.jsx';
import { NoWallet } from './ui.jsx';

/** A wallet without a usable icon gets its first letter. It is drawn by CSS, so it is not part of the button's name. */
const Icon = ({ w }) => (w.icon ? <img src={w.icon} alt="" width="40" height="40" /> : <i aria-hidden="true" data-letter={w.name.trim()[0]} />);

export function Wallets({ t, at, list, wallet, trying, error, onPick, onClose }) {
  const end = () => at.current?.close(), since = useRef(0);
  useEffect(() => { if (list) since.current = performance.now(); }, [list]); // the second press of a double click lands beside the dialog and must not close it
  return <dialog ref={at} className="wallets" aria-labelledby="wallets-h" onClose={onClose} onClick={(e) => { if (e.target === at.current && performance.now() - since.current > 500) end(); }}>
    {list && <div className="in">
      <div className="top"><Field /><h2 id="wallets-h" data-clear>{wallet ? t.pick.change : t.wallet}</h2><p data-clear>{t.pick.d}</p></div>
      {list.length ? <ul>{list.map((w) => { const on = wallet?.name === w.name; return <li key={w.name}><button type="button" aria-busy={trying === w.name} onClick={() => onPick(w)}><Icon w={w} /><b>{w.name}</b>{trying === w.name ? <span>{t.pick.wait}</span> : on && <span>{short(wallet.address)}</span>}</button></li>; })}</ul> : <div className="none"><NoWallet t={t} /></div>}
      {error && <p className="oops" role="alert">{error}</p>}
      {!!list.length && <p className="only">{t.pick.only}</p>}
      <button type="button" className="shut" aria-label={t.pick.close} onClick={end}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4 16 16M16 4 4 16" /></svg></button>
    </div>}
  </dialog>;
}
