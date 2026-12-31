<p align="center"><img src="brand/logo-256.png" width="96" alt="Countersign logo"></p>

# Countersign

**A post-quantum approval for the Safe multisig your team already uses on X Layer.**

Whoever collects enough owner keys, by theft today or with a quantum computer later, takes the whole treasury. With Countersign on, a Safe also needs a post-quantum signature over that exact transaction. X Layer's precompiles verify it on-chain. The Safe, its address, its owners and its funds stay where they are.

| Key | Scheme | Where it lives | Used for |
|---|---|---|---|
| Approval key | ML-DSA-65 (FIPS 204) | on a device, or in an OKX post-quantum account | everyday approvals |
| Paper key | SLH-DSA-SHA2-128s (FIPS 205) | 24 words on paper | a lost device |

No admin, no upgrade switch, no charge beyond X Layer's own network fee. If every post-quantum key is lost, the owners can leave after a public wait of 7 to 30 days. [Security model](docs/SECURITY.md).

[![A stolen payment order, signed with both owner keys, stamped Refused because the third signature is missing](public/preview.png)](https://countersignpq.com)

**[Rob a Safe in your browser](https://countersignpq.com)**, then **[do it for real on X Layer mainnet](https://countersignpq.com/live)**. No wallet needed for either.

## For judges

**Steal it yourself, on mainnet.** [This page](https://countersignpq.com/live) gives you a new Safe with money in it and both of its owner keys. You try to rob it, X Layer refuses, then you approve a payment with a post-quantum signature. It takes about half a minute, every step is a transaction you can open, and we pay the fees.

**See a Safe with a history.** [Open our own test Safe in the app](https://countersignpq.com/app#/0x0fd93e1e27B2599207726e59456E13b76645c4da/history). Its history shows a theft that X Layer refused although it had enough owner signatures, then payments approved with ML-DSA-65 and with SLH-DSA. Every line links to its transaction.

**Check it.** Node.js 20.19 or newer, no key, nothing is sent, under a minute:

```sh
npm ci
npm run verify
```

It proves that the live contracts come from this source, that X Layer's post-quantum verifiers answer correctly, that the transactions below did what we say, and that a Safe keeps working after an owner takes OKX's upgrade.

| Criterion | What to look at |
|---|---|
| Commercial use | Teams keep their Safe, address and signers, so there is nothing to migrate. [Planned prices](https://countersignpq.com/#plans): 0 USDT for one Safe, 49 USDT a month for a team that wants alerts and payroll history, from 299 USDT a month for a treasury with many Safes. One Safe works today; the other two are planned |
| Users and on-chain activity | The activity above is our own test Safe. We count no users until people outside the team protect a Safe of their own, and will list only those who agree |
| Post-quantum integration | Both X Layer precompiles, OKX's own SDK, unchanged, for every signature, OKX post-quantum accounts as approvers, and owners who took OKX's upgrade. The last two are tested in simulation, not yet with a released OKX Wallet |
| Completeness | Live contracts with verified source, app, and the tests under [Run it](#run-it) |

### Four fair questions

**OKX Wallet is getting a post-quantum upgrade. Why is this needed?** The upgrade protects one account. It does not change what a Safe accepts from its other owners. It also has a side effect: once an account turns its ordinary key off, X Layer refuses that key's signatures, and the Safe versions we tested (1.3.0, 1.4.1 and 1.5.0) can no longer count that owner's signature. A 2-of-3 Safe with two such owners cannot collect enough ordinary signatures. Countersign's app notices such owners and lets them approve on-chain instead. [The test](test/upgraded-owner.mjs) uses a real account that made the switch.

**Why a guard, and not a new wallet?** A guard is part of the Safe itself. It is asked about every transaction the owners sign, whichever site or script sends it, so stolen owner keys cannot go around our app. The [security model](docs/SECURITY.md) covers modules and allowances that were set up earlier.

**Why not make a post-quantum account one more owner?** With a 2-of-3 Safe, two stolen ordinary keys would still be enough. The post-quantum approval has to be required, not optional.

**Safe plans its own post-quantum co-signer. What then?** [Safe aims for March 2027](https://safe.global/pq) and says that co-signer will not cover third-party guards. Countersign works on X Layer today, and a team can leave for Safe's version with one approved transaction. If all approval keys are lost, the owners can still leave after the public wait.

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

Three runs in a row of the public mainnet demo, 31 December 2026. They are our own test runs, not users:

| Run | Safe created and protected | Theft: take the money | Theft: remove Countersign | Approved with ML-DSA-65 and paid |
|---|---|---|---|---|
| 1 | [created](https://www.oklink.com/x-layer/tx/0x20244af94c58ea35bda7e1f54635d85265ce533f36dc3e544d0a214e0383fad4) | [refused](https://www.oklink.com/x-layer/tx/0xc7502871393fa1017e37ff07d7a48bc00362bd517a3c6731b6b5873e804c9a84) | [refused](https://www.oklink.com/x-layer/tx/0x6dd18d30326fdbc4cea0a5d7f24f0ddce516f5d9f8e5ee82a48e107584acc0e0) | [paid](https://www.oklink.com/x-layer/tx/0x57d44fae6b11bff41433dacece16ff9e59ffe32c4d8652dbb851b9f1cc781b15) |
| 2 | [created](https://www.oklink.com/x-layer/tx/0xd305c2c34e8d7739679a655bb3a1956be1d0dc4cd574d53810815c08ecf82716) | [refused](https://www.oklink.com/x-layer/tx/0x22ed524b7fa3e2e68d9ec8efb23192e9ac68e8ebfb8c02cdb53b9c72c6f23692) | [refused](https://www.oklink.com/x-layer/tx/0x79ba01c31c399363583606feae193015a1becd106c85471b0440466bdd40b0bf) | [paid](https://www.oklink.com/x-layer/tx/0xcaf74937e1d9a96f43df0007d6a5c5602dd5d8b0cdf43f7bcd79d8781745292e) |
| 3 | [created](https://www.oklink.com/x-layer/tx/0xb2482b587a08900a49f9ed812851f4e011c82ac8d8bcdcbc61b788c6b17130e3) | [refused](https://www.oklink.com/x-layer/tx/0x5882bb778f6e776733ee7056a6dbbdfef49c9647e7c63af7d88463f5605c992a) | [refused](https://www.oklink.com/x-layer/tx/0x8c8bac98c47fba65711cdb4401f0f4572e25d24d4462d7c521af90514a2bb018) | [paid](https://www.oklink.com/x-layer/tx/0xbbd86f6315f8f00f309f64881a2f0f846a69f59c13376eac185f804f2e2a36ed) |

The same test Safe first ran [version 1](deployments/196.json) and [moved to version 2](https://www.oklink.com/x-layer/tx/0x0ed3ad48d6ba7338c522fb3ac4fc4fb014a62a51aefa24da8683c281975b315a) with one approved transaction.

## What it does

- **One step.** Approve and pay in the same transaction.
- **Teams.** 1 to 8 approval keys with a threshold, plus one paper key. Yes needs the threshold, no needs one key. The contract does this today; the app sets up one approval key.
- **Regular payments.** Approve a supplier budget or an exact payroll list once. The owners can then repeat it each day, week or month without the phone.
- **An exit you can object to.** Owners alone can leave only after a public wait. An approved payment cancels a pending exit, and one post-quantum key can object to it. Someone has to notice it.
- **Hidden modules blocked** on Safe 1.5.0, and off-chain Safe messages that need both kinds of signature.
- **A phone app.** The full journey passes on a private copy of X Layer. It has not been tried on a real phone or with a real wallet app yet.
- **No wallet needed to approve.** The device keeps a little OKB for fees, in a key with no power over the Safe.
- **Owners who took OKX's upgrade** can approve on-chain from the app, and an OKX post-quantum account can be the approver. Both pass in simulation against the live Safe and OKX contracts. No released OKX Wallet has been tried.
- **History** that reads from each receipt how a payment was allowed.
- **Alerts** in Telegram for waiting payments and announced exits. Written and tested, not running yet.

Code: [`contracts/v2`](contracts/v2), [`app`](app), [`src`](src), [`alerts`](alerts).

## Run it

Needs Node.js 20.19 or newer.

```sh
npm ci
npm run verify           # this page's claims against mainnet, under a minute
npm run dev              # the site, the demo and the app (Next.js), http://localhost:5173
npm run build && npm start  # the version that is deployed, http://localhost:4173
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
| [`app`](app) | Pages and the demo server, as Next.js routes |
| [`src`](src) | The site, the mainnet demo and the app |
| [`alerts`](alerts) | Telegram alert service |
| [`docs`](docs) | Threat model |
| [`vendor/xlayer-pqc`](vendor/xlayer-pqc) | X Layer's own post-quantum SDK, unchanged |

## License

[MIT](LICENSE). The vendored SDK is MIT or Apache-2.0.
