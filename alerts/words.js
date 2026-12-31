// What an alert says. Amounts and addresses come from core/decode.js, never from whoever proposed the transaction.
import { formatUnits } from 'viem';
import { isControl } from '../core/decode.js';
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
/** Cut to 8 decimals, never rounded up, and never shown as 0 when something would move. */
export const amount = (n, d, loc) => { const unit = 10n ** BigInt(Math.max(0, d - 8)), cut = (n / unit) * unit, [whole, part] = formatUnits(cut, d).split('.'), dot = (1.1).toLocaleString(loc)[1]; return n > 0n && cut === 0n ? `under 0${dot}00000001` : BigInt(whole).toLocaleString(loc) + (part ? dot + part : ''); };
const sums = (what, loc) => { const m = new Map(); for (const a of what.actions) if (a.kind === 'send') m.set(a.token.address, { s: a.token.symbol, n: (m.get(a.token.address)?.n || 0n) + a.amount, d: a.token.decimals }); return [...m.values()].map(({ s, n, d }) => `${amount(n, d, loc)} ${s}`).join(' + '); };
const date = (s, loc) => new Date(s * 1000).toLocaleString(loc, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';
const list = (what) => { const s = what.actions.filter((a) => a.kind === 'send'); return s.length === 1 ? short(s[0].to) : null; };
export const words = {
  started: (s) => `You will hear about Safe ${short(s)}:\n• payments waiting for approval\n• any attempt to remove its protection\n\nSend /stop to end this.`,
  notOn: (s) => `Safe ${short(s)} is not protected by Countersign yet. Turn it on first, then open the alert link again.`,
  hello: 'Open your Safe in Countersign, choose Safety, then “Get alerts”.', stopped: 'Alerts are off.', full: 'You already follow 10 Safes here. Send /stop to clear the list first.',
  admins: 'Only group admins can change alerts here.', anonymous: 'Please send this as yourself, not as an anonymous admin.', tomorrow: 'Too many changes today. Please try again tomorrow. Alerts that are already on keep working.',
  waiting: (s, w, n) => `Waiting for your approval · Safe ${short(s)} · No. ${n}\n${w.blocked ? 'This one cannot be fully read. Open it before doing anything.' : sums(w, 'en-US') ? `${sums(w, 'en-US')} to ${list(w) || `${w.actions.filter((a) => a.kind === 'send').length} payees`}` : 'This changes the Safe’s settings.'}${sums(w, 'en-US') && !w.blocked && w.actions.some(isControl) ? '\nIt also changes settings or permissions. Read every line before approving.' : ''}`,
  long: (s, n) => `Waiting for your approval · Safe ${short(s)} · No. ${n}\nThis is a long list. Open it and read every line.`,
  heavy: (s) => `Safe ${short(s)} has waiting payments that are too large to show here. Open Countersign to see them.`,
  more: (s) => `Safe ${short(s)} has more waiting payments than can be shown here. Open Countersign to see them.`,
  exit: (s, at, keys) => `⚠️ Someone announced ${keys ? 'new approval keys for' : 'the end of protection for'} Safe ${short(s)}.\nIt takes effect ${date(at, 'en-US')}.\nIf this was not your team, open Countersign and object now.`,
  veto: (s, at) => `Someone used an approval key to object on Safe ${short(s)}. Objections work until ${date(at, 'en-US')}. After that, nobody can stop an exit. Send one approved payment before then. If the objection was not yours, change the approval keys.`,
  left: (s) => `Protection is now OFF for Safe ${short(s)}.`, changed: (s) => `Safe ${short(s)} now uses new approval keys.`,
  open: 'Open', safety: 'Open safety',
};
