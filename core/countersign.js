// Everything the apps, the watcher and the scripts need to talk to Countersign version 2. Pure code: no network, no storage.
import { concat, decodeFunctionData, encodeAbiParameters, encodeFunctionData, getAddress, getContractAddress, hashTypedData, hexToBigInt, keccak256, pad, parseAbi, size, slice, toHex, zeroAddress, zeroHash } from 'viem';
import { unknownCall } from './decode.js';
import { CHAIN_ID, parseTx, unpackSignatures } from './safe-tx.js';

export const ACTION = { enroll: 0, transaction: 1, transactions: 2, message: 3, refuse: 4, veto: 5 };
export const PERIODS = ['day', 'week', 'month'];
export const MULTISEND = '0x9641d764fc13c8B624c04430C7356C1C7C8102e2'; // MultiSendCallOnly 1.4.1
const KEY = 1952, SIG = 3309, PAPER_SIG = 7856, HEAD = 54, ENTRY = 20 + KEY;

export const abi = parseAbi([
  'function enroll(bytes body,bytes proofs) returns (address)', 'function configure(address policy)',
  'function execute(address safe,bytes32 safeTxHash,bytes proof,bytes call_)', 'function approve(address safe,bytes32[] hashes,bytes proof)', 'function refuse(address safe,bytes32 hash,bytes proof)',
  'function queueEscape(address safe,address newPolicy,uint48 deadline,bytes ownerSignatures)', 'function veto(address safe,bytes proof)',
  'function setPayee(address token,address to,uint96 cap,uint8 period,uint24 lastDay)', 'function setOrder(address to,uint256 value,bytes data,uint8 operation,uint96 runs,uint8 period,uint24 lastDay)',
  'function state(address) view returns (address policy,uint32 generation,uint32 lastJoint,uint32 contestedSince)', 'function vetoedAt(address) view returns (uint256)', 'function decision(address safe,bytes32 hash) view returns (uint256)', 'function pendingEscape(address safe) view returns (address newPolicy,uint256 readyAt)',
  'function escapes(address) view returns (address newPolicy,uint32 queuedAt,uint32 readyAt)', 'function rules(bytes32) view returns (uint96 cap,uint96 used,uint24 window,uint24 lastDay,uint8 period)',
  'function level(address) view returns (uint256)', 'function remaining(bytes32) view returns (uint256)', 'function HANDLER() view returns (address)',
  'function payeeRule(address safe,address token,address to) view returns (bytes32)', 'function orderRule(address safe,address to,uint256 value,bytes data,uint8 operation) view returns (bytes32)',
  'event Enrolled(address indexed safe,address indexed policy)', 'event Protected(address indexed safe,address indexed policy)', 'event Countersigned(address indexed safe,bytes32 indexed safeTxHash,uint256 signers)', 'event Decided(address indexed safe,bytes32 indexed safeTxHash,uint256 decision,uint8 signers)',
  'event EscapeQueued(address indexed safe,address indexed newPolicy,uint256 readyAt)', 'event Vetoed(address indexed safe,uint256 vetoPowerEndsAt,uint8 signers)', 'event RuleUsed(address indexed safe,bytes32 indexed ruleId,uint256 amount)', 'event EscapeUsed(address indexed safe,address indexed newPolicy)', 'event Left(address indexed safe)',
  'event PayeeSet(address indexed safe,address indexed token,address indexed to,uint96 cap,uint8 period,uint24 lastDay)', 'event OrderSet(address indexed safe,bytes32 indexed ruleId,uint96 runs,uint8 period,uint24 lastDay)',
  'error BadPolicy()', 'error BadRule()', 'error BadCall()', 'error NotExecuted()', 'error BadSignature()', 'error BadOwnerSignatures()', 'error Expired()', 'error Refused()', 'error NotProtected()', 'error UnknownSafe()', 'error WrongGuard()', 'error WrongHandler()', 'error ModulesPossible()', 'error AlreadyQueued()', 'error VetoPowerEnded()', 'error AlreadyVetoed()', 'error PostQuantumApprovalRequired()', 'error Error(string)',
]);
export const encode = (functionName, args = []) => encodeFunctionData({ abi, functionName, args });

const safeAbi = parseAbi(['function setGuard(address)', 'function setModuleGuard(address)', 'function setFallbackHandler(address)', 'function multiSend(bytes)', 'function execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes)']);
export const safeCall = (functionName, args) => encodeFunctionData({ abi: safeAbi, functionName, args });

const field = (s) => s.split(',').map((x) => { const [type, name] = x.split(' '); return { type, name }; });
const domain = (core) => ({ chainId: CHAIN_ID, verifyingContract: getAddress(core) });
/** What a post-quantum key signs. generation comes from the Safe's state, so nothing signed for earlier keys comes back. */
export const decisionTypedData = (core, { safe, policy, generation = 0, action, subject, validUntil }) => ({
  domain: domain(core), primaryType: 'Decision', types: { Decision: field('address safe,address policy,uint32 generation,uint8 action,bytes32 subject,uint48 validUntil') },
  message: { safe, policy, generation, action: ACTION[action], subject, validUntil },
});
export const decisionDigest = (core, d) => hashTypedData(decisionTypedData(core, d));
/** What owners sign, off-chain, to announce an exit. deadline: at most 7 days ahead, or the contract refuses it. */
export const escapeTypedData = (core, { safe, newPolicy, since, deadline }) => ({
  domain: domain(core), primaryType: 'Escape', types: { Escape: field('address safe,address newPolicy,uint256 since,uint48 deadline') }, message: { safe, newPolicy, since, deadline },
});

// ---------------------------------------------------------------------------------------------------------------- keys
/**
 * @param phones [{ publicKey, account? }] in any order  @param paper SLH-DSA public key
 * @returns the exact bytes `enroll` publishes, with phones in the order that signature bitmaps refer to
 */
export function makePolicy(core, { safe, threshold, phones, paper }) {
  const list = phones.map((p) => ({ publicKey: p.publicKey.toLowerCase(), account: getAddress(p.account || zeroAddress), id: keccak256(p.publicKey) })).sort((a, b) => (hexToBigInt(a.id) < hexToBigInt(b.id) ? -1 : 1));
  if (!list.length || list.length > 8 || threshold < 1 || threshold > list.length || new Set(list.map((p) => p.id)).size !== list.length || list.some((p) => size(p.publicKey) !== KEY) || size(paper) !== 32) throw new Error('bad key set');
  const body = concat([getAddress(safe), toHex(threshold, { size: 1 }), toHex(list.length, { size: 1 }), paper, ...list.flatMap((p) => [p.account, p.publicKey])]);
  const init = concat(['0x61', toHex(size(body) + 1, { size: 2 }), '0x80600a3d393df300', body]);
  return { address: getContractAddress({ opcode: 'CREATE2', from: core, salt: zeroHash, bytecode: init }), body, safe: getAddress(safe), threshold, phones: list, paper };
}
/** Reads a key set back from its on-chain code and proves that the address really commits to it. Null when it does not. */
export function readPolicy(core, address, code) {
  try {
    if (!code || size(code) < 1 + HEAD) return null;
    const b = slice(code, 1), n = Number(slice(b, 21, 22));
    if (size(b) !== HEAD + n * ENTRY) return null;
    const phones = Array.from({ length: n }, (_, i) => ({ account: slice(b, HEAD + i * ENTRY, HEAD + i * ENTRY + 20), publicKey: slice(b, HEAD + i * ENTRY + 20, HEAD + (i + 1) * ENTRY) }));
    const p = makePolicy(core, { safe: slice(b, 0, 20), threshold: Number(slice(b, 20, 21)), phones, paper: slice(b, 22, 54) });
    return p.address === getAddress(address) ? p : null;
  } catch { return null; }
}
export const enrollTypedData = (core, p) => decisionTypedData(core, { safe: p.safe, policy: p.address, action: 'enroll', subject: zeroHash, validUntil: 0 });
export const enrollDigest = (core, p) => hashTypedData(enrollTypedData(core, p));
/** phoneProofs: { [publicKey]: signature } */
export const enrollCall = (p, paperProof, phoneProofs) => encode('enroll', [p.body, concat([paperProof, ...p.phones.map((x) => phoneProofs[x.publicKey])])]);

const okxTypes = { SmartWalletMessage: field('bytes32 hash,uint48 validUntil,address walletImpl') };
/** What the owner of an OKX post-quantum account signs around our digest. */
export const okxTypedData = (account, digest, validUntil, walletImpl) => ({ domain: { name: 'XLayerPQCWallet', version: '1.0.0', chainId: CHAIN_ID, verifyingContract: getAddress(account) }, primaryType: 'SmartWalletMessage', types: okxTypes, message: { hash: digest, validUntil, walletImpl } });

/** by: 'paper' with one signature, or phones as [{ publicKey, signature }]. OKX signatures already carry their 26-byte prefix. */
export function makeProof(policy, validUntil, by, signatures) {
  const until = toHex(validUntil, { size: 6 });
  if (by === 'paper') { if (size(signatures) !== PAPER_SIG) throw new Error('bad signature'); return concat(['0x00', until, signatures]); }
  let map = 0;
  const parts = [];
  policy.phones.forEach((p, i) => {
    const s = signatures.find((x) => x.publicKey.toLowerCase() === p.publicKey);
    if (!s) return;
    if (size(s.signature) !== SIG + (p.account === zeroAddress ? 0 : 26)) throw new Error('bad signature');
    map |= 1 << i; parts.push(s.signature);
  });
  if (!parts.length || parts.length !== signatures.length) throw new Error('a signature is not from this key set');
  return concat([toHex(map, { size: 1 }), until, ...parts]);
}
/** For ERC-1271: owner signatures, then the proof, then its length. */
export const messageSignature = (ownerSignatures, proof) => concat([ownerSignatures, proof, toHex(size(proof), { size: 2 }), '0x43537632']);
export const transactionsSubject = (hashes) => (hashes.length === 1 ? hashes[0] : keccak256(concat(hashes)));
export const vetoSubject = (state) => pad(toHex(Math.max(state.lastJoint, state.vetoedAt)));

// ------------------------------------------------------------------------------------------------------------ Safe calls
export const execCall = (tx, signatures) => safeCall('execTransaction', [tx.to, tx.value, tx.data, tx.operation, tx.safeTxGas, tx.baseGas, tx.gasPrice, tx.gasToken, tx.refundReceiver, signatures]);
/** Reads an execTransaction call back: the transaction (its number is not in the call) and its signatures, each on its own. Null when it is something else. */
export function readExec(data, nonce) {
  try {
    const d = decodeFunctionData({ abi: safeAbi, data });
    if (d.functionName !== 'execTransaction') return null;
    const [to, value, body, operation, safeTxGas, baseGas, gasPrice, gasToken, refundReceiver, s] = d.args;
    return { tx: parseTx({ to, value, data: body, operation, safeTxGas, baseGas, gasPrice, gasToken, refundReceiver, nonce }), signatures: unpackSignatures(s).map((signature) => ({ signature })) };
  } catch { return null; }
}
/** The same for a call that was sent: to the Safe itself, or through Countersign's `execute`. */
export function readSent(data, nonce) {
  let inner = null;
  try { const d = decodeFunctionData({ abi, data }); if (d.functionName === 'execute') inner = d.args[3]; } catch { /* it went to the Safe */ }
  return readExec(inner || data, nonce);
}
export const batch = (calls) => (calls.length === 1 ? { to: calls[0].to, value: calls[0].value || 0n, data: calls[0].data || '0x', operation: calls[0].operation || 0 } : {
  to: MULTISEND, value: 0n, operation: 1, data: safeCall('multiSend', [concat(calls.map(({ to, value = 0n, data = '0x' }) => concat(['0x00', to, pad(toHex(value)), pad(toHex(size(data))), data])))]),
});
/** The calls that turn protection on. The order matters: `configure` checks everything before it. */
export const installCalls = (core, handler, safe, policy, version) => [
  { to: safe, data: safeCall('setFallbackHandler', [handler]) }, { to: safe, data: safeCall('setGuard', [core]) },
  ...(version === '1.5.0' ? [{ to: safe, data: safeCall('setModuleGuard', [core]) }] : []), { to: core, data: encode('configure', [policy]) },
];
/** Turning protection off. The previous handler comes back so that ordinary off-chain signatures keep working. */
export const removeCalls = (safe, version, handler = '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99') => [
  { to: safe, data: safeCall('setFallbackHandler', [handler]) }, ...(version === '1.5.0' ? [{ to: safe, data: safeCall('setModuleGuard', [zeroAddress]) }] : []), { to: safe, data: safeCall('setGuard', [zeroAddress]) },
];

/** Ends a regular payment. rule is what `rules(id)` returned: [cap, used, window, lastDay, period]. */
export const stopCall = (core, a, rule) => ({ to: core, data: a.kind === 'budget' ? encode('setPayee', [a.token, a.to, 0n, rule[4], rule[3]]) : encode('setOrder', [a.call.to, a.call.value, a.call.data, a.call.operation, 0n, rule[4], rule[3]]) });
/**
 * For core/decode.js: names Countersign's own calls so that a phone can show them. Unknown bytes stay unknown. The setup calls are
 * named only when they go to the Safe itself: the same bytes sent to a stranger's contract are not setup, and stay blocked.
 */
export const namer = (core, handler, describeBatch) => ({ to, value, data, safe }) => {
  if (value !== 0n) return null;
  const own = (abi_, names) => { try { const d = decodeFunctionData({ abi: abi_, data }); return names.includes(d.functionName) && encodeFunctionData({ abi: abi_, functionName: d.functionName, args: d.args }).toLowerCase() === data.toLowerCase() ? d : null; } catch { return null; } };
  const ours = data === '0x' ? null : unknownCall({ to, value, data }); // no other call to Countersign's own contracts is ever explained
  if (getAddress(to) === getAddress(handler)) return ours;
  if (getAddress(to) !== getAddress(core)) {
    if (!safe || getAddress(to) !== getAddress(safe)) return null;
    const d = own(safeAbi, ['setGuard', 'setModuleGuard', 'setFallbackHandler']);
    if (d && getAddress(d.args[0]) === getAddress(d.functionName === 'setFallbackHandler' ? handler : core)) return { kind: 'install', part: d.functionName, target: getAddress(to) };
    if (d?.functionName === 'setModuleGuard' && d.args[0] === zeroAddress) return { kind: 'removeModuleGuard', target: getAddress(to) };
    return null;
  }
  const d = own(abi, ['configure', 'setPayee', 'setOrder']);
  if (!d) return ours;
  if (d.functionName === 'configure') return { kind: 'keys', policy: d.args[0] };
  if (d.functionName === 'setPayee') { const [token, payee, cap, period, lastDay] = d.args; return { kind: 'budget', token, to: payee, cap, period: PERIODS[period], lastDay }; }
  const [oTo, oValue, oData, operation, runs, period, lastDay] = d.args;
  return { kind: 'order', runs, period: PERIODS[period], lastDay, call: { to: getAddress(oTo), value: oValue, data: oData, operation }, inner: describeBatch?.({ to: getAddress(oTo), value: oValue, data: oData, operation }) || null };
};

// ------------------------------------------------------------------------------------------------------------- decisions
/** Unpacks a stored decision. */
export const readDecision = (word, now) => { const n = BigInt(word), until = Number(n & 0xffffffffffffn), paper = !!(n >> 48n & 1n), noPhone = !!(n >> 49n & 1n), noPaper = !!(n >> 50n & 1n); return { approved: until >= now && !noPaper && (paper || !noPhone), until, paper, refusedByPhone: noPhone, refusedByPaper: noPaper }; };
/** Where a queued exit stands. The contract's own rules: NOTICE 7 days, QUIET 30 days, WINDOW 7 days, VETO_LIFE 30 days. */
export function readExit(state, escape, now) {
  const DAY = 86400, floor = Math.max(state.lastJoint, state.vetoedAt), contested = state.contestedSince > state.lastJoint;
  const live = state.policy !== zeroAddress && escape.queuedAt > floor && now <= escape.readyAt + 7 * DAY;
  return { live, newPolicy: escape.newPolicy, readyAt: escape.readyAt, endsAt: escape.readyAt + 7 * DAY, usable: live && now >= escape.readyAt, contested, rulesFrozen: contested, vetoEndsAt: contested ? state.contestedSince + 30 * DAY : null, canVeto: !contested || now <= state.contestedSince + 30 * DAY, since: BigInt(floor), earliest: Math.max(now + 7 * DAY, state.lastJoint + 30 * DAY) };
}
/** Seven words two people can compare aloud: the first 77 bits of the policy address hash. A key set has free bytes, so with few words someone could search for a set that shows the same ones. */
export const fingerprint = (policy, words) => { let n = hexToBigInt(slice(keccak256(getAddress(policy)), 0, 10)) >> 3n; const out = []; for (let i = 0; i < 7; i++) { out.unshift(words[Number(n & 2047n)]); n >>= 11n; } return out; };
export const ruleId = { payee: (safe, gen, token, to) => keccak256(encodeAbiParameters(field('address a,uint256 b,address c,address d'), [safe, BigInt(gen), token, to])), order: (safe, gen, x) => keccak256(encodeAbiParameters(field('address a,uint256 b,address c,uint256 d,bytes32 e,uint8 f'), [safe, BigInt(gen), x.to, x.value, keccak256(x.data), x.operation])) };
