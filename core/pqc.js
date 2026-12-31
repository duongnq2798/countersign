// The only door to post-quantum cryptography. Built on OKX's official X Layer SDK (vendor/xlayer-pqc).
// Keys are always copied into plain Uint8Arrays: the SDK zeroes temporary slices, which in Node would erase a Buffer key itself.
import * as ml from '../vendor/xlayer-pqc/ml-dsa/index.js';
import * as slh from '../vendor/xlayer-pqc/slh-dsa/index.js';
import { bytesToHex, hexToBytes } from 'viem';

export const ML_DSA = ml.ML_DSA_PRECOMPILE_ADDRESS_HEX, SLH_DSA = slh.SLH_DSA_PRECOMPILE_ADDRESS_HEX;
export class SignatureFault extends Error {}

function signer(lib, seed) {
  const own = Uint8Array.from(seed), { publicKey, secretKey } = lib.keygenFromSeed(own);
  own.fill(0);
  let live = true;
  return {
    publicKey: bytesToHex(publicKey),
    /** Signs one 32-byte digest. A signature that does not verify is never returned: a faulty one could leak the key. */
    sign(digest) {
      if (!live) throw new Error('key was wiped');
      const m = hexToBytes(digest);
      if (m.length !== 32) throw new Error('only 32-byte digests are signed');
      const s = lib.sign(secretKey, m);
      if (!lib.verify(publicKey, m, s)) throw new SignatureFault('signature check failed');
      return bytesToHex(s);
    },
    wipe() { live = false; secretKey.fill(0); },
  };
}
/** Everyday approval key. Seed: 32 bytes. */
export const mlDsaKey = (seed) => signer(ml, seed);
/** Recovery key. Seed: 48 bytes. */
export const slhDsaKey = (seed) => signer(slh, seed);

const b = (h) => hexToBytes(h);
/** Checks an ML-DSA-65 signature on this device. */
export const mlDsaVerify = (publicKey, digest, sig) => { try { return ml.verify(b(publicKey), b(digest), b(sig)); } catch { return false; } };
export const mlDsaInput = (publicKey, digest, sig) => bytesToHex(ml.encodeVerifyInput(b(publicKey), b(sig), b(digest)));
export const slhDsaInput = (publicKey, digest, sig) => bytesToHex(slh.encodeVerifyInput(b(publicKey), b(digest), b(sig)));

/**
 * Known-answer test of both X Layer verifiers with one good and one bad signature each.
 * @param call async (to, data) => hex  @returns { mlDsa, slhDsa } each 'ok' | 'off' (no answer) | 'wrong'
 */
export async function health(call) {
  const digest = '0x' + '5a'.repeat(32), other = '0x' + 'a5'.repeat(32);
  const test = async (key, address, input) => {
    const s = key.sign(digest);
    const [good, bad] = [await call(address, input(key.publicKey, digest, s)), await call(address, input(key.publicKey, other, s))];
    if (!good || good === '0x' || !bad || bad === '0x') return 'off';
    return BigInt(good) === 1n && good.length === 66 && BigInt(bad) === 0n ? 'ok' : 'wrong';
  };
  return { mlDsa: await test(mlDsaKey(new Uint8Array(32).fill(7)), ML_DSA, mlDsaInput), slhDsa: await test(slhDsaKey(new Uint8Array(48).fill(7)), SLH_DSA, slhDsaInput) };
}
