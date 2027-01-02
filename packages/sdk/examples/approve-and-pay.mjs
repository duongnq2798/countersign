// From an ordinary Safe to an approved payment, on a private copy of X Layer. Nothing leaves your computer. Start the chain in a clone
// of https://github.com/duongnq2798/countersign (npm install, then PORT=9071 node scripts/devchain.mjs) and give its address here:
//   node approve-and-pay.mjs http://127.0.0.1:9071
import { createPublicClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { approvalKeyFromSeed, createCountersign, paperKeyFromSeed } from 'countersign-pq';

const client = createPublicClient({ transport: http(process.argv[2] ?? 'http://127.0.0.1:9071', { timeout: 60_000 }) });
const chain = await client.request({ method: 'dev_info' }); // the private chain makes a test Safe and test owners when it starts
const owners = chain.owners.slice(0, 2).map((o) => privateKeyToAccount(o.key)), { safe } = chain;
const countersign = createCountersign({ client, contracts: { countersign: chain.core, handler: chain.handler } });
// This package never sends anything, so here is the part that your wallet or bot does.
const send = async (call) => { const hash = await client.request({ method: 'eth_sendTransaction', params: [{ from: owners[0].address, to: call.to, data: call.data }] }); return (await client.request({ method: 'eth_getTransactionReceipt', params: [hash] })).status === '0x1'; };
const ownersSign = (tx) => Promise.all(owners.map((o) => o.signTypedData(countersign.ownerTypedData(safe, tx))));

// Turn protection on: publish the keys, then the owners sign one transaction.
const phone = approvalKeyFromSeed(crypto.getRandomValues(new Uint8Array(32))), paper = paperKeyFromSeed(crypto.getRandomValues(new Uint8Array(48)));
const keySet = countersign.createKeySet({ safe, approvers: [phone.publicKey], paperKey: paper.publicKey, approvalsNeeded: 1 });
await send(await countersign.buildEnroll(keySet, [phone, paper].map((key) => countersign.signKeySet(keySet, key))));
const protect = await countersign.buildProtect(safe, keySet);
await send(await countersign.buildRun(safe, protect, await ownersSign(protect)));
console.log('Protected:', (await countersign.getSafe(safe)).protected);

// The owners alone cannot pay any more.
const payment = await countersign.buildPayment(safe, { to: '0x000000000000000000000000000000000000dEaD', amount: '12.5', token: 'USDT0' }), signatures = await ownersSign(payment);
console.log('Owners alone:', (await countersign.simulate(await countersign.buildRun(safe, payment, signatures))).reason);

// Read it, decide, approve, pay.
const { lines, understood, payments } = await countersign.explain(safe, payment);
console.log(lines.join('\n'));
if (!understood || payments.length !== 1 || payments[0].amount > 100_000000n) throw new Error('not what this approver agrees to');
const approval = await countersign.signApproval(safe, payment, phone);
console.log('Paid:', await send(await countersign.buildExecute(safe, payment, { approvals: approval, signatures })));
