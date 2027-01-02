// Two approvers together: a payment that needs both devices. The contract takes both signatures in one call, so the first one has to
// reach the second device. It is too long for a code or a message, and no server of ours stands in between: it is kept on X Layer, at
// an address that anyone can work out from the payment itself. CreateX, a public contract with the same code on every chain, puts it
// there. Nothing in it is secret: it counts only for this one payment and only together with the other key. Anyone could put rubbish at
// such an address, so what is found there counts only after its signature was checked. Pure code: no network, no storage.
import { concat, encodeAbiParameters, encodeFunctionData, getContractAddress, hexToNumber, keccak256, parseAbi, size, slice, toHex, zeroAddress } from 'viem';

export const SHELF = '0xba5Ed099633D3B313e4D5F7bdc1305d3c28ba5Ed';
const abi = parseAbi(['function deployCreate3(bytes32 salt, bytes initCode) payable returns (address)']), PROXY = '0x21c35dbe1b344a2488cf3321d6ce542f8e9f305544ff09e4993a62319a497c1f';
const SIG = 3309, LONG = 1 + 6 + SIG, DAY = 86400;
/** So many places for each key and payment: a new one when a signature has run out, or when somebody put rubbish in one. */
export const PLACES = 8;
/** A signature with less time left than this is asked for again, so that it does not run out while the other approver reads. */
const SPARE = 1800;

/** The app handles two devices of its own that must both approve. */
export const isPair = (policy) => policy?.threshold === 2 && policy.phones.length === 2 && policy.phones.every((p) => p.account === zeroAddress);
/** Until when a first signature counts: at least seven days. */
export const untilFor = (now) => (Math.floor(now / DAY) + 8) * DAY;
/** Nothing the app keeps counts longer than this. One that says so was not made here, and would be an approval without an end. */
const latest = (now) => untilFor(now) + DAY;
/** Where the signature of this key over this payment is kept. @param of { policy, generation, hash, publicKey }  @param n which place
 * @returns also `proxy`: CreateX puts that there first, and where it stands alone nothing can be kept any more */
export function placeOf({ policy, generation, hash, publicKey }, n) {
  const salt = keccak256(encodeAbiParameters([{ type: 'string' }, { type: 'address' }, { type: 'uint256' }, { type: 'bytes32' }, { type: 'bytes32' }, { type: 'uint256' }], ['Countersign: one of two approvals', policy, BigInt(generation), hash, keccak256(publicKey), BigInt(n)]));
  const proxy = getContractAddress({ opcode: 'CREATE2', from: SHELF, salt: keccak256(encodeAbiParameters([{ type: 'bytes32' }], [salt])), bytecodeHash: PROXY });
  return { salt, proxy, address: getContractAddress({ from: proxy, nonce: 1n }) };
}
/** The call that puts it there. It starts with STOP, so nobody can run it. */
export function keepCall(of, n, until, signature) {
  if (size(signature) !== SIG) throw new Error('bad signature');
  return encodeFunctionData({ abi, functionName: 'deployCreate3', args: [placeOf(of, n).salt, concat(['0x61', toHex(LONG, { size: 2 }), '0x80600a3d393df3', '0x00', toHex(until, { size: 6 }), signature])] });
}
/** Null when it is anything else. */
export const readKept = (code) => (size(code || '0x') === LONG && slice(code, 0, 1) === '0x00' ? { until: hexToNumber(slice(code, 1, 7)), signature: slice(code, 7) } : null);
/**
 * Looks through the places in order. @param codeAt async (address) => code  @param check async ({ until, signature }) => is it this key's signature?
 * @returns { part, free }: the signature that counts longest, or null, and the first place that can still be used, or -1 when there is none
 */
export async function findKept(codeAt, of, now, check) {
  let part = null;
  for (let n = 0; n < PLACES; n++) {
    const { address, proxy } = placeOf(of, n), code = await codeAt(address);
    if (!code || code === '0x') { if (/^(0x)?$/.test(await codeAt(proxy) || '')) return { part, free: n }; continue; } // spoilt by somebody: the next one
    const k = readKept(code);
    if (k && k.until > now + SPARE && k.until <= latest(now) && k.until > (part?.until || 0) && await check(k)) part = k;
  }
  return { part, free: -1 };
}
