// OKX's post-quantum accounts on X Layer, and ordinary accounts that switched to one. Pure code: no network, no storage.
//  - EoaPolicy records which accounts turned their ordinary key off. X Layer's ecrecover then refuses that key's signatures.
//  - Such an account answers a request to sign typed data with keyHash(32) validUntil(6) publicKey(1952) signature(3309),
//    made over its own wrapper of the message. Countersign accepts the same signature as validUntil(6) walletImpl(20) signature.
//    A Safe 1.5.0 takes the whole answer, because it asks the account itself (ERC-1271). Safe 1.3.0 and 1.4.1 ask in an older form.
// Checked against X Layer's live contracts in test/upgraded-owner.mjs. No released OKX Wallet has been tried with it.
import { concat, getAddress, hashTypedData, hexToNumber, isHex, keccak256, parseAbi, size, slice } from 'viem';
import { okxTypedData } from './countersign.js';
import { mlDsaVerify } from './pqc.js';
import { CHAIN_ID, contractSignature } from './safe-tx.js';

export const EOA_POLICY = '0x97cfa1f04861fec1d3093caae908261fbe4e61ae';
export const eoaPolicyAbi = parseAbi(['function isEoaSignDisabled(address) view returns (bool)']);
/** OKX's soulbound token for accounts with a post-quantum key. Read only: whether someone has it, never a condition for anything. */
export const PQ_SBT = '0xb6cfcef7bfa347e9976d2a22eec6b8e48002db04';
export const pqSbtAbi = parseAbi(['function hasClaimed(address) view returns (bool)']);
/** ERC-1967: where a proxy keeps the address of its code. */
export const IMPLEMENTATION_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
/** The code OKX's own factory gives its accounts today. Tried last, for an account that does not name its code. */
export const OKX_CODE = '0x43a76c37d4f3fec4103d501d35debaca011dd3b5';
const PK = 1952, SIG = 3309;

/** Reads the account's answer. Null when it has another shape, for example an ordinary 65-byte signature. */
export function readAnswer(blob) {
  if (!isHex(blob, { strict: true }) || size(blob) !== 38 + PK + SIG) return null;
  const publicKey = slice(blob, 38, 38 + PK);
  return keccak256(publicKey) === slice(blob, 0, 32) ? { validUntil: hexToNumber(slice(blob, 32, 38)), publicKey, signature: slice(blob, 38 + PK) } : null;
}
/**
 * Turns the answer into what Countersign's contract checks. The wrapper names the account's code address, so each candidate is
 * tried and the signature is verified here; an answer that fits none is refused before anything is sent.
 */
export function toProofPart(account, digest, blob, implementations) {
  const a = readAnswer(blob);
  if (!a) return null;
  for (const impl of new Set([...implementations, OKX_CODE].map((x) => x.toLowerCase()))) if (mlDsaVerify(a.publicKey, hashTypedData(okxTypedData(account, digest, a.validUntil, getAddress(impl))), a.signature)) return { publicKey: a.publicKey, signature: concat([slice(blob, 32, 38), getAddress(impl), a.signature]) };
  return null;
}
/** The same answer as an owner's signature for a Safe 1.5.0. Null when it is not this account's answer to this hash. X Layer still has to confirm it. */
export const toOwnerSignature = (account, hash, blob, implementations) => (toProofPart(account, hash, blob, implementations) ? contractSignature(account, blob) : null);
/** An answer can carry a last moment; 0 means none. Other contract signatures do not say, so for them only the chain knows. */
export const expired = ({ data }, now) => { const until = readAnswer(data)?.validUntil; return !!until && until <= now; };
export const domainAbi = parseAbi(['function eip712Domain() view returns (bytes1,string,string,uint256,address,bytes32,uint256[])']);
/** Does this answer to `eip712Domain` say "I am an OKX post-quantum account"? Any contract can say so: it only decides what the owner is asked for. */
export const saysOkx = (account, d) => !!d && d[1] === 'XLayerPQCWallet' && d[2] === '1.0.0' && d[3] === BigInt(CHAIN_ID) && getAddress(d[4]) === getAddress(account);
