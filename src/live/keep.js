// What the demo keeps in the browser. Three things, each under its own name:
// - the last run's Safe and transaction hashes, which are public, so that /live can offer "Your last attempt" (this browser);
// - the computer's code and how far it got, so that a reload goes on (this tab). Its two owner keys count as stolen anyway;
// - the phone's approval key for this one demo Safe (this tab). It is gone when the tab is closed.
const LAST = 'countersign/live/last', DESK = 'countersign/live/desk', KEY = 'countersign/live/key', SHOWN = 'countersign/live/shown', MADE = 'countersign/live/made';
const isHex = (v, bytes) => typeof v === 'string' && new RegExp(`^0x[0-9a-fA-F]{${bytes * 2}}$`).test(v);
const read = (store, k) => { try { return JSON.parse(store().getItem(k)); } catch { return null; } };
const write = (store, k, v) => { try { v === null ? store().removeItem(k) : store().setItem(k, JSON.stringify(v)); } catch { /* a private window: then a reload starts over */ } };
const here = () => localStorage, tab = () => sessionStorage;

/** Only what is public and well formed goes into a link, whatever the storage says. */
const clean = (x) => (isHex(x?.safe, 20) && (isHex(x.theft, 32) || isHex(x.paid, 32)) ? { safe: x.safe, ...(isHex(x.theft, 32) && { theft: x.theft }), ...(isHex(x.paid, 32) && { paid: x.paid }) } : null);
/** The page about one Safe, with the two transactions of this run. `search` is for a development build only. */
export const resultPath = (run, search = '') => { const { safe, theft, paid } = clean(run); return `/safe/${safe}${search}#${[theft && `theft=${theft}`, paid && `paid=${paid}`].filter(Boolean).join('&')}`; };
export const lastRun = () => clean(read(here, LAST));
export const remember = (run) => { const x = clean(run); if (x) write(here, LAST, x); };

/** `at` is when the Safe was made, or when the code was shown. After `session` seconds our server no longer pays, so nothing is picked up again. */
export const desk = { read: (session) => { const d = read(tab, DESK); return d && Date.now() - d.at < session * 1000 ? d : null; }, write: (d) => write(tab, DESK, d), clear: () => write(tab, DESK, null) };
export const phoneKey = { read: (code) => { const k = read(tab, KEY); return k?.code === code && isHex(k.ml, 32) && isHex(k.slh, 48) ? k : null; }, write: (k) => write(tab, KEY, k), clear: () => write(tab, KEY, null) };

// The page may say "never on this computer" only if the code was not opened in this same browser. Both sides leave a note with the Safe's address.
export const shown = { set: (safe) => write(here, SHOWN, safe), is: (safe) => read(here, SHOWN) === safe };
export const madeHere = { set: (safe) => write(here, MADE, safe), is: (safe) => read(here, MADE) === safe };
