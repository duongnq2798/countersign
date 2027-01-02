# Architecture

How Countersign is built, for developers and reviewers. What it protects against is in the [security model](SECURITY.md); calling it from your own code is in [API](API.md).

- [The whole system](#the-whole-system)
- [One payment, step by step](#one-payment-step-by-step)
- [How the contract decides](#how-the-contract-decides)
- [Keys and data](#keys-and-data)
- [The code](#the-code)
- [Where it runs](#where-it-runs)
- [Decisions, and why](#decisions-and-why)

## The whole system

![Owners and the approver use the app in their browser. The app sends one transaction to the Countersign contract on X Layer, which asks the precompiles whether the signature is valid and lets the Safe pay.](diagrams/system-architecture.svg)

Three things follow from this picture.

- **The rule is on the chain.** The contract is part of the Safe as its guard. Our site could disappear and the rule would still hold, because the Safe itself asks the guard before every payment its owners send. On Safe 1.5.0 its modules have to ask too. What was set up earlier on older versions is covered in the [security model](SECURITY.md#known-limits).
- **Nothing between the owner and the chain is trusted.** Safe's service carries payments and signatures, and the app recomputes every hash and recovers every signer before it shows anything.
- **We wrote no cryptography.** Signing uses X Layer's own SDK, unchanged. Verification uses the precompiles that are built into X Layer.

## One payment, step by step

![An owner signs, the approver's device checks and signs, and one transaction on X Layer verifies both and pays.](diagrams/approval-sequence.svg)

`execute` checks the post-quantum signature first, notes the approved hash for the length of this transaction, and calls the Safe. The Safe counts its owners' signatures and asks its guard. The guard works out the hash of what is really about to run and compares. If something else runs instead, everything is undone. The same happens when the payment itself fails, because the app only approves transactions with `safeTxGas` 0; with another value, a Safe reports a failed payment as done.

When the owners have not all signed yet, `approve` records the approval, and the payment follows when its turn comes.

## How the contract decides

![First: was exactly this transaction approved with a post-quantum key? Then: does it fit a rule approved earlier? Then: is it an exit that waited in public? Otherwise it is refused.](diagrams/decision-rules.svg)

This is `checkTransaction` in [`Countersign.sol`](../contracts/v2/Countersign.sol), in the order of the code. An exit becomes usable 7 days after it was announced, and no sooner than 30 days after the last approved transaction. It then stays usable for 7 days.

## Keys and data

![The approval key is kept encrypted in the browser and the paper words are never kept. Payments from Safe's service are checked before anyone signs. Payments, signatures and public keys go out. No key does.](diagrams/data-flow.svg)

| Secret | Where it is | Protected by |
|---|---|---|
| Owner key | The owner's wallet | The wallet. The app never sees it |
| Approval key, a 32-byte seed | Browser storage | AES-GCM. The key for that comes from a passphrase through Argon2id, or from a passkey |
| Paper key | 24 words on paper | The app shows them once and does not store them |
| Fee purse | Browser storage, in the clear | Nothing, on purpose: it holds a little OKB and has no say over a Safe |

We run no database. What counts is read from X Layer, waiting payments are in Safe's service where the other owners find them, and the rest is remembered in the browser.

## The code

![Pages use screens, screens use actions, actions use the modules for network, keys and wallets, and all of them use the shared rules in core.](diagrams/component-architecture.svg)

The line that matters is the one around [`core`](../core). It holds the rules: how a Safe transaction is hashed, what it means, what a post-quantum key signs, how each call is built. The app, the demo server, the alert service and the tests all use the same files, so they cannot disagree. `test/v2/core-match.mjs` compares them with the contract itself.

## Where it runs

| Part | Where | Notes |
|---|---|---|
| Site, app, demo pages | Vercel, Singapore, as a Next.js application | Each page gets a content security policy with a fresh nonce ([`proxy.js`](../proxy.js)) |
| Demo server, `/api/live` | The same deployment, as one route | The only code of ours that holds a key: a wallet with a little OKB for fees |
| Contracts | X Layer mainnet, chain 196 | No owner and no upgrade path, so nothing to operate |
| Reading the chain | Two public nodes run by OKX | When one is silent, the next question goes to the other |
| Waiting payments | Safe's transaction service | The app keeps working without it, through links and the browser's storage |
| Alerts | Made for Cloudflare Workers, with D1 | Written and tested, not running yet |

A release is made by hand from a commit, never from a working folder with changes. There is no build server yet.

## Decisions, and why

| Decision | Because |
|---|---|
| A guard, not a new wallet | A team keeps its Safe, its address and its history. Stolen owner keys cannot go around a guard |
| Required, not one more owner | In a 2-of-3 Safe, two stolen ordinary keys would still be enough |
| Two signature families | ML-DSA-65 rests on lattices and SLH-DSA only on hash functions. A weakness in one is not a weakness in the other |
| No admin and no upgrade | Whoever could change the rule could be robbed or forced. A Safe moves to a new version with its own approval |
| A way out that waits in public | Without it, lost keys would lock the money for ever. With no wait, it would be the thief's way in |
| One transaction for approve and pay | Nothing is left half done, and it costs one fee |
| Safe 1.5.0 for new Safes | Its guard also covers modules. The mainnet demo opens a 1.4.1, which Countersign also protects |
| Keys in the browser, work in a worker | No app to install, and a one-second signature does not freeze the page |
