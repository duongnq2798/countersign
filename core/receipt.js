// What a receipt on X Layer proves about a payment from a Safe. An event alone proves little: the contract at the address may only
// pretend to be a Safe, and the owners of a real one can make it write any event, by letting it run a few bytes of foreign code. So
// "paid" needs the real Safe's code, the very call that was sent, and for tokens the token's own record that the money moved.
// Pure code: no network, no storage.
import { decodeFunctionData, getAddress, keccak256, multicall3Abi } from 'viem';
import { abi, readExec } from './countersign.js';
import { MULTICALL } from './live.js';
import { safeTxHash } from './safe-tx.js';

/** The code of Safe's own proxies, 1.3.0, 1.4.1 and 1.5.0, as in contracts/v2/Countersign.sol. Each of them answers masterCopy() by itself, so that answer can be believed. */
const PROXIES = ['0xb89c1b3bdf2cf8827818646bce9a8f6e372885f8c55e5c07acbd307cb133b000', '0xd7d408ebcd99b2b70be43e20253d6d92a8ea8fab29bd3be7f55b10032331fb4c', '0x4e381985ca68b3e5d27b4425fa581c19cf33146d3f887a3cfca96f55528ea46f'];
/** And the contracts behind them on X Layer, each with and without the events for layer 2. The same ones as in src/check.js. */
const SINGLETONS = ['0x3e5c63644e683549055b9be8653de26e0b4cd36e', '0xfb1bffc9d739b8d520daf37df666da4c687191ea', '0x29fcb43b46531bca003ddc8fcb67ffe91900c762', '0xedd160febbd92e350d4d398fb636302fccd67c7e', '0xd9db270c1b5e3bd161e8c8503c55ceabee709552', '0x69f4d1788e39c87893c980c06edf4b7f686e2938', '0x41675c099f32341bf84bfc5382af534df5c7461a', '0xff51a5898e281db6dfc7855790607438df2ca44b'];
export const MASTER_COPY = '0xa619486e';
export const isProxy = (code) => code !== '0x' && PROXIES.includes(keccak256(code));
/** @param word the answer to masterCopy() */
export const isSingleton = (word) => /^0x0{24}[0-9a-f]{40}$/i.test(word) && SINGLETONS.includes(`0x${word.slice(26).toLowerCase()}`);

const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', word = (a) => `0x${a.slice(2).toLowerCase().padStart(64, '0')}`;
/**
 * Does the receipt hold, for each of these payments, the token's own Transfer out of this Safe, to this payee, over this amount? OKB
 * writes no such record, so a payment in OKB is not asked about here. @param sends the payments, as core/decode.js reads them
 */
export function tokensMoved(safe, sends, logs) {
  const left = logs.filter((l) => l.topics.length === 3 && l.topics[0] === TRANSFER && l.topics[1].toLowerCase() === word(safe));
  return sends.filter((a) => a.token.address).every((a) => {
    const i = left.findIndex((l) => getAddress(l.address) === getAddress(a.token.address) && l.topics[2].toLowerCase() === word(a.to) && /^0x[0-9a-f]{64}$/i.test(l.data) && BigInt(l.data) === a.amount);
    return i >= 0 && !!left.splice(i, 1); // two equal payments need two records
  });
}
/**
 * The Safe transactions that a sent one handed to this Safe for certain: to the Safe itself, through Countersign's `execute`, or as a step
 * of Multicall3 that may not fail (so are new Safes opened). Whatever goes another way is not looked into, because a stranger's contract
 * can do anything with what it is given. @param nonce the number it is taken to have used  @returns [{ hash, tx, signatures, straight }]
 */
export function callsTo(safe, { to, input }, { core, nonce }) {
  const mine = getAddress(safe), read = (at, data, straight) => {
    if (!at) return [];
    let inner = getAddress(at) === mine ? data : null;
    if (getAddress(at) === getAddress(core)) try { const d = decodeFunctionData({ abi, data }); if (d.functionName === 'execute' && getAddress(d.args[0]) === mine) inner = d.args[3]; } catch { /* another call */ }
    if (inner) { const x = readExec(inner, nonce); return x ? [{ ...x, hash: safeTxHash(mine, x.tx), straight: straight && inner === data }] : []; }
    if (straight && getAddress(at) === getAddress(MULTICALL)) try { const d = decodeFunctionData({ abi: multicall3Abi, data }); if (d.functionName === 'aggregate3') return d.args[0].filter((c) => !c.allowFailure).flatMap((c) => read(c.target, c.callData, false)); } catch { /* another call */ }
    return [];
  };
  return read(to, input, true);
}
