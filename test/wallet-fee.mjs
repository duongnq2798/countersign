// The fee this app proposes to an owner's wallet. No network: the node and the wallet are played here.
import { registerHooks } from 'node:module';
registerHooks({ load: (url, ctx, next) => next(url, url.endsWith('.json') ? { ...ctx, importAttributes: { type: 'json' } } : ctx) });
const { connect } = await import('../src/console/wallet.js');
let n = 0, bad = 0; const is = (label, ok) => { n++; if (!ok) bad++; console.log(ok ? 'pass' : 'FAIL', label); };
const ME = '0x44f09F814F4Ef36D4d7Eaca91Cceb6C016DC396b', TO = '0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e';
let node = '0x1312d01', sent = [], answer = () => '0xhash', chain = '0xc4';
globalThis.fetch = async (_, { body }) => { const q = JSON.parse(body), one = (x) => ({ jsonrpc: '2.0', id: x.id, ...(x.method === 'eth_gasPrice' && node ? { result: node } : { error: { code: 1, message: 'down' } }) }); return { ok: true, status: 200, json: async () => (Array.isArray(q) ? q.map(one) : one(q)) }; };
const provider = { request: async ({ method, params }) => { if (method === 'eth_requestAccounts') return [ME]; if (method === 'eth_chainId') return chain; if (method === 'eth_sendTransaction') { sent.push(params[0]); return answer(params[0]); } throw new Error(method); } };
const wallet = await connect({ name: 'Test', provider });
const go = async () => { sent = []; try { return await wallet.send(TO, '0x12', '0x5'); } catch (e) { return e; } };

await go();
is('the network\'s price is proposed: at most twice of it, and a quarter as the tip', BigInt(sent[0].maxFeePerGas) === 40000002n && BigInt(sent[0].maxPriorityFeePerGas) === 5000000n);
is('what is sent did not change', sent[0].to === TO && sent[0].data === '0x12' && sent[0].value === '0x5' && sent[0].chainId === '0xc4' && sent.length === 1);
answer = (t) => { if (t.maxFeePerGas) throw Object.assign(new Error('no'), { code: -32602 }); return '0xhash'; };
is('a wallet that takes no such fee is asked once more without it', await go() === '0xhash' && sent.length === 2 && !('maxFeePerGas' in sent[1]) && sent[1].value === '0x5');
answer = () => { throw Object.assign(new Error('no'), { code: 4001 }); };
is('a person who says no is not asked again', (await go()).code === 4001 && sent.length === 1);
answer = () => '0xhash'; node = null;
is('without a price the wallet decides, as before', await go() === '0xhash' && sent.length === 1 && !('maxFeePerGas' in sent[0]));
console.log(`wallet fee ${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
