// The fee purse: an ordinary key made on this device that holds a little OKB, so a phone can approve without a wallet app.
// It pays X Layer's fee and has no say over any Safe: whatever it sends must be proven by the approval inside. It is kept
// unencrypted on purpose, because nobody should have to unlock dust; whoever steals it gets that dust and nothing else.
import { isHex, keccak256, toHex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const SLOT = 'countersign/2/fees', NEXT = `${SLOT}/next`, isKey = (k) => isHex(k) && k.length === 66, pause = (ms) => new Promise((r) => setTimeout(r, ms));
export function purse() {
  let k = localStorage.getItem(SLOT);
  if (!isKey(k)) { k = generatePrivateKey(); localStorage.setItem(SLOT, k); if (localStorage.getItem(SLOT) !== k) throw new Error('storage'); }
  return privateKeyToAccount(k);
}
/** A new key for a purse that somebody else fills: the computer sends a phone its first fees this way, and the phone gets the key in the code it scans. */
export const newPurse = () => { const key = generatePrivateKey(); return { key, address: privateKeyToAccount(key).address }; };
export const purseAddress = (key) => privateKeyToAccount(key).address;
const waiting = () => { try { return JSON.parse(localStorage.getItem(NEXT)).filter(isKey); } catch { return []; } };
/** Keeps such a key to pay with. Somebody else may know it, so it never becomes this device's own purse, and nobody is asked to fill it. */
export function takePurse(key) {
  if (isKey(key) && key !== localStorage.getItem(SLOT) && !waiting().includes(key)) localStorage.setItem(NEXT, JSON.stringify([...waiting(), key]));
}
export const purseBalance = async (rpc) => BigInt(await rpc('eth_getBalance', [purse().address, 'latest']));

/** Pays for one call: from this device's own purse, or else from one that came with a code. Returns the hash, or null when none holds enough. */
export async function sendFromPurse(rpc, to, data) {
  for (const me of [purse(), ...waiting().map((k) => privateKeyToAccount(k))]) { const sent = await payFrom(me, rpc, to, data); if (sent) return sent; }
  return null;
}
/** One transaction from such a key to itself. What counts is the data in it, which the other device reads. Null when the key does not hold enough. */
export const postFrom = (key, rpc, data) => { const me = privateKeyToAccount(key); return payFrom(me, rpc, me.address, data); };
/** Hands a part of this device's own small balance on, to the key in a code for another device. */
export const sendTo = (rpc, to, value) => payFrom(purse(), rpc, to, '0x', value);
async function payFrom(me, rpc, to, data, value = 0n) {
  const have = BigInt(await rpc('eth_getBalance', [me.address, 'latest']));
  if (!have) return null;
  const [est, now] = await Promise.all([rpc('eth_estimateGas', [{ from: me.address, to, data, ...(value && { value: toHex(value) }) }]), rpc('eth_gasPrice')]), gas = (BigInt(est) * 5n) / 4n, gasPrice = (BigInt(now) * 5n) / 4n;
  if (have < gas * gasPrice + value) return null;
  for (let i = 0; ; i++) {
    const nonce = Number(BigInt(await rpc('eth_getTransactionCount', [me.address, 'pending'])));
    const raw = await me.signTransaction({ chainId: 196, type: 'legacy', nonce, to, data, gas, gasPrice, value }), hash = keccak256(raw);
    try { return (await rpc('eth_sendRawTransaction', [raw])) || hash; } catch (e) {
      // A repeated request after a lost answer: it may be in already. Never sign a second one before knowing.
      if (/already known/i.test(e.message) || (await rpc('eth_getTransactionByHash', [hash]).catch(() => null))) return hash;
      if (i > 2 || !/nonce too low/i.test(e.message)) throw e;
      await pause(1500);
    }
  }
}
