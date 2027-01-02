# countersign-pq

JavaScript package for working with [Countersign](https://countersignpq.com) on X Layer mainnet. Countersign adds a second lock to a Safe multisig: after the owners have signed, a post-quantum key must approve the exact payment, and X Layer's own ML-DSA-65 and SLH-DSA verifiers check it.

With this package an app, a bot or a script can read how a Safe is protected, explain a payment, approve or refuse it, set protection up, and watch for trouble.

- **It never sends anything.** Every `build…` method gives back either a Safe transaction for the owners to sign, or `{ to, data, value }` for any wallet to send.
- **It keeps nothing.** A key lives in memory for as long as you hold it. Nothing is stored or logged.
- **It is not audited**, and neither is the contract. Use small amounts.

## Install

It is not on npm yet. Build it from a clone:

```sh
git clone https://github.com/duongnq2798/countersign
cd countersign/packages/sdk
npm install
npm pack
```

Then, in your own project:

```sh
npm install /path/to/countersign/packages/sdk/countersign-pq-0.1.0.tgz viem
```

It needs Node.js 20.19 or newer and is an ES module with TypeScript types. The package called `countersign-sdk` on npm belongs to somebody else and has nothing to do with this.

## Quick start

This runs as it is. It needs no key and no account.

```js
import { createCountersign } from 'countersign-pq';

const countersign = createCountersign(); // X Layer mainnet, through its public nodes
const safe = await countersign.getSafe('0x0fd93e1e27B2599207726e59456E13b76645c4da'); // our own test Safe

console.log(safe.protected, safe.approvalsNeeded, safe.ownerThreshold); // true 1 2

const payment = await countersign.buildPayment(safe, { to: safe.owners[0], amount: '12.5', token: 'USDT0' });
const { explanation, ready, missing } = await countersign.check(safe, payment);

console.log(explanation.lines); // [ 'Pay 12.5 USDT0 to 0x192EF0972fac75C0496F608158020F3f27cb4AeD' ]
console.log(ready, missing.map((m) => m.text)); // false, and what is still missing
```

To use your own node, give it a viem client: `createCountersign({ client })`.

## Approve a payment

Approving takes three things: the whole owner threshold, the approval, and somebody who sends the call and pays the fee. It does not matter who that is.

```js
import { approvalKeyFromSeed } from 'countersign-pq';

// 1. What is waiting? Safe's own service lists it. Every hash and owner signature is worked out again here.
const { transactions } = await countersign.waiting(safe);
const { transaction, signatures } = transactions[0];

// 2. Read it and decide. The package knows what a payment does, not whether it is right.
const { understood, payments, changes } = await countersign.explain(safe, transaction);
if (!understood || changes.length || !payments.every((p) => p.to === EXPECTED_PAYEE && p.amount <= LIMIT)) throw new Error('no');

// 3. Approve exactly this transaction, for one hour.
const key = approvalKeyFromSeed(seed); // 32 random bytes that you keep
const approval = await countersign.signApproval(safe, transaction, key, { validFor: 3600 });
key.wipe();

// 4. Approve and pay in one call. Your wallet sends it.
const call = await countersign.buildExecute(safe, transaction, { approvals: approval, signatures });
console.log(await countersign.simulate(call)); // { ok: true, reason: null, meaning: null }
await walletClient.sendTransaction(call);
```

- **Several approvers.** When `safe.approvalsNeeded` is 2, one call must carry both signatures. An approval is plain JSON without a secret, so the first approver can hand it to the second, who signs with `{ joins: first }`. Then give `buildExecute` both: `approvals: [first, second]`.
- **The paper key** approves alone. `paperKeyFromWords` reads the 24 words that the app prints, `paperKeyFromSeed` takes 48 bytes. Signing with it takes a second or more and blocks the thread, so use a worker in a browser.
- **Approve now, run later.** `buildApprove` records an approval for one or several transactions. The owners then run them from any wallet with `buildRun`, or from Safe's own app.
- **Say no.** `signRefusal` and `buildRefuse` refuse one transaction for good. One approver is enough. The paper key can still approve what an approver refused, and owners can still send a payment that fits a budget.
- **Stop an exit.** When `safe.exit` is set and your team did not announce it, use `signObjection` and `buildVeto`. This also freezes budgets and payrolls until the next approved transaction.

`signApproval` refuses to sign a transaction that it does not fully understand, such as a call to an unknown contract. Requests to administer a contract (owners, roles, pausing), which the app can explain, count as not understood here.

**If a program holds the key**, whoever controls that program holds an approver. The second lock then only helps against somebody who has the owners' keys and not your server. Check payee and amount against something the owners cannot change, and keep the paper key somewhere else.

## Budgets and payrolls

Both are rules that are approved once. Inside them the owners pay alone, with `buildPayment` and `buildRun`.

```js
// Up to 500 USDT0 each month for one payee.
const budget = await countersign.buildBudget(safe, { token: 'USDT0', to: payee, limit: '500', period: 'month', until: '2027-12-31' });

// This exact list, once each month.
const payments = [{ to: alice, amount: '1200', token: 'USDT0' }, { to: bob, amount: '900', token: 'USDT0' }];
const payroll = await countersign.buildPayroll(safe, { payments, period: 'month', until: '2027-12-31' });

(await countersign.getBudget(safe, { token: 'USDT0', to: payee }))?.left; // once it was approved and ran
(await countersign.getPayroll(safe, payments))?.left;
```

`buildBudget` and `buildPayroll` give a Safe transaction that the owners sign and an approver approves, like a payment. A payroll run must have the same payments in the same order. `listRules` finds every rule of a Safe by reading its events, which takes about a minute for each day since `fromBlock` on the public nodes.

## Protect a Safe

```js
import { paperKeyFromSeed } from 'countersign-pq';

const keySet = countersign.createKeySet({ safe: address, approvers: [approver.publicKey], paperKey: paper.publicKey, approvalsNeeded: 1 });
// Every key signs once. Keys on other devices do this there: compare keySet.checkWords first.
const memberships = [approver, paper].map((key) => countersign.signKeySet(keySet, key));
await walletClient.sendTransaction(await countersign.buildEnroll(keySet, memberships));

const protect = await countersign.buildProtect(address, keySet);
// Each owner signs: wallet.signTypedData(countersign.ownerTypedData(address, protect))
await walletClient.sendTransaction(await countersign.buildRun(address, protect, ownerSignatures));
```

**Keep the seeds before you send the second call.** Once protection is on, a Safe without its approval keys can be freed only by its owners, after a public wait of at least 7 days and at least 30 days after the last approval.

A new Safe that is protected from its first moment takes one owner signature and one call: see [`examples/new-safe.mjs`](examples/new-safe.mjs).

## Watch a Safe

```js
const stop = countersign.watch(safe, {
  onEvent: (e) => { if (e.urgent) alertTheTeam(e.text); },
  onBlock: (block) => remember(block), // start again with fromBlock: block + 1
  onError: (e) => console.error(e.message), // it goes on by itself
});
```

`urgent` is true when protection or its keys changed, and when an exit was announced, used or objected to. `getEvents` reads a stretch of the past.

## Everything it has

`safe` is an address, or what `getSafe` gave. Methods that build or sign read the Safe again, so an old answer does no harm.

| Method | What you get |
|---|---|
| `getSafe(safe)` | Owners, threshold, next number, approval keys, how many approvals, a pending exit, objections |
| `getDecision(safe, hash)` | The approval or refusal that is stored for a transaction |
| `getBudget(safe, { token, to })`, `getPayroll(safe, payments)` | Limit, used and left, or null |
| `listRules(safe, { fromBlock })` | All budgets and payrolls that are set now |
| `getToken(token)` | A token by name or address. `unlisted` marks one that is not on our list |
| `waiting(safe)` | Transactions that wait in Safe's own service, and the first free number |
| `explain(safe, transaction)` | Payments, totals, other changes, one line of English for each step, and whether all of it was understood |
| `check(safe, transaction, { signatures })` | The same, and whether it can run now or what is missing |
| `simulate(call)`, `simulate([calls])` | Whether X Layer would take it, with the contract's own reason. Nothing is sent |
| `buildPayment`, `buildCancel` | A Safe transaction for the owners |
| `buildBudget`, `buildEndBudget`, `buildPayroll`, `buildEndPayroll` | The same, for rules |
| `buildProtect`, `buildChangeKeys`, `buildUnprotect` | The same, for protection |
| `ownerTypedData(safe, transaction)` | What an owner's wallet signs |
| `signApproval`, `signRefusal`, `signObjection` | An `Approval`: plain JSON with one post-quantum signature |
| `buildExecute`, `buildApprove`, `buildRefuse`, `buildVeto` | The call to Countersign |
| `buildRun(safe, transaction, signatures)` | The Safe's own call, for what needs no new approval |
| `createKeySet`, `signKeySet`, `buildEnroll` | Approval keys, and the call that publishes them |
| `planSafe`, `buildNewSafeSetup`, `buildCreateSafe` | A new protected Safe |
| `getEvents`, `watch` | The contract's events for one Safe |

Amounts are strings such as `'12.5'` or `bigint` in the smallest units, never JavaScript numbers. Times are Unix seconds. Errors are `CountersignError` with a stable `code`, such as `not-enough-owners` or `not-understood`.

## Examples

In [`examples`](examples). The first three use X Layer mainnet, only read, and need no key.

| | |
|---|---|
| `node read-safe.mjs 0xYourSafe` | How a Safe is protected, and what a payment would need |
| `node watch-safe.mjs 0xYourSafe` | What happened, and what happens now |
| `node new-safe.mjs` | Plans a protected Safe with throwaway keys and asks X Layer whether it would take it |
| `node approve-and-pay.mjs` | The whole way on a private copy of X Layer, which you start from a clone |

## What it does not do

- Announce an exit (`queueEscape`), sign messages (ERC-1271), or sign as an approver that is an OKX account. The [app](https://countersignpq.com) and the [contract](https://github.com/duongnq2798/countersign/blob/main/docs/API.md) do these.
- Hand a first approval to the second approver. The app keeps it on X Layer. Here you carry the JSON yourself.
- Protect you from a node that lies. Hashes, signatures and key sets are worked out here, but balances, tokens and the state of a Safe are what your node says. Use a node you trust.
- Protect an approver who approves a bad payment. What else Countersign does not stop is in its [security model](https://github.com/duongnq2798/countersign/blob/main/docs/SECURITY.md).

## Where the code comes from

Hashes, byte layouts and decoding are the repository's own [`core`](https://github.com/duongnq2798/countersign/tree/main/core), the same files the app runs on, built into `dist/index.js`. Signing is OKX's X Layer SDK, unchanged. See [THIRD_PARTY.md](https://github.com/duongnq2798/countersign/blob/main/packages/sdk/THIRD_PARTY.md).

```sh
npm test              # offline, and on private copies of X Layer (ports 9071 to 9073)
npm run test:mainnet  # reads the live contract, sends nothing
npm run test:pack     # packs, installs in an empty folder and runs it there
```

The tests need the dependencies of the repository as well: run `npm install` once in its root. MIT licence.
