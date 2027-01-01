// Read-only check of a real Safe on X Layer.
import { getAddress, toFunctionSelector } from 'viem';
import live from './console/addresses.json' with { type: 'json' };
import { NetworkError, USDT0, call, dec, enc, rpc } from './chain.js';
import { EOA_POLICY, PQ_SBT } from '../core/okx.js';

const SENTINEL = '0x0000000000000000000000000000000000000001';
const GUARD_SLOT = '0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8';
// Exactly the contracts that the attack suite runs against. Each version also has a build without the events that Safe's service reads
// on layer 2: Countersign protects such a Safe too, but the service lists none of its transactions.
const TESTED = {
  '0x3e5c63644e683549055b9be8653de26e0b4cd36e': '1.3.0', '0xfb1bffc9d739b8d520daf37df666da4c687191ea': '1.3.0', '0x29fcb43b46531bca003ddc8fcb67ffe91900c762': '1.4.1', '0xedd160febbd92e350d4d398fb636302fccd67c7e': '1.5.0',
}, QUIET = {
  '0xd9db270c1b5e3bd161e8c8503c55ceabee709552': '1.3.0', '0x69f4d1788e39c87893c980c06edf4b7f686e2938': '1.3.0', '0x41675c099f32341bf84bfc5382af534df5c7461a': '1.4.1', '0xff51a5898e281db6dfc7855790607438df2ca44b': '1.5.0',
};
/** The live Countersign guards and how each is asked whether it protects a Safe: isProtected() in version 1, level() in version 2. */
export const COUNTERSIGN = '0x6107ade0c3179612f175a7c323131b4d1afe3a05';
const GUARDS = [[COUNTERSIGN, '0xce35de95'], ...(live.core ? [[live.core, toFunctionSelector('level(address)')]] : [])];
const addr = (w) => getAddress('0x' + w.slice(-40));

/** Returns null when the address is not a Safe. Throws NetworkError when X Layer could not be read. */
export async function checkSafe(address) {
  const [code, slot0] = await Promise.all([rpc('eth_getCode', [address, 'latest']), rpc('eth_getStorageAt', [address, '0x0', 'latest'])]);
  if (code === '0x') return null;
  let version, threshold, owners, modules;
  try {
    version = dec('VERSION', await call(address, enc('VERSION')));
    threshold = Number(dec('getThreshold', await call(address, enc('getThreshold'))));
    owners = dec('getOwners', await call(address, enc('getOwners')));
    modules = dec('getModulesPaginated', await call(address, enc('getModulesPaginated', [SENTINEL, 20n])))[0];
  } catch (e) {
    // A failed call or an undecodable answer means "not a Safe"; a dead connection must not be reported that way.
    if (e instanceof NetworkError) throw e;
    return null;
  }
  const [guard, usdt, okb] = await Promise.all([
    rpc('eth_getStorageAt', [address, GUARD_SLOT, 'latest']), call(USDT0, enc('balanceOf', [address])), rpc('eth_getBalance', [address, 'latest']),
  ]);
  // Our guard can be switched on without approval keys, and then it protects nothing. Ask the contract itself.
  const mine = GUARDS.find(([g]) => BigInt(guard) === BigInt(g)), ours = !!mine;
  const isProtected = ours && BigInt(await call(mine[0], mine[1] + address.slice(2).toLowerCase().padStart(64, '0'))) > 0n;
  const codes = [], off = [], disabled = toFunctionSelector('isEoaSignDisabled(address)');
  for (const o of owners) { codes.push(await rpc('eth_getCode', [o, 'latest'])); off.push(BigInt(await call(EOA_POLICY, disabled + o.slice(2).toLowerCase().padStart(64, '0'))) === 1n); }
  // EIP-7702 accounts (0xef0100…) are still controlled by their ordinary key, unless it was turned off in X Layer's EoaPolicy.
  const ordinary = codes.filter((c, i) => !off[i] && (c === '0x' || c.startsWith('0xef0100'))).length, upgraded = off.filter(Boolean).length;
  // Only shown, so an unreadable answer leaves the line out instead of failing the check.
  const claimed = toFunctionSelector('hasClaimed(address)'), sbt = await Promise.all(owners.map((o) => call(PQ_SBT, claimed + o.slice(2).toLowerCase().padStart(64, '0')).then((x) => BigInt(x) === 1n))).then((l) => l.filter(Boolean).length, () => null);
  const singleton = addr(slot0);
  return {
    address, ours, isProtected, version, threshold, owners: [...owners], ordinary, upgraded, sbt, modules: [...modules], singleton,
    tested: (TESTED[singleton.toLowerCase()] || QUIET[singleton.toLowerCase()]) === version, quiet: singleton.toLowerCase() in QUIET, guard: BigInt(guard) === 0n ? null : addr(guard), usdt: BigInt(usdt), okb: BigInt(okb),
  };
}
