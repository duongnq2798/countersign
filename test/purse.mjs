// The fee purse never pays twice and never sends what it cannot afford.
import { keccak256, parseTransaction, recoverTransactionAddress } from 'viem';
const mem = new Map(); globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
const { newPurse, purse, sendFromPurse, takePurse } = await import('../src/console/purse.js');
let ok = 0, all = 0; const is = (n, v) => { all++; if (v) ok++; console.log(`${v ? 'pass' : 'FAIL'} ${n}`); };
const T = '0x' + '11'.repeat(20);
const net = (o = {}) => { const s = { sent: [], tries: 0 }; return Object.assign(async (m, p) => {
  if (m === 'eth_getBalance') return o.balance ?? '0x5af3107a4000'; if (m === 'eth_estimateGas') return '0x30d40'; if (m === 'eth_gasPrice') return '0x1312d01';
  if (m === 'eth_getTransactionCount') return s.tries ? '0x6' : '0x5'; if (m === 'eth_getTransactionByHash') return o.known ? {} : null;
  if (m === 'eth_sendRawTransaction') { s.tries++; if (o.fail && s.tries <= (o.times ?? 1)) throw new Error(o.fail); s.sent.push(p[0]); return keccak256(p[0]); }
}, { s }); };
is('the same key every time', purse().address === purse().address);
is('an empty purse sends nothing', (await sendFromPurse(net({ balance: '0x0' }), T, '0x')) === null);
let n = net({ balance: '0x1' }); is('too little sends nothing', (await sendFromPurse(n, T, '0x')) === null && !n.s.tries);
n = net(); let h = await sendFromPurse(n, T, '0xabcd'); const tx = parseTransaction(n.s.sent[0]);
is('sends exactly this call, with no money in it', tx.to === T && tx.data === '0xabcd' && !tx.value && tx.chainId === 196 && tx.nonce === 5 && h === keccak256(n.s.sent[0]));
is('limit and price have a quarter to spare', tx.gas === 250000n && tx.gasPrice === 25000001n);
n = net({ fail: 'nonce too low', known: true }); h = await sendFromPurse(n, T, '0x'); is('an answer that was lost is not paid again', h && n.s.tries === 1);
n = net({ fail: 'already known' }); is('already known counts as sent', (await sendFromPurse(n, T, '0x')) && n.s.tries === 1);
n = net({ fail: 'nonce too low' }); await sendFromPurse(n, T, '0x'); is('a stale number is read again', n.s.sent.length === 1 && parseTransaction(n.s.sent[0]).nonce === 6);
n = net({ fail: 'transaction underpriced', times: 9 }); is('any other refusal is reported', await sendFromPurse(n, T, '0x').then(() => false, () => n.s.tries === 1));
// A purse that came with a code from the computer.
const mine = purse().address, gift = newPurse(), line = () => JSON.parse(mem.get('countersign/2/fees/next') || '[]'), rich = (a) => { const r = net(); return Object.assign(async (m, p) => (m === 'eth_getBalance' ? (p[0] === a ? '0x5af3107a4000' : '0x0') : r(m, p)), { s: r.s }); };
takePurse('0x12'); takePurse('nonsense'); takePurse(undefined); is('a damaged key is not taken', purse().address === mine && !line().length);
takePurse(gift.key); takePurse(gift.key); is('the same gift is taken once, and the own purse stays', purse().address === mine && line().length === 1);
n = rich(mine); is('the own purse pays while it can', (await sendFromPurse(n, T, '0x')) && n.s.sent.length === 1 && (await recoverTransactionAddress({ serializedTransaction: n.s.sent[0] })) === mine);
n = rich(gift.address); is('the gift pays when the own purse is empty', (await sendFromPurse(n, T, '0x')) && n.s.sent.length === 1 && (await recoverTransactionAddress({ serializedTransaction: n.s.sent[0] })) === gift.address);
is('a gift never becomes the purse that is shown and filled', purse().address === mine && line().length === 1);
is('with both empty nothing is sent and both are kept', (await sendFromPurse(net({ balance: '0x0' }), T, '0x')) === null && line().length === 1);
mem.clear(); takePurse(gift.key); is('a new phone makes a purse of its own too', purse().address !== gift.address && line().length === 1);
console.log(`purse ${ok}/${all} passed`); if (ok !== all) process.exit(1);
