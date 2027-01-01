// A payment as it travels inside a link, short enough for a QR code. The Safe and the hash are already in the link's path, so here
// are only the ten fields, the signatures, and the transaction on X Layer once there is one. Every field has its fixed place, and
// runs of zeros, which are most of a payment, shrink to two bytes. Nothing in a link is trusted: whoever opens one works the hash out
// again from these fields (checkRecord), and a link that is damaged or longer than it says is no link.
import { bytesToHex, getAddress, hexToBytes, pad, toHex } from 'viem';

const VERSION = 1, MOST = 300_000;
/** Name and size in bytes of each field. Addresses and numbers alike, in the order they are written. */
const FIELDS = [['to', 20], ['value', 32], ['operation', 1], ['safeTxGas', 32], ['baseGas', 32], ['gasPrice', 32], ['gasToken', 20], ['refundReceiver', 20], ['nonce', 32]];
const address = new Set(['to', 'gasToken', 'refundReceiver']);

const squeeze = (bytes) => { const out = []; for (let i = 0; i < bytes.length; i++) { if (bytes[i]) { out.push(bytes[i]); continue; } let n = 1; while (n < 255 && bytes[i + n] === 0) n++; out.push(0, n); i += n - 1; } return Uint8Array.from(out); };
function stretch(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i]) { out.push(bytes[i]); continue; }
    const n = bytes[++i];
    if (!n) throw new Error('damaged link');
    for (let k = 0; k < n; k++) out.push(0);
    if (out.length > MOST) throw new Error('damaged link');
  }
  return Uint8Array.from(out);
}
const to64 = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const from64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** @param signatures as hex  @param chain the transaction on X Layer that ran it, for a receipt */
export function packLink({ tx, signatures = [], chain }) {
  const part = (hex, size) => { const b = hexToBytes(hex); return [...hexToBytes(toHex(b.length, { size })), ...b]; };
  const all = [...FIELDS.flatMap(([name, size]) => [...hexToBytes(pad(address.has(name) ? tx[name] : toHex(BigInt(tx[name])), { size }))]), ...part(tx.data, 4), signatures.length, ...signatures.flatMap((s) => [...part(s, 2)]), ...(chain ? hexToBytes(chain) : [])];
  return to64([VERSION, ...squeeze(Uint8Array.from(all))]);
}
/** Back into the shape of the service's own records, so that it goes through the same checks. Also reads the links from before 2 January 2027, which carry that record as it is. */
export function readLink(text, { safe, hash }) {
  if (text.startsWith('eyJ')) return JSON.parse(new TextDecoder().decode(from64(text)));
  const raw = from64(text);
  if (raw[0] !== VERSION) throw new Error('damaged link');
  const all = stretch(raw.subarray(1)); let at = 0;
  const take = (n) => { if (at + n > all.length) throw new Error('damaged link'); return bytesToHex(all.subarray(at, (at += n))); }, sized = (n) => { const len = Number(take(n)); return len ? take(len) : '0x'; };
  const tx = Object.fromEntries(FIELDS.map(([name, size]) => { const v = take(size); return [name, address.has(name) ? getAddress(v) : String(BigInt(v))]; }));
  tx.data = sized(4);
  const confirmations = Array.from({ length: Number(take(1)) }, () => ({ signature: sized(2) })), transactionHash = at === all.length ? undefined : take(32);
  if (at !== all.length) throw new Error('damaged link');
  return { ...tx, safe, safeTxHash: hash, confirmations, ...(transactionHash && { transactionHash }) };
}
