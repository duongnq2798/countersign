// The fee purse: an ordinary key made on this device that holds a little OKB, so a phone can approve without a wallet app.
// It pays X Layer's fee and has no say over any Safe: whatever it sends must be proven by the approval inside. It is kept
// unencrypted on purpose, because nobody should have to unlock dust; whoever steals it gets that dust and nothing else.
import { isHex, keccak256 } from 'viem';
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
/** Takes over such a key. A purse that is in use here stays in use; the new one follows when it is empty. */
export function takePurse(key) {
  if (!isKey(key)) return;
  const mine = localStorage.getItem(SLOT);
  if (!isKey(mine)) localStorage.setItem(SLOT, key); else if (mine !== key && !waiting().includes(key)) localStorage.setItem(NEXT, JSON.stringify([...waiting(), key]));
}
/** The next purse takes the place of one that cannot pay. That one goes to the end of the line and not away: a server that is behind may have called a full purse empty. */
function turnOver() { const [key, ...rest] = waiting(); localStorage.setItem(NEXT, JSON.stringify([...rest, localStorage.getItem(SLOT)])); localStorage.setItem(SLOT, key); }
export const purseBalance = async (rpc) => BigInt(await rpc('eth_getBalance', [purse().address, 'latest']));

/** Pays for one call. Returns the hash, or null when no purse here holds enough. */
export async function sendFromPurse(rpc, to, data) {
  for (let left = waiting().length; ; left--) {
    const sent = await payFrom(rpc, to, data);
    if (sent || left <= 0) return sent;
    turnOver();
  }
}
async function payFrom(rpc, to, data) {
  const me = purse(), have = await purseBalance(rpc);
  if (!have) return null;
  const [est, now] = await Promise.all([rpc('eth_estimateGas', [{ from: me.address, to, data }]), rpc('eth_gasPrice')]), gas = (BigInt(est) * 5n) / 4n, gasPrice = (BigInt(now) * 5n) / 4n;
  if (have < gas * gasPrice) return null;
  for (let i = 0; ; i++) {
    const nonce = Number(BigInt(await rpc('eth_getTransactionCount', [me.address, 'pending'])));
    const raw = await me.signTransaction({ chainId: 196, type: 'legacy', nonce, to, data, gas, gasPrice, value: 0n }), hash = keccak256(raw);
    try { return (await rpc('eth_sendRawTransaction', [raw])) || hash; } catch (e) {
      // A repeated request after a lost answer: it may be in already. Never sign a second one before knowing.
      if (/already known/i.test(e.message) || (await rpc('eth_getTransactionByHash', [hash]).catch(() => null))) return hash;
      if (i > 2 || !/nonce too low/i.test(e.message)) throw e;
      await pause(1500);
    }
  }
}
