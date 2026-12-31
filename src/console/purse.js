// The fee purse: an ordinary key made on this device that holds a little OKB, so a phone can approve without a wallet app.
// It pays X Layer's fee and has no say over any Safe: whatever it sends must be proven by the approval inside. It is kept
// unencrypted on purpose, because nobody should have to unlock dust; whoever steals it gets that dust and nothing else.
import { isHex, keccak256 } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const SLOT = 'countersign/2/fees', pause = (ms) => new Promise((r) => setTimeout(r, ms));
export function purse() {
  let k = localStorage.getItem(SLOT);
  if (!isHex(k) || k.length !== 66) { k = generatePrivateKey(); localStorage.setItem(SLOT, k); if (localStorage.getItem(SLOT) !== k) throw new Error('storage'); }
  return privateKeyToAccount(k);
}
export const purseBalance = async (rpc) => BigInt(await rpc('eth_getBalance', [purse().address, 'latest']));

/** Pays for one call. Returns the hash, or null when the purse holds too little. */
export async function sendFromPurse(rpc, to, data) {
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
