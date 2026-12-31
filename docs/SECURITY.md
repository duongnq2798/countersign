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

```mermaid
flowchart LR
  O[Owners' wallets] -- ordinary signatures --> S[Safe transaction service]
  S -- untrusted --> P[Phone: decodes, shows, signs]
  P -- ML-DSA-65 proof --> C[Countersign]
  C -- execTransaction --> SAFE[The team's Safe]
  SAFE -- checkTransaction --> C
  C -- verify --> X[X Layer precompiles 0x…0100 and 0x…0101]
```

- **Countersign** is the Safe's guard and, on Safe 1.5.0, its module guard. It has no owner, no upgrade path and no pause.
- **CountersignHandler** answers ERC-1271 questions. A signed message counts only with owners and an approver together. Without this, owner keys alone could move USDT0 by signature, without any Safe transaction.
- **CountersignGasless** was built to submit through X Layer's zero-fee route. It has no authority: it can do only what a stranger could do directly. On 31 December 2026 X Layer's public nodes refused our zero-price transactions, although its whitelist contract allows them, so the app does not use it.
- **The fee purse** is an ordinary key in the browser that holds a little OKB for fees, so a phone needs no wallet. It is stored unencrypted. Whoever steals it gets that OKB and no power over the Safe.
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

An account can turn its ordinary key off. X Layer keeps that in its EoaPolicy contract (`0x97cfa1f04861fec1d3093caae908261fbe4e61ae`), and from then on `ecrecover` fails for signatures of that key. Safe 1.3.0, 1.4.1 and 1.5.0 check owners with `ecrecover`, so such an owner cannot sign for the Safe any more. The Safe's `approveHash`, called from the owner's own account, still counts.

- The app asks EoaPolicy about every owner each time it loads the Safe. It leaves out signatures that X Layer would refuse, and counts approvals recorded in the Safe.
- An on-chain approval cannot be withdrawn. It stays valid for that exact transaction until its number is used.
- An OKX post-quantum account can be the approver. If the same account is also an owner, whoever controls it holds two of the keys that are needed. Prefer an account that is not an owner.
- The contract behaviour was simulated against the live contracts, with a real account that made the switch as owner and a new OKX account as approver. The app's screens were tested on a private copy of X Layer with a stand-in for EoaPolicy. No released OKX Wallet has been tried.

## Known limits

- An approver who approves a bad payment is not protected. The app refuses to approve anything it cannot fully explain.
- Safe 1.3.0 and 1.4.1 do not let a guard see modules. A module hidden before setup can still move funds there. Safe 1.5.0 closes this.
- Allowances given to other contracts before setup are not affected.
- X Layer itself, and the owners' keys, still use classical signatures. A quantum attacker who controls the chain is out of scope.
- Someone has to notice an exit. The alert service helps, but it is one more thing that can fail; check the Safety page.
- If owners signed a payment and never sent it, an approver alone can complete it. Cancel payments you no longer want.
- While owners wait for an exit, they should sign no other payment, not even one inside a budget. A hostile approver can approve it, and an approved payment cancels the exit.
- After an objection your team did not make, send one approved transaction or change keys within 30 days.
- A page in a browser can be changed by whoever controls the site. The code is public and the build talks only to X Layer and Safe's service.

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
| `test/alerts.mjs` | The alert service: no missed or repeated alerts, and strangers cannot stop or drown them |
| `web/test/journey.js` | The real screens, on a private copy of X Layer |
| `test/upgraded-owner.mjs` | A Safe with an owner who turned the ordinary key off, and an OKX account as approver, on Safe 1.3.0, 1.4.1 and 1.5.0 |
