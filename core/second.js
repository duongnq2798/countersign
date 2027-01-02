// A second approver: another device whose key may approve as well. That device hands its public key over on X Layer itself, in the data
// of one ordinary transaction, so no server of ours stands in between. Nothing in it is secret. Pure code: no network, no storage.
import { concat, size, slice, toHex, zeroAddress } from 'viem';
import { makePolicy } from './countersign.js';

const KEY = 1952, SIG = 3309;
/** What the new device sends: its public key, and its signature over the key set that it would belong to. */
export const packKey = (publicKey, signature) => concat([publicKey, signature]);
/** Null when it is anything else. */
export const readKey = (data) => (size(data || '0x') === KEY + SIG ? { publicKey: slice(data, 0, KEY).toLowerCase(), signature: slice(data, KEY) } : null);

/** Every key that is there signs for a new key set, so the app adds a second one and no third, and none next to an account whose key another wallet holds. */
export const canAdd = (policy) => policy?.phones.length === 1 && policy.threshold === 1 && policy.phones[0].account === zeroAddress;
/** The key set with both: the key that counts now and the new one. One of them can approve, or with `need` 2 only both together. The paper key stays the same. */
export const withSecond = (core, policy, publicKey, need = 1) => makePolicy(core, { safe: policy.safe, threshold: need, phones: [{ publicKey: policy.phones[0].publicKey }, { publicKey }], paper: policy.paper });
/** The key set with this one key only. */
export const withOnly = (core, policy, publicKey) => makePolicy(core, { safe: policy.safe, threshold: 1, phones: policy.phones.filter((p) => p.publicKey === publicKey.toLowerCase()), paper: policy.paper });

/**
 * What an account sent, newest first. A node can tell how many transactions an account had sent at any earlier block, so the block of
 * each one is found by halving and no long search through the chain is needed.
 * @param rpc async (method, params) => result  @param from a block before its first transaction
 */
export async function* sentBy(rpc, account, from) {
  const count = async (at) => Number(BigInt(await rpc('eth_getTransactionCount', [account, typeof at === 'number' ? toHex(at) : at])));
  // The two nodes can be some blocks apart. One that is behind just does not know of it yet.
  const head = Number(BigInt(await rpc('eth_blockNumber', [])));
  for (let n = await count(head), high = head; n > 0; n--) {
    let low = Math.min(from, high) - 1;
    while (high - low > 1) { const mid = (low + high) >> 1; if (await count(mid) >= n) high = mid; else low = mid; }
    const block = await rpc('eth_getBlockByNumber', [toHex(high), true]);
    for (const x of (block?.transactions || []).filter((t) => t.from?.toLowerCase() === account.toLowerCase()).reverse()) yield x;
    n = Math.min(n, (await count(high - 1)) + 1); // several in one block were given at once
  }
}
