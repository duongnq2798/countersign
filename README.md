<p align="center"><img src="brand/logo-256.png" width="96" alt="Countersign logo"></p>

# Countersign

**A post-quantum approval for the Safe multisig your team already uses on X Layer.**

Whoever collects enough owner keys, by theft today or with a quantum computer later, takes the whole treasury. With Countersign on, a Safe also needs a post-quantum signature over that exact transaction. X Layer's precompiles verify it on-chain. The Safe, its address, its owners and its funds stay where they are.

| Key | Scheme | Where it lives | Used for |
|---|---|---|---|
| Approval key | ML-DSA-65 (FIPS 204) | on a device, or in an OKX post-quantum account | everyday approvals |
| Paper key | SLH-DSA-SHA2-128s (FIPS 205) | 24 words on paper | a lost device |

No admin, no upgrade switch, no charge beyond X Layer's own network fee. If every post-quantum key is lost, the owners can leave after a public wait of 7 to 30 days. [How it works and what it does not stop](docs/SECURITY.md).

**Site, in-browser theft demo and app: [countersign-pq.vercel.app](https://countersign-pq.vercel.app)**

## Live on X Layer mainnet

| | |
|---|---|
| Countersign, version 2 | [`0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e`](https://www.oklink.com/x-layer/address/0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e) |
| Its handler | [`0x580751f25640C985474ee3162886DD9979C93562`](https://www.oklink.com/x-layer/address/0x580751f25640C985474ee3162886DD9979C93562) |

Source verified on Sourcify, exact match: [Countersign](https://repo.sourcify.dev/196/0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e), [handler](https://repo.sourcify.dev/196/0x580751f25640C985474ee3162886DD9979C93562). To check it yourself, `node scripts/deploy-v2.mjs --check` proves that both were created from the source in this repository.

What happened in our own test Safe ([`0x0fd93e1e27B2599207726e59456E13b76645c4da`](https://www.oklink.com/x-layer/address/0x0fd93e1e27B2599207726e59456E13b76645c4da)). It is ours, not a user's:

| Step | Fee, OKB |
|---|---|
| Two stolen owner keys try to pay: [refused](https://www.oklink.com/x-layer/tx/0xb264f2212e6e5d8a1ce5e80bf8a6e155fbfe0fd88df41c59de020bbd33a239a9) | 0.00000163 |
| [Approved with ML-DSA-65 and paid](https://www.oklink.com/x-layer/tx/0x6f771144df1694a5fdb31dcb3f7718681505513b144610e6011933e7a915b630), one transaction | 0.00000335 |
| [Approved with the paper key and paid](https://www.oklink.com/x-layer/tx/0x1be98dbe9db72f8c5cb3bde271b2e49c872c49cec5a072d924075952d4a311a2), one transaction | 0.00000697 |
| [A weekly budget approved](https://www.oklink.com/x-layer/tx/0xc9c4333cf59e0e339f77530048a58ed2ecdb5b2034adea58f0548b326c517c8c) | 0.00000376 |
| [Paid inside that budget](https://www.oklink.com/x-layer/tx/0xdcd7c355ccdc835604698a0f1c73ee364f987b4e15d4fd79cb1b73d82d40d6d8), nobody asked again | 0.00000190 |

The same Safe first ran [version 1](deployments/196.json) and [moved to version 2](https://www.oklink.com/x-layer/tx/0x0ed3ad48d6ba7338c522fb3ac4fc4fb014a62a51aefa24da8683c281975b315a) with one approved transaction.

## What it does

- **One step.** Approve and pay in the same transaction.
- **Teams.** 1 to 8 approval keys with a threshold, plus one paper key. Yes needs the threshold, no needs one key.
- **Regular payments.** Approve a supplier budget or an exact payroll list once. The owners can then repeat it each day, week or month without the phone.
- **An exit you can object to.** Owners alone can leave only after a public wait. An approved payment cancels a pending exit, and one post-quantum key can object to it. Someone has to notice it.
- **Hidden modules blocked** on Safe 1.5.0, and off-chain Safe messages that need both kinds of signature.
- **A phone app**, in English and Vietnamese. The full journey passes on a private copy of X Layer. It has not been tried on a real phone or with a real wallet app yet.
- **No wallet needed to approve.** The device keeps a little OKB for fees, in a key with no power over the Safe.
- **Alerts** in Telegram for waiting payments and announced exits. Written and tested, not running yet.

Code: [`contracts/v2`](contracts/v2), [`web/src/app`](web/src/app), [`alerts`](alerts).

## Run it

Needs Node.js 20.19 or newer.

```sh
npm ci
npm run dev              # the site and the in-browser demo, http://localhost:5173
npm test                 # version 1: attack tests on Safe 1.4.1
npm run test:v2          # version 2: attacks, rules, exits, app and fees
npm run test:v2:mutants  # breaks one defence at a time; the tests must notice
```

The contract tests are read-only calls against live X Layer state, using the real Safe contracts and the real precompiles. They need internet access, send nothing and need no key.

| Folder | What is in it |
|---|---|
| [`contracts`](contracts) | Version 2 (`v2`, in use) and version 1 |
| [`core`](core) | Safe transaction hashing and decoding, paper key, post-quantum signing |
| [`test`](test) | Attack, rule, timing and calendar tests |
| [`scripts`](scripts) | Build, deploy, deployment check, private copy of X Layer for development |
| [`web`](web) | Site and app |
| [`alerts`](alerts) | Telegram alert service |
| [`docs`](docs) | Threat model |
| [`vendor/xlayer-pqc`](vendor/xlayer-pqc) | X Layer's own post-quantum SDK, unchanged |

## Limits

- **Not audited.** Use small amounts.
- An approver who approves a bad payment is not protected. The approving device has to show what the payment does.
- **Someone must watch the Safe.** A thief with enough owner keys can announce an exit. If nobody objects or sends an approved payment before it takes effect, they can remove Countersign and take the funds.
- Token allowances given before setup are outside any Safe guard.
- On Safe 1.3.0 and 1.4.1, a module planted before setup cannot be seen on-chain.
- X Layer itself, and the ordinary owner keys, still use classical signatures. Countersign adds a post-quantum factor on top.

## License

[MIT](LICENSE). The vendored SDK is MIT or Apache-2.0.
