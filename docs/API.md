# Using Countersign from your own code

Everything on this page can be called by anyone. Countersign has no account system and no API key.

- [Is this Safe protected?](#is-this-safe-protected)
- [The contract](#the-contract)
- [What a post-quantum key signs](#what-a-post-quantum-key-signs)
- [Building calls with `core`](#building-calls-with-core)
- [Events](#events)
- [The demo server](#the-demo-server)

## Is this Safe protected?

```js
import { createPublicClient, http, parseAbi } from 'viem';

const xlayer = createPublicClient({ transport: http('https://rpc.xlayer.tech') });
const level = await xlayer.readContract({
  address: '0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e',
  abi: parseAbi(['function level(address safe) view returns (uint256)']),
  functionName: 'level',
  args: ['0x0fd93e1e27B2599207726e59456E13b76645c4da'],
});
```

| Answer | Meaning |
|---|---|
| `0` | Not protected |
| `1` | Protected. On Safe 1.3.0 and 1.4.1 a module that was hidden before setup cannot be ruled out. A module in the Safe's own list is seen, and then the answer is 0 |
| `2` | Protected, modules included (Safe 1.5.0) |

## The contract

Countersign on X Layer mainnet, chain 196: [`0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e`](https://repo.sourcify.dev/196/0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e). Source: [`contracts/v2/Countersign.sol`](../contracts/v2/Countersign.sol).

**Anyone may send these.** Each one proves itself by the signatures inside, so it does not matter who pays the fee.

| Function | What it does | Needs |
|---|---|---|
| `enroll(body, proofs)` | Publishes a key set. Its address is derived from its content | A signature by every key in it |
| `execute(safe, safeTxHash, proof, call)` | Approves one Safe transaction and runs it | Owners' signatures and a post-quantum approval |
| `approve(safe, hashes, proof)` | Records an approval for later. One signature can cover many transactions | A post-quantum approval |
| `refuse(safe, hash, proof)` | Refuses to approve one transaction, for good. An approval key cannot refuse what the paper key approves. Owners can still send a payment that fits a rule: remove the rule, or use `veto` | One post-quantum key |
| `veto(safe, proof)` | Objects to an announced exit, and freezes the rules until the next approved transaction. Objections work for 30 days from the first one. An approved transaction or new keys in that time start this afresh | One post-quantum key |
| `queueEscape(safe, newPolicy, deadline, ownerSignatures)` | Announces an exit, or new keys, after a public wait | The Safe's full owner threshold |

**Only the Safe itself may call these**, so they pass through the same approval as a payment.

| Function | What it does |
|---|---|
| `configure(policy)` | Turns protection on, or changes the keys |
| `setPayee(token, to, cap, period, lastDay)` | A budget: owners alone may pay this payee up to `cap` each day, week or month |
| `setOrder(to, value, data, operation, runs, period, lastDay)` | A standing order: owners alone may repeat this exact call |

`period` is 0 for a day, 1 for a week from Monday, 2 for a calendar month, all in UTC. `lastDay` counts days since 1 January 1970. `token` zero means OKB. A `cap` or `runs` of 0 ends the rule.

**Reading:** `state`, `level`, `pendingEscape`, `decision`, `remaining`, `payeeRule`, `orderRule`, `digest`, and `checkShape`, which reverts with the reason when a Safe could be moved around the guard.

**When it says no**, the whole transaction reverts. The errors you will meet most: `PostQuantumApprovalRequired`, `BadSignature`, `Expired`, `Refused`, `NotProtected`.

## What a post-quantum key signs

EIP-712 typed data, with the domain `{ chainId: 196, verifyingContract: Countersign }`:

```text
Decision(address safe,address policy,uint32 generation,uint8 action,bytes32 subject,uint48 validUntil)
```

| `action` | What is signed | `subject` |
|---|---|---|
| 0 | `enroll` | Zero, with `generation` 0 and `validUntil` 0 |
| 1 | One transaction | The Safe's own transaction hash |
| 2 | Several transactions | keccak256 of their hashes, joined |
| 3 | A message | The message hash |
| 4 | `refuse` | The hash that is refused |
| 5 | `veto` | The later of `lastJoint` and `vetoedAt` |

The 32-byte digest of this data is the message given to ML-DSA-65 or SLH-DSA-SHA2-128s.

A `proof` is `signers (1 byte) + validUntil (6 bytes) + signatures`. `signers = 0` means the paper key. Any other value is a bitmap of the approval keys that signed, in the order of the key set. An ML-DSA-65 signature is 3,309 bytes, a paper signature 7,856.

Two exceptions. An OKX account signs its own wrapper of the digest (`okxTypedData` in `core/countersign.js`), and 26 bytes stand before its signature: `validUntil` (6) and `walletImpl` (20). And `proofs` for `enroll` has no head: the paper signature, then one signature for each approval key, in order.

## Building calls with `core`

[`core`](../core) builds and reads all of this, without a network connection except in `safe-service.js`. It is what the app uses. [`test/v2/core-match.mjs`](../test/v2/core-match.mjs) checks it against the contract.

| File | For |
|---|---|
| [`countersign.js`](../core/countersign.js) | Key sets, proofs, and every call to the contract |
| [`safe-tx.js`](../core/safe-tx.js) | Hashes of Safe transactions, and owner signatures, also those an owner's account has to confirm (ERC-1271) |
| [`decode.js`](../core/decode.js) | What a transaction really does, in terms a screen can show |
| [`receipt.js`](../core/receipt.js) | What a receipt proves: a real Safe, the call that was sent, and the token's own record that the money moved |
| [`create.js`](../core/create.js) | A new Safe that is protected from its first block |
| [`second.js`](../core/second.js) | A second approver: the key sets with and without it, and how its public key travels over X Layer |
| [`pair.js`](../core/pair.js) | Two approvers together: where the first signature is kept on X Layer, and what counts of what is found there |
| [`pqc.js`](../core/pqc.js), [`paper.js`](../core/paper.js) | The two post-quantum keys, through X Layer's SDK |
| [`okx.js`](../core/okx.js) | OKX post-quantum accounts as approvers, and as owners of a Safe 1.5.0 |

For an app, a bot or a script there is a package built from these files: [the Countersign SDK](../packages/sdk/README.md). It reads, explains, approves, sets up and watches protected Safes, and has types. It is installed from a clone, not yet from npm.

## Events

| Event | When |
|---|---|
| `Enrolled(safe, policy)` | A key set was published |
| `Protected(safe, policy)` | Protection was turned on, or the keys changed |
| `Countersigned(safe, safeTxHash, signers)` | A transaction ran with a post-quantum approval |
| `Decided(safe, safeTxHash, decision, signers)` | An approval or refusal was recorded |
| `PayeeSet`, `OrderSet` | A rule was set, changed or ended |
| `RuleUsed(safe, ruleId, amount)` | Owners paid inside a rule |
| `EscapeQueued`, `Vetoed`, `EscapeUsed`, `Left` | An exit was announced, objected to, used; protection ended |

X Layer's public nodes answer `eth_getLogs` for 100 blocks at a time. [`scripts/ledger.mjs`](../scripts/ledger.mjs) shows how to count every Safe anyway.

## The demo server

`/api/live` belongs to the [demo on mainnet](https://countersignpq.com/live) and pays its fees. It is not a relay for other applications: it builds every call itself and takes only public keys and signatures. When a visitor's phone makes the approval key, the phone sends `open` and `pay` and the computer sends `steal`; the requests are the same. Requests and answers are JSON, without authentication.

**`GET /api/live`** says whether the demo can run now.

```sh
curl https://countersignpq.com/api/live
```

```json
{ "ready": true, "why": "", "payer": "0xE1cC144ba8be9f79f4b24b3e17a2eF8C62F81cd3" }
```

**`POST /api/live`** does one of three things. All values are hex strings of exactly this length. The answer is `{ "tx": "0x…" }`, or `{ "tx": null }` when the same `open` was carried out already.

| `do` | Other fields |
|---|---|
| `open` | `safe`, `owners` (two addresses), `salt` (32 bytes), `phone` (1,952), `paper` (32), `phoneProof` (3,309), `paperProof` (7,856), `signatures` (130) |
| `steal` | `safe`, `thief`, `kind`: `drain` or `guard`, `signatures` (130) |
| `pay` | `safe`, `signatures` (130), `proof` (3,316) |

| Status | `error` | Meaning |
|---|---|---|
| 400, 405, 413 | `bad` | Not a request the demo makes |
| 409 | `done` | This demo Safe has already paid |
| 410 | `late` | More than 30 minutes since it was opened |
| 429 | `visitor` | Too many runs from one visitor |
| 503 | `busy`, `empty`, `price`, `net` | Hourly or daily limit reached, wallet low, fees high, or X Layer not answering |
| 500 | `net` | Something unexpected. Try again |

The limits are 240 transactions an hour and 600 a day, counted on the chain. More in the [security model](SECURITY.md#the-mainnet-demo-and-the-wallet-that-pays-for-it).
