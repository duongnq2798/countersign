# How Countersign works, and what it does not stop

This describes version 2 (`contracts/v2`). It has not been audited.

## The rule

Two groups of keys guard a Safe:

- **Owners**: the Safe's ordinary wallet keys, with the Safe's own threshold. They use secp256k1.
- **Approvers**: 1 to 8 phone keys (ML-DSA-65) with a threshold, and one paper key (SLH-DSA-SHA2-128s).

| | Needs |
|---|---|
| Yes to a transaction | owners **and** (the phone threshold **or** the paper key) |
| No to a transaction | one phone key or the paper key. A phone cannot refuse what paper approved |
| Pay inside a rule approved earlier | owners |
| Leave without any approver | owners, after a public wait of 7 to 30 days that any approver can object to |

Together the two groups can do anything. Alone, each can only delay the other, and only for a limited time.

## Parts

![Owners and the approver use the app in their browser. The app sends one transaction to Countersign on X Layer, which asks the precompiles whether the signature is valid and lets the Safe pay.](diagrams/system-architecture.svg)

- **Countersign** is the Safe's guard and, on Safe 1.5.0, its module guard. It has no owner, no upgrade path and no pause.
- **CountersignHandler** answers ERC-1271 questions. A signed message counts only with owners and an approver together. Without this, owner keys alone could move USDT0 by signature, without any Safe transaction.
- **CountersignGasless** was built to submit through X Layer's zero-fee route. It has no authority: it can do only what a stranger could do directly. On 31 December 2026 X Layer's public nodes refused our zero-price transactions, although its whitelist contract allows them, so the app does not use it.
- **The fee purse** is an ordinary key in the browser that holds a little OKB for fees, so a phone needs no wallet. It is stored unencrypted. Whoever steals it gets that OKB and no power over the Safe. When a phone makes the key for a new Safe, the computer fills a second purse and the code on its screen carries that purse's key to the phone. The phone pays from it, but never shows its address as the one to fill. Whoever photographs that code can take its 0.0002 OKB, or publish a key set of their own for that address. The seven check words show the difference before the Safe is created. If the Safe is created with other keys anyway, the phone says so: it goes by the key set it made itself and by what X Layer reports, not by the link.
- **The app** holds the phone key. The Safe service, links and the alert service are treated as untrusted: every hash and signature is recomputed on the device.

## What a phone signs

`Decision(address safe,address policy,uint32 generation,uint8 action,bytes32 subject,uint48 validUntil)` as EIP-712 data, bound to chain 196 and this contract.

- `subject` is the Safe's own transaction hash, so changing one digit of a payment makes the signature useless.
- `policy` is the address of the exact key set, derived from its content.
- `generation` rises whenever keys change or protection is turned off. An old approval, rule or exit never comes back, even if the same keys do.
- `validUntil` ends it. The app uses 7 days.

## What an attacker can and cannot do

| They have | They can | They cannot |
|---|---|---|
| Every owner key | pay inside rules you approved; announce an exit, which waits at least 7 days, and at least 30 days after your last approved transaction | pay anything else, remove the guard, change keys, add a rule, enable a module, sign for USDT0 |
| One phone of several | refuse payments; object to an exit | approve. The paper key overrules its refusals |
| Every owner key and one phone of several | object once to start the 30-day clock, let it run out, then announce an exit nobody can object to | do this if the team sends one approved transaction, or changes keys, within those 30 days |
| The only phone, or the paper key | refuse; object to an exit, for 30 days from the first objection | pay, without the owners |
| Owners and enough approvers | everything | |
| The Safe service, or a link they sent you | hide or delay payments | change what the phone shows or signs |
| The website itself | ask your phone to sign something else while you use it | take a key that is locked with a passkey while you are not using it |

## Losing keys

| Lost | What to do |
|---|---|
| A phone | Approve with the paper key and set new keys, in one transaction |
| The paper | Approve with the phone and set new keys |
| Both | The owners announce an exit and wait |
| Both, and someone hostile holds one of them | The same. They can object for 30 days from their first objection, then no longer |

## Owners who took OKX's post-quantum upgrade

An account can turn its ordinary key off. X Layer keeps that in its EoaPolicy contract (`0x97cfa1f04861fec1d3093caae908261fbe4e61ae`), and from then on `ecrecover` fails for signatures of that key. Safe 1.3.0, 1.4.1 and 1.5.0 check owners with `ecrecover`, so such an owner cannot sign for the Safe with that key any more. The same is true of an owner that is an OKX post-quantum account from the start, or any other contract. The Safe's `approveHash`, called from the owner's own account, still counts.

On Safe 1.5.0 there is a second way. The Safe can ask an owner's account whether a signature is right (ERC-1271, `isValidSignature(bytes32,bytes)`), and OKX's accounts answer for their ML-DSA-65 key. So the owner signs off-chain and sends no transaction. Safe 1.3.0 and 1.4.1 ask in an older form that these accounts do not answer, so there `approveHash` is the only way.

- The app asks EoaPolicy about every owner each time it loads the Safe. It leaves out signatures that X Layer would refuse, and counts approvals recorded in the Safe.
- A signature that an account has to confirm is never believed from a link or from Safe's service. Its owner must be a current owner and every byte must be in its place. Then the app asks that account on X Layer, with a read, about this exact transaction. Without a yes it does not count. A yes is used again for five minutes at most, and the app asks once more just before it sends.
- Such a signature can carry a last moment. After it, neither the app nor OKX's account accepts it. It also stops counting when the account no longer confirms it.
- It is 5,396 bytes long. Safe's service is [reported](https://github.com/safe-global/safe-transaction-service/issues/3152) to take at most 5,000 bytes for a signature added to a listed payment. We have not tried it. When the service refuses, the page's own link carries the signature, and the app offers the on-chain approval as well.
- The app recognises an OKX account by its code and by what it says about itself. That only decides what the owner is asked for. An owner that is another contract is asked to approve on-chain.
- An on-chain approval cannot be withdrawn. It stays valid for that exact transaction until its number is used.
- An OKX post-quantum account can be the approver. If the same account is also an owner, whoever controls it holds two of the keys that are needed. Prefer an account that is not an owner.
- The contract behaviour was simulated against the live contracts, with a real account that made the switch as owner and a new OKX account as approver. Signing off-chain on Safe 1.5.0 was simulated with accounts made by OKX's factory. It was also simulated with the real account and its live code. Nobody here has that account's key, so the simulation added a test key to it. The app's screens were tested on a private copy of X Layer with a stand-in for EoaPolicy and OKX's account code. No released OKX Wallet has been tried.

## The mainnet demo and the wallet that pays for it

`/live` lets a visitor rob a real protected Safe without a wallet. A small server ([`relay/live.js`](../relay/live.js)) pays X Layer's fee from a wallet that holds a little OKB and has no role in any Safe or contract.

- **It sends three kinds of transaction and builds each one itself:** open a demo Safe, try to rob it, pay from it. It never forwards a call that a visitor made. The approved payment can only go back to the demo wallet.
- **It never receives a private key.** Every key is made in the visitor's browser. There are two ways. On one page, that page makes the owner keys and the approval key. With the visitor's own phone, the computer shows a code of 52 bytes: 32 random ones, from which both sides work out the two owner keys, and the address of the wallet that pays. The owner keys count as stolen in this story, so they may be in a code. The approval key is not in it: the phone makes it, keeps it in that one tab until the tab is closed, and sends only its public part and signatures. Whoever scans the code before the phone has made its key can make the key instead; the page of a later phone then says so. The computer's page says "this computer never had it" only for a scanned code. If the code is opened in the same browser that shows it, both pages say that the key was made on the same device. If the visitor copied the link instead, the page cannot know where it was opened, so it says only that this page never had the key. Before the phone makes a key, our server must have named the same paying wallet as the code.
- **It sends a theft whether or not it is about to succeed.** Only one with wrong owner signatures, or for a Safe that is not in a running demo, is turned away. The page reads the result from X Layer, not from our server.
- **Losses are capped by the chain.** Before each step the server reads how many transactions its wallet sent in the last hour and day, and stops at 240 and 600. It also stops when the wallet runs low or fees jump. A limit per visitor is kept in memory only, so it is a courtesy, not a defence: someone determined can use up the hour's runs for everybody. The page then says so and points to the simulation.
- The phone and the computer never talk to each other. Each of them watches X Layer: the computer sees that the Safe is protected and later that it has paid, and the phone finds the refused theft among the demo wallet's transactions. A failed theft counts as refused only if the contract's reason is `PostQuantumApprovalRequired`. One that failed because the payment ran at the same moment is shown as that, and does not go into the link. To our server they are two visitors.
- It stores nothing about visitors and logs no addresses or requests. The page itself keeps the address and two transaction hashes of the last run in the visitor's browser, to offer them again. A count for each address stays in memory for about an hour. The hosting company sees them as it does for any site.

## A second approver

The app can add one more device whose key may approve. The new key set has two ML-DSA-65 keys, the same paper key, and a threshold that is chosen then: one, so that either device is enough, or two, so that both must approve. In both cases one device is enough to refuse a payment or to object to an exit.

- **The key is made on the new device** and never leaves it. The device hands over its public key and a signature in the data of one ordinary transaction on X Layer. No server of ours carries it.
- **The code it scans holds no secret of the Safe**, only the Safe's address and a small key with a little OKB for fees. Someone who photographs the code can spend that OKB and can offer a key of their own. The seven check words then differ on the two screens, so compare all seven.
- **Nobody can add a device quietly.** The paper key and the current approver's key must both sign the new key set. Then the owners sign the change, and it needs an approval like any payment. What the owners sign says how many approvers there will be.
- **Where either is enough, each device is a full approver.** It is a spare, not one more lock. With two, a thief who has the owners' keys needs only one of them. Keep both away from the owners' wallets. Leaving a bad payment alone does not stop it, because the other approver can still approve it: refuse it.
- **Either can approve a key change that removes the other.** One of them can also refuse its own removal, but a phone cannot refuse what the paper key approves. So approve a removal with the paper key.
- **The typed paper words must match the paper key that X Layer shows** before this device's key signs anything. A server that lies about the current keys gets no signature this way.

### When both must approve

The contract takes both signatures in one call and checks each with X Layer's precompile. So the first signature has to reach the second device. It is kept on X Layer as the code of a small contract, put there by [CreateX](https://github.com/pcaversaccio/createx), a public factory with the same code on every chain. The address is worked out from the key set, the payment's hash and the key, so the second device looks in the right place by itself.

- **Nothing kept there is secret.** It is one signature over one payment, until a fixed moment. It counts only together with the other key's.
- **What is found there is checked before it counts.** Anyone can put something at such an address. A signature that is not by the other approver, for this payment and these keys, is passed over, and there are 8 places for each key and payment. Somebody who fills all 8 can keep the two devices from meeting for that payment. The paper key still approves it, or the owners cancel it and make a new one.
- **The second signature is over the same payment and the same last moment.** The app shows the payment in full on both devices, and each works its hash out again.
- **One stolen device approves nothing alone,** even together with the owners' keys. What both approved earlier, such as a regular payment, still runs without them. The paper key approves alone, so keep it away from both devices.
- **With one device lost, only the paper key approves.** That is the price of needing both.
- Changing keys ends regular payments and all approvals that were given and not yet used.

## Known limits

- An approver who approves a bad payment is not protected. The app refuses to approve anything it cannot fully explain.
- For a contract your Safe runs, the app explains a fixed list of requests: change, accept or give up its owner; give or take a role; pause and unpause; replace its code, when no further call comes with it; mint and burn on a token. It reads the request only. A contract can do something else under the same name, also with money your Safe lets it spend, so the screen says what is asked, with every address in full, and never what will happen. Every other function stays blocked, and so does a request with OKB attached, one to an address without a contract, one to the Safe's own parts, modules or owners, and one to a contract that gets spending or control in the same transaction. None of these can be part of a regular payment.
- Safe 1.3.0 and 1.4.1 do not let a guard see modules. A module hidden before setup can still move funds there. Safe 1.5.0 closes this.
- Allowances given to other contracts before setup are not affected.
- X Layer itself, and the owners' keys, still use classical signatures. A quantum attacker who controls the chain is out of scope.
- Someone has to notice an exit. The alert service helps, but it is one more thing that can fail; check the Safety page.
- If owners signed a payment and never sent it, an approver alone can complete it. Cancel payments you no longer want.
- While owners wait for an exit, they should sign no other payment, not even one inside a budget. A hostile approver can approve it, and an approved payment cancels the exit.
- After an objection your team did not make, send one approved transaction or change keys within 30 days.
- The site is a Next.js app. The server renders the front page and the page of a Safe (`/safe/0x…`, so it sees that address), and runs the relay that pays the fees of the mainnet demo; the app itself runs in the browser only. In the app, keys never leave the device, and what stands after `#` in a payment link never reaches our server. The four pages carry a content security policy with a fresh nonce; every other file, the key workers included, carries the same policy without one (`src/csp.mjs`, `proxy.js`).
- A page in a browser can be changed by whoever controls the site. The code is public and the build talks only to X Layer, Safe's service and, on the mainnet demo page, our own fee-paying server.

## Tests

Every check runs the real Safe contracts and the real precompiles, in read-only calls against live X Layer state.

| Suite | What it covers |
|---|---|
| `test/v2/attacks.mjs` | Attacks and allowed actions on Safe 1.3.0, 1.4.1, 1.5.0, and a Safe migrated between versions |
| `test/v2/rules.mjs` | Budgets and standing orders, compared with a separate calendar model |
| `test/v2/timing.mjs` | Exits, objections and their deadlines |
| `test/v2/mutants.mjs` | Breaks one defence at a time and fails if the suites do not notice |
| `test/v2/core-match.mjs` | What the app builds is what the contract accepts |
| `test/v2/gasless.mjs` | The zero-fee route cannot be misused |
| `test/create.mjs` | A Safe opened and protected in one transaction: the promised address, the owners and threshold that were shown, thefts right after, wrong owner lists, and a stranger who opens the empty Safe first |
| `test/core.mjs` | What a screen shows for a transaction, tokens that borrow a name, hashes, the paper key |
| `test/pair.mjs` | Two approvers together: where a first signature is kept and what counts there, and that the live contract accepts both signatures and refuses one, one given twice, and accepts one for a refusal |
| `test/second.mjs` | A second approver: the key sets, what the new device hands over, a stranger's key in its place, and finding it on X Layer when a server lags behind |
| `test/alerts.mjs` | The alert service: no missed or repeated alerts, and strangers cannot stop or drown them |
| `test/ui/journey.js` | The real screens, on a private copy of X Layer |
| `test/live.mjs` | The mainnet demo: a whole visit, a visit where a phone makes the approval key, a second phone with the same code, everything its server refuses to pay for, and its limits |
| `test/upgraded-owner.mjs` | A Safe with an owner who turned the ordinary key off, and an OKX account as approver, on Safe 1.3.0, 1.4.1 and 1.5.0. On 1.5.0 also owners who sign with a post-quantum key, and attacks on those signatures |
