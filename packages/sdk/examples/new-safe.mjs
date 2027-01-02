// Plans a new protected Safe with keys made on the spot, and asks X Layer whether it would take it. Nothing is sent and nothing is
// created: the keys are forgotten when this ends. Needs no account and no OKB.
//   node new-safe.mjs
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { approvalKeyFromSeed, createCountersign, paperKeyFromSeed } from 'countersign-pq';

const countersign = createCountersign(), random = (n) => crypto.getRandomValues(new Uint8Array(n));
const owners = [1, 2].map(() => privateKeyToAccount(generatePrivateKey()));

// 1. The address is known before the Safe exists, and the approval keys are made for exactly this address.
const plan = countersign.planSafe({ owners: owners.map((o) => o.address), ownerThreshold: 2 });
const approver = approvalKeyFromSeed(random(32)), paper = paperKeyFromSeed(random(48));
const keySet = countersign.createKeySet({ safe: plan.address, approvers: [approver.publicKey], paperKey: paper.publicKey, approvalsNeeded: 1 });
console.log(`The Safe will be ${plan.address}\nCheck words: ${keySet.checkWords.join(' ')}`);

// 2. Every key signs that it belongs to the set, and the first owner signs the setup.
const memberships = [approver, paper].map((key) => countersign.signKeySet(keySet, key));
const setup = countersign.buildNewSafeSetup(plan, keySet);
const signature = await owners[0].signTypedData(countersign.ownerTypedData(plan.address, setup));

// 3. One call does everything. Any wallet with a little OKB could send it.
const call = await countersign.buildCreateSafe(plan, keySet, { memberships, signature });
console.log(`Call to ${call.to} with ${(call.data.length - 2) / 2} bytes`);
console.log('X Layer would take it:', (await countersign.simulate(call)).ok);
