// A second approver: the key sets, what the new device hands over, and how it is found again on X Layer.
import * as C from '../core/countersign.js';
import { canAdd, packKey, readKey, sentBy, withOnly, withSecond } from '../core/second.js';
import { mlDsaKey, mlDsaVerify } from '../core/pqc.js';
import { zeroAddress } from 'viem';
let ok = 0, all = 0; const is = (n, v, x = '') => { all++; if (v) ok++; console.log(`${v ? 'pass' : 'FAIL'} ${n}`, v ? '' : x); };
const CORE = '0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e', SAFE = '0x0fd93e1e27B2599207726e59456E13b76645c4da', PAPER = '0x' + '5c'.repeat(32), key = (n) => mlDsaKey(new Uint8Array(32).fill(n));
const a = key(1), b = key(2), thief = key(3), one = C.makePolicy(CORE, { safe: SAFE, threshold: 1, phones: [{ publicKey: a.publicKey }], paper: PAPER }), both = withSecond(CORE, one, b.publicKey);
is('one key can get a second', canAdd(one)); is('two cannot get a third', !canAdd(both)); is('a key held by an OKX account stays alone', !canAdd({ ...one, phones: [{ ...one.phones[0], account: SAFE }] })); is('no keys, no second', !canAdd(null));
is('both keys are in it', both.phones.length === 2 && [a, b].every((k) => both.phones.some((p) => p.publicKey === k.publicKey))); is('either is enough', both.threshold === 1); is('the paper key stays', both.paper === PAPER); is('no account is named', both.phones.every((p) => p.account === zeroAddress));
is('both devices work out the same address', withSecond(CORE, C.readPolicy(CORE, one.address, '0x00' + one.body.slice(2)), b.publicKey).address === both.address);
let twice = false; try { withSecond(CORE, one, a.publicKey); } catch { twice = true; } is('the same key never counts twice', twice);
is('back to one is the first set again', withOnly(CORE, both, a.publicKey).address === one.address); is('or the other one', withOnly(CORE, both, b.publicKey).phones[0].publicKey === b.publicKey);
const digest = C.enrollDigest(CORE, both), sig = b.sign(digest), sent = packKey(b.publicKey, sig), got = readKey(sent);
is('what was sent is read back', got.publicKey === b.publicKey && got.signature === sig); is('its signature holds', mlDsaVerify(got.publicKey, digest, got.signature)); is('not for the keys of another Safe', !mlDsaVerify(got.publicKey, C.enrollDigest(CORE, { ...both, safe: CORE }), got.signature));
for (const x of ['0x', undefined, sent + '00', sent.slice(0, -2)]) is(`not a key: ${String(x).length} characters`, readKey(x) === null);
is('a thief who sends a key of his own changes the seven words', withSecond(CORE, one, thief.publicKey).address !== both.address);

// The chain as two nodes tell it. `at`: in which block each transaction stands.
const ME = '0x' + 'e1'.repeat(20), HEAD = 80_000_000; let asked = 0;
const chain = (list, behind = 0) => async (m, [x, y]) => { asked++; const head = HEAD - behind; if (m === 'eth_blockNumber') return '0x' + HEAD.toString(16); if (m === 'eth_getTransactionCount') { if (Number(y) > head) throw new Error('unknown block'); return '0x' + list.filter((t) => t.at <= Number(y)).length.toString(16); } return { transactions: [{ from: '0x' + '99'.repeat(20), input: '0xdead' }, ...list.filter((t) => t.at === Number(x)).map((t) => ({ from: ME.toUpperCase().replace('0X', '0x'), input: t.data }))] }; };
const read = async (list, from = HEAD - 90_000, behind) => { const out = []; asked = 0; for await (const x of sentBy(chain(list, behind), ME, from)) out.push(x.input); return out.join(); };
is('nothing sent yet', await read([]) === ''); is('and that costs two questions', asked === 2, asked);
is('found after a day', await read([{ at: HEAD - 80_000, data: '0x01' }]) === '0x01'); is('with few questions', asked < 25, asked);
is('in the newest block', await read([{ at: HEAD, data: '0x01' }]) === '0x01'); is('in the very first block', await read([{ at: HEAD - 90_000, data: '0x01' }]) === '0x01');
is('the newest first', await read([{ at: HEAD - 900, data: '0x01' }, { at: HEAD - 30, data: '0x02' }]) === '0x02,0x01'); is('two in one block, each once', await read([{ at: HEAD - 900, data: '0x01' }, { at: HEAD - 30, data: '0x02' }, { at: HEAD - 30, data: '0x03' }]) === '0x03,0x02,0x01');
let failed = false; try { await read([{ at: HEAD - 5, data: '0x01' }], HEAD - 90_000, 3); } catch { failed = true; } is('a node that is behind is an error, never "nothing"', failed);
console.log(`second approver ${ok}/${all} passed`); process.exit(ok === all ? 0 : 1);
