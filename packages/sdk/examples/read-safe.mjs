// How a Safe on X Layer is protected, and what a payment from it would need. Reads only: no key, nothing is sent.
//   node read-safe.mjs 0xYourSafe
import { createCountersign } from 'countersign-pq';

const countersign = createCountersign();
const safe = await countersign.getSafe(process.argv[2] ?? '0x0fd93e1e27B2599207726e59456E13b76645c4da'); // our own test Safe

console.log(`Safe ${safe.address}, version ${safe.version}, next number ${safe.nonce}`);
console.log(`Owners: ${safe.ownerThreshold} of ${safe.owners.length} must sign`);
if (!safe.protected) console.log('Not protected by Countersign');
else {
  console.log(`Protected. ${safe.approvalsNeeded} of ${safe.keySet.approvers.length} approvers must approve, or the paper key alone`);
  console.log(`Check words: ${safe.keySet.checkWords.join(' ')}`);
  console.log(safe.exit ? `AN EXIT IS ANNOUNCED. It can be used from ${new Date(safe.exit.readyAt * 1000).toISOString()}` : 'No exit is announced');
}

// A payment that exists only here. Nobody has signed it, so this lists everything it would need.
const payment = await countersign.buildPayment(safe, { to: safe.owners[0], amount: '0.000001', token: 'OKB' });
const { explanation, ready, missing } = await countersign.check(safe, payment);
console.log(`\n${explanation.lines.join('\n')}\nCan run now: ${ready}`);
for (const m of missing) console.log(`- ${m.text}`);
