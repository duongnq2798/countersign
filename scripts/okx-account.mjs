// For simulations only: what OKX's account code finds in its storage when a key is one of its owners. Put into an eth_call's
// stateDiff, it lets a made-up key answer for an account whose real key nobody here has. Nothing on X Layer changes.
import { concat, keccak256, pad, toHex } from 'viem';

const BASE = 0x44f5c4c2c5bbbb9a78df99bf6930bf60e9ed8797db5049de782d9723a490cd00n, word = (n) => toHex(n, { size: 32 }), at = (key, n) => keccak256(concat([key, word(BASE + n)]));
/** @param place 0, 1 or 2 in the account's list of owners. An account that has an owner already keeps it in place 0. */
export const ownerStorage = (publicKey, validator, place = 0) => {
  const id = keccak256(publicKey), list = BigInt(keccak256(concat([word(BASE), '0x18fb5864'])));
  return { [word(list + BigInt(place))]: id, [at(id, 1n)]: pad(validator), [at(id, 2n)]: word(1n << 200n) };
};
