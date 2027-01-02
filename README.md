<p align="center">
  <a href="https://countersignpq.com"><img src="docs/demo.webp" width="100%" alt="A thief with both owner keys takes 5,000 USDT0 from an ordinary Safe. With Countersign on, the same theft is stamped Refused. Then the owners pay a supplier and approve it on a phone: Paid."></a>
</p>

<h1 align="center">Countersign</h1>

<p align="center"><b>Steal both keys. The money stays put.</b><br>
A second lock for a team's shared wallet on X Layer, OKX's blockchain.<br>It uses post-quantum signatures, which are built to resist quantum computers.</p>

<p align="center">
  <a href="https://countersignpq.com"><b>Rob a Safe in your browser</b></a> &nbsp;·&nbsp;
  <a href="https://countersignpq.com/live"><b>Rob a real one on mainnet</b></a> &nbsp;·&nbsp;
  <a href="https://countersignpq.com/app"><b>Open the app</b></a> &nbsp;·&nbsp;
  <a href="https://youtu.be/yNEeNRB8yxY"><b>Watch the video</b></a> (94 s) &nbsp;·&nbsp;
  <a href="docs/USER_GUIDE.md">User guide</a> &nbsp;·&nbsp;
  <a href="docs/SECURITY.md">Security model</a>
</p>

<p align="center">
  <a href="https://www.oklink.com/x-layer/address/0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e"><img alt="Live on X Layer mainnet" src="https://img.shields.io/badge/X_Layer-mainnet-c9b6ff?labelColor=17130f"></a>
  <a href="https://repo.sourcify.dev/196/0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e"><img alt="Source on Sourcify: exact match" src="https://img.shields.io/badge/Sourcify-exact_match-c9b6ff?labelColor=17130f"></a>
  <a href="https://csrc.nist.gov/pubs/fips/204/final"><img alt="Signatures: ML-DSA-65 and SLH-DSA" src="https://img.shields.io/badge/signatures-ML--DSA--65_%2B_SLH--DSA-ffd3bd?labelColor=17130f"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-ffd3bd?labelColor=17130f"></a>
</p>

## What is Countersign?

A **Safe** is a shared wallet. Several people own it, and a payment needs, for example, two of their three signatures. Token projects, funds and companies keep their money this way.

Countersign adds one step. The owners sign as they always did. Then the payment also needs a **countersignature**: a post-quantum signature over exactly this payment, made by a key that is not one of the owners' keys. Without it, X Layer refuses.

One person, the **approver**, keeps that key on another device, such as a phone with no wallet on it. The app shows a code, the phone scans it and makes the key itself. Malware on the owners' laptops does not reach it.

You can create a Safe with Countersign already on, in one transaction. Or add it to the Safe you have: same address, same owners, same money.

## The problem

A project keeps its treasury in a Safe that needs two of three signatures. Malware reaches two laptops. The thief now has two keys, and two keys are all the Safe asks for. Minutes later it is empty, and every signature on the theft is genuine.

This happens. In June 2026, malware on one developer's computer took three keys for each of two Safes. The estimated loss was about $36 million ([analysis by Halborn](https://www.halborn.com/blog/post/explained-the-humanity-protocol-hack-june-2026)). Every one of those keys was on that computer. A required key on a different device would not have been.

A quantum computer would reach the same result by another road. All owner keys use the same kind of mathematics, so a machine that can work out one of them can work out all of them. Two of three or five of seven makes little difference.

**More keys of the same kind do not help.** What is missing is a lock of a different kind.

## The solution

| | Owner keys | Countersign's keys |
|---|---|---|
| **Kind** | secp256k1, as in every wallet | **ML-DSA-65** every day, **SLH-DSA** on paper: the NIST standards FIPS 204 and FIPS 205 |
| **Where** | The owners' wallets | Encrypted on the approver's device, and 24 words on paper |
| **Alone they can** | Pay inside limits that were approved before, or announce an exit that waits 7 to 30 days in public | Refuse a payment, or object to such an exit |
| **Together they can** | Do everything | Do everything |

The rule is inside the Safe itself, as its guard. It does not matter which website or script a thief uses: the Safe asks the guard, and the guard asks for the countersignature. Nobody can switch it off from outside, and that includes us. The contract has no owner, no upgrade and no pause.

## How it works

![Setting up takes four steps, once. Then each payment is entered, signed by the owners, approved on a device, and paid. With stolen owner keys alone it is refused.](docs/diagrams/user-flow.svg)

1. **Enter it.** An owner types a payee and an amount, or pastes a whole payroll.
2. **Owners sign,** with the wallets they already have.
3. **Approve it.** The app shows what the payment really does, worked out on the approver's device. One slide, and the device signs this exact payment. Change one digit and the signature is worthless.
4. **Paid.** X Layer checks both kinds of key and pays, in one transaction. The fee is about 0.000004 OKB, X Layer's own coin: far less than a cent.

**If you lose the device,** the 24 words approve and set new keys. **If you lose both,** the owners can still leave, after a public wait of 7 to 30 days. If a thief with the owner keys tries that, the device or the paper key objects, and you move the money with an approved payment.

## See it for yourself

| | What happens | You need |
|---|---|---|
| [**Watch the video**](https://youtu.be/yNEeNRB8yxY) | 94 seconds, with English captions. The first theft in it is a simulation and the second is on mainnet. The app screens run on a private copy of X Layer | Nothing |
| [**Rob a Safe on mainnet**](https://countersignpq.com/live) | You get a new Safe with money in it and both of its owner keys. Try to take the money. Then approve a payment. Half a minute, every step a real transaction, and we pay the fees. Your own phone can be the lock: scan a code, and the phone makes the approval key | Nothing |
| [**Rob any Safe in a simulation**](https://countersignpq.com/#check) | Paste the address of a Safe on X Layer. It is robbed with its own owners, contracts and balance, today and with Countersign on. Nothing is sent. Its page has a link to send to the other owners | Nothing |
| [**Create your own**](https://countersignpq.com/app#/new) | Choose owners, write down the paper key, sign once. Protected from its first block | A wallet and about 0.00003 OKB |
| [**Protect the Safe you have**](docs/USER_GUIDE.md#protect-a-safe-you-already-have) | Find it with your wallet, make the approval keys, and the owners sign one transaction. Address, owners and money stay | The owners' wallets and a little OKB |
| [**Look at our test Safe**](https://countersignpq.com/app#/0x0fd93e1e27B2599207726e59456E13b76645c4da/history) | A theft with enough owner signatures that X Layer refused, then approved payments | Nothing |
| **Check our claims** | `npm ci && npm run verify`: 123 checks against mainnet in under a minute, the Safes and payments of two outside users among them. No key, nothing is sent | Node.js |

## For reviewers

| Criterion | What to look at |
|---|---|
| **Commercial use** | [Who it is for and how it earns](#who-it-is-for-and-how-it-earns). On 1 January 2027, 148 shared Safes that are not ours had moved something on X Layer in the 30 days before, and 40 held $1,000 or more (`npm run market` counts it again). Teams already pay Safe from 189 euros a month for tools around the same wallet |
| **Users and activity** | A person who is not us made [a protected Safe](https://www.oklink.com/x-layer/tx/0x309800b8a35bb3e73fe7be6558323f857ecc3c68eee96838b4a2e604c668f520) on 1 January 2027, put their own money in and [approved a payment with ML-DSA-65](https://www.oklink.com/x-layer/tx/0x3c9c52a7ec9a210622dcb233f322e56e7f273d35f40c60215ef9f36803a73306). [All counts](#live-on-x-layer-mainnet): `npm run ledger` reads them from the chain and keeps other people's Safes, demo runs and our own apart |
| **Post-quantum integration** | Both of X Layer's verifiers decide whether money moves: ML-DSA-65 every day, SLH-DSA on paper. Works with owners who took OKX's post-quantum upgrade, and shows who holds its soulbound token. [Evidence](docs/EVIDENCE.md) |
| **Complete and usable** | [Create a Safe](https://countersignpq.com/app#/new) and pay from it, or [rob one](https://countersignpq.com/live) in half a minute without a wallet. Or [see what stolen keys could take](https://countersignpq.com/#check) from any Safe on X Layer, by its address. [What was tested](docs/QA_REPORT.md) |

## What you get

| | What it does | Why it matters |
|---|---|---|
| **Protected from the first block** | Safe, owners, keys and guard are made in one transaction | There is no moment when owner keys alone could empty it |
| **Approve and pay in one step** | One slide, one transaction | Nothing is left half done |
| **Regular payments** | Approve a supplier budget or a payroll once. The owners repeat it each day, week or month | The approver is not needed for every salary |
| **Plain words** | Each payment is decoded on your device. What cannot be fully explained cannot be approved | You see what a payment does, even if Safe's service or a link says something else |
| **More than payments** | Signed messages need both kinds of key. On Safe 1.5.0 modules are blocked too | These are two other ways to move money out of a Safe |
| **A key that is born on the phone** | Scan a code while creating the Safe. The phone makes its own key and keeps it. Seven words on both screens prove it is the right one | The computer with the owner's wallet never sees the approval key |
| **A second approver** | Another phone or computer gets a key of its own by scanning a code. The paper key and the owners confirm it once. You choose: either device is enough, or both must approve | A lost phone or a holiday does not stop the payments. Or one person alone can never pay |
| **Both must approve** | The first approver's ML-DSA-65 signature is kept on X Layer, at an address worked out from the payment itself. The second device finds it there, checks it and adds its own. The contract checks both in one call | One stolen device pays nobody, and no server of ours stands between the two. [Done on mainnet](https://www.oklink.com/x-layer/tx/0x646e569ab1189a61c96fd7b5fa204e13f8c1ae5198cf2f789c17b4cf0b69378d) with two of our own devices; both fees together were 0.000024 OKB |
| **Approving without a wallet** | The device keeps a little OKB for fees, in a key with no power over the Safe | Approve from a device that has no wallet |
| **Made to work with OKX's upgrade** | OKX accounts can switch to a post-quantum key. A Safe can then no longer count that owner's usual signature. On Safe 1.5.0 the app lets them sign with the post-quantum key instead, and on every version it lets them approve on-chain. Tested in simulation against the live contracts, not yet with a released OKX Wallet | A Safe keeps working while its owners move |
| **Both screens say Paid** | The approver slides on the phone, and the order on the owner's screen gets its stamp by itself. In our tests the two were under a second apart | Nobody has to ask whether it went through |
| **A receipt anyone can open** | Each payment has a link with who signed, how it was allowed, the time and the fee, read from X Layer. It says Paid only when the chain shows it | Send it to a supplier or an accountant. They need no wallet |
| **Is this the right address?** | The order says whether this Safe has paid that address before. If it only looks like one you paid, both are shown in full with the difference marked | Look-alike addresses are a common way to steal a payment |
| **A history you can check** | How each payment was allowed, read from its receipt | No need to trust our records |

The contract supports up to 8 approval keys and any number that must agree. The app handles one or two of them.

## Who it is for, and how it earns

**Teams that hold money together:** token projects and their treasuries, funds, and companies that pay people and suppliers from a Safe.

**Price.** The protection costs 0 USDT for one Safe, because a lock that can be switched off for an unpaid bill is not a lock. Teams will pay for the work around it: 49 USDT a month is planned for alerts, more than two approvers and payroll history. For many Safes, terms are agreed with each team. A team that stops paying stays protected. [Plans](https://countersignpq.com/#plans). Nobody has paid yet.

**Do teams pay for this kind of thing?** Yes: [Safe Pro](https://safe.global/pricing) starts at 189 euros a month for two Safes.

**How many are there on X Layer?** Safe's own factories had made 2,406 Safes by 1 January 2027. 1,119 of them need two or more signatures, 148 of those moved something in the 30 days before (ours and the demo's left out), and 40 held $1,000 or more in OKB and the chain's most traded tokens. That is a small market today, and every team in it already has the wallet we add to.

**How do teams find it, and why do they come back?** They find it through something they can use before they trust us: [the checker](https://countersignpq.com/#check) says what stolen keys could take from any Safe on X Layer, and every Safe has a page to share, [like this one](https://countersignpq.com/safe/0x0fd93e1e27B2599207726e59456E13b76645c4da). Everybody who is paid can open the receipt, which shows how the payment was approved. They come back because each payment needs an approval, and because payrolls and budgets run by the week or the month. `npm run ledger` counts on how many days each Safe approved something, so this can be checked and not only claimed.

**What when Safe builds its own?** Safe [plans a post-quantum co-signer](https://safe.global/pq) for its wallet in March 2027; X Layer is not on that page. Countersign works on X Layer now. A team that later prefers Safe's can take Countersign off with one approved transaction and keep its address.

**Why X Layer.** The signature is 3,309 bytes long. X Layer checks it in a contract that is built into the chain, which is why an approved payment costs so little.

**Is OKX Wallet's own upgrade not enough?** It protects one account. A Safe is as weak as its ordinary keys until the last owner has moved. That and other [fair questions](docs/FAQ.md).

## Architecture

![People and keys at the top, the app in the visitor's browser, Safe's service and our server beside it, and the contracts on X Layer below.](docs/diagrams/system-architecture.svg)
*The whole system. The rule is on X Layer. Safe's service only carries messages and is not trusted, and our server never sees a key.*

![An owner signs, the approver's device checks and signs, and one transaction on X Layer verifies both and pays.](docs/diagrams/approval-sequence.svg)
*One payment. Everything in the tinted area is a single transaction: if one answer is no, all of it is undone.*

![First: approved with a post-quantum key? Then: inside a rule approved earlier? Then: an exit that waited in public? Otherwise refused.](docs/diagrams/decision-rules.svg)
*How the contract decides, in the order of its code.*

<details>
<summary><b>Where keys and data are kept</b></summary>

![The approval key is kept encrypted in the browser and the paper words are never kept. Payments, signatures and public keys go out. No key does.](docs/diagrams/data-flow.svg)
*What stays on the device, what comes in and is checked, and what goes out.*

</details>
<details>
<summary><b>How the code is divided</b></summary>

![Pages use screens, screens use actions, actions use the modules for network, keys and wallets, and all of them use the shared rules in core.](docs/diagrams/component-architecture.svg)
*The rules live in `core`, and everything else uses them.*

</details>

More, with hosting and the reasons behind each decision, in [Architecture](docs/ARCHITECTURE.md).

## Live on X Layer mainnet

| Contract | Address |
|---|---|
| Countersign | [`0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e`](https://www.oklink.com/x-layer/address/0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e) |
| Its handler for signed messages | [`0x580751f25640C985474ee3162886DD9979C93562`](https://www.oklink.com/x-layer/address/0x580751f25640C985474ee3162886DD9979C93562) |

**From two other people.** The newest, on 2 January 2027, took 83 seconds from creating the Safe to the approved payment:

| | When | Fee, OKB |
|---|---|---|
| [A new Safe, **created and protected** in one transaction](https://www.oklink.com/x-layer/tx/0xa55224fd736b8d66bf2c79f57494a472a4d43a91b9acf7d0495c64b962415454), with their own money. The Safe is [`0x59f55d8e657D7139255c09578753EaA03988E2D8`](https://www.oklink.com/x-layer/address/0x59f55d8e657D7139255c09578753EaA03988E2D8) | 08:44:43 UTC | 0.00169 |
| [They **put 0.0005 OKB in**](https://www.oklink.com/x-layer/tx/0x11920b046e0e0f48d0d0dd43b20343c1f748081e6c7d3ba63f44dedfafddd9d9), from the wallet that owns it | 08:45:30 UTC | 0.00004 |
| [They **approved a payment with ML-DSA-65**](https://www.oklink.com/x-layer/tx/0x4843d3d35863a540522656c869cf1a20e7ae032744d9b8f3e9952e927ac25242): 0.0001 OKB, back to their own wallet. [Its receipt in the app](https://countersignpq.com/app#/0x59f55d8e657D7139255c09578753EaA03988E2D8/tx/0xb2f82bf0b75effd49f687088240f32e5b28348958af86bef2e359fab825938f5) | 08:46:06 UTC | 0.00025 |

They paid every fee from their own wallet. That wallet added a tip of 1.5 gwei, about sixty times what X Layer asks. The app now proposes the network's own price to the wallet.

The first, a day earlier:

| | When | Fee, OKB |
|---|---|---|
| [A new Safe, **created and protected** in one transaction](https://www.oklink.com/x-layer/tx/0x309800b8a35bb3e73fe7be6558323f857ecc3c68eee96838b4a2e604c668f520), with their own money. The Safe is [`0xae86507F54d817DDf59B610cd2A71FC6D1CD458E`](https://www.oklink.com/x-layer/address/0xae86507F54d817DDf59B610cd2A71FC6D1CD458E) | 1 January 2027, 16:59 UTC | 0.00002781 |
| [They **put 0.001 OKB in**](https://www.oklink.com/x-layer/tx/0xe7ccd8f2ffe2b04cbe22ab64efea8fd4fb8c5c07f7ca3422c9e7cd8caa129344), from their own wallet | 1 January 2027, 17:15 UTC | paid by them |
| [They **approved a payment with ML-DSA-65**](https://www.oklink.com/x-layer/tx/0x3c9c52a7ec9a210622dcb233f322e56e7f273d35f40c60215ef9f36803a73306): 0.0005 OKB, accepted by X Layer's post-quantum verifier. [Its receipt in the app](https://countersignpq.com/app#/0xae86507F54d817DDf59B610cd2A71FC6D1CD458E/tx/0x5ef6fabe558e7f6f2bec9aa446ad9bd0678c13a988bccb72b96bdef4f584825e) | 1 January 2027, 17:41 UTC | 0.00000411 |

We invited both. None of our accounts owns these Safes, made them or paid their fees. Each has one owner, and each payment went back to that person's own wallet: a first try. The first person's fee came from the small fee key on their device. Our posts about the first: [the Safe](https://x.com/countersign_pq/status/2139046360842485869), [the payment](https://x.com/countersign_pq/status/2139229220127822081).

**From our own test Safes:**

| | Fee, OKB |
|---|---|
| [Two stolen owner keys try to pay: **refused**](https://www.oklink.com/x-layer/tx/0xb264f2212e6e5d8a1ce5e80bf8a6e155fbfe0fd88df41c59de020bbd33a239a9) | 0.00000163 |
| [Approved with ML-DSA-65 and **paid**](https://www.oklink.com/x-layer/tx/0x6f771144df1694a5fdb31dcb3f7718681505513b144610e6011933e7a915b630) | 0.00000335 |
| [Approved with the paper key and **paid**](https://www.oklink.com/x-layer/tx/0x1be98dbe9db72f8c5cb3bde271b2e49c872c49cec5a072d924075952d4a311a2) | 0.00000698 |
| [A new Safe, **protected from its first block**](https://www.oklink.com/x-layer/tx/0xc71591c680d9567bb82b667aa53314cf87d0824e4af371f32d87d2047b9748ad) | 0.00002284 |
| [A real phone makes its key and **publishes the public half**](https://www.oklink.com/x-layer/tx/0x82680f0c11b979d7c4f06687b7d646696909e2ba2a9046ccdde6c738549de0a7) | 0.00001810 |
| [25 seconds later the owner's wallet **creates the Safe** with that key](https://www.oklink.com/x-layer/tx/0x9647108d7c49731096260657a5a1bd143df18ddb22b16a17684d1b6d0e0a2f53) | 0.00000814 |
| [A demo Safe with a real iPhone as its lock: both stolen owner keys are **refused**](https://www.oklink.com/x-layer/tx/0x2a9e16d4c6ca80caa13494d16362670039fedcfb23920cfa18d054d3d6c6701a) | 0.00000204 |
| [46 seconds later the iPhone **approves a payment** from that Safe with ML-DSA-65](https://www.oklink.com/x-layer/tx/0x2bfdc30a0431ce00b42df3e0564a27c64d216ff345fbb929e90dbb588899c883) | 0.00000419 |
| [A Safe that needs **both approvers**: the first device's signature is kept on X Layer](https://www.oklink.com/x-layer/tx/0x9100feb7c99344a0c5bd46e4cc1105d11456692d4bfb0e5f0de37b43b1e8c90c) | 0.00001637 |
| [22 seconds later the second device adds its own, and the payment **runs with two ML-DSA-65 signatures**](https://www.oklink.com/x-layer/tx/0x646e569ab1189a61c96fd7b5fa204e13f8c1ae5198cf2f789c17b4cf0b69378d). [Its receipt in the app](https://countersignpq.com/app#/0xb558Cc96dE59A2EB965b36393A34CAAa6eAAEAab/tx/0xd53c1801ca62abe0570d5cd9ba8b4fd879019b55662b5b42133280f230c3a392) | 0.00000742 |

The explorer says it too: on both approved payments of the first test Safe it shows "This transaction uses an X Layer post-quantum signature". It does not say so on the refused theft, because there was none.

[All transactions, with three runs of the public demo](docs/EVIDENCE.md). On 2 January 2027, at 11:33 UTC, the contract protected 20 Safes: 2 that are not ours, 13 opened in the public demo and 5 of our own, with 18 post-quantum approvals: 2 theirs, 10 in the demo and 6 ours. `npm run ledger` counts again, from the chain, and keeps the three groups apart.

## Technology

| Part | What | Why |
|---|---|---|
| **Contracts** | Solidity 0.8.28, a Safe guard, module guard and ERC-1271 handler | A guard is part of the Safe, so stolen keys cannot go around it |
| **Post-quantum** | X Layer's precompiles and its own SDK, [unchanged](vendor/xlayer-pqc) | No cryptography of our own |
| **App** | Next.js 16, React 19, Motion, viem | One application for site, demo and app. Motion ties the drawing to your thumb |
| **Keys** | Web Worker, AES-GCM, Argon2id, WebAuthn | Keys are made, used and kept on the device |
| **Database** | None of ours | What counts is on X Layer. Waiting payments are in Safe's service, the rest in your browser |
| **Hosting** | Vercel | Pages, and one small server route for the demo |
| **Integrations** | Safe's transaction service, wallets through EIP-6963 | Owners keep the tools they know |

## Run it

Node.js 20.19 or newer. No key and no settings are needed.

```sh
git clone https://github.com/duongnq2798/countersign.git
cd countersign
npm ci
npm run verify              # checks this page against mainnet
npm run dev                 # site and app, http://localhost:5173
npm run build && npm start  # as deployed, http://localhost:4173
```

The contract tests call the real Safe contracts and the real precompiles on live X Layer state. They are read-only and send nothing.

```sh
npm run test:v2          # attacks, rules, exits, app and fees, on Safe 1.4.1
npm run test:create      # opens protected Safes, then attacks them
npm run test:service     # the app when Safe's service is slow, busy or down
npm run test:v2:mutants  # removes one defence at a time; the tests must notice
```

Every command, other Safe versions, settings and a private copy of X Layer to work on: [Development](docs/DEVELOPMENT.md).

## Find your way around

| Folder | What is in it |
|---|---|
| [`contracts/v2`](contracts/v2) | The contracts that are live. Version 1 is beside them |
| [`core`](core) | The rules: hashing, decoding, keys and calls. Everything else uses these |
| [`src`](src), [`app`](app) | The site, the demo and the app, and their pages |
| [`relay`](relay) | The server that pays the demo's fees |
| [`alerts`](alerts) | The Telegram alert service |
| [`test`](test), [`scripts`](scripts) | Attacks and checks. Build, deploy, verify, count |
| [`docs`](docs) | [Architecture](docs/ARCHITECTURE.md), [security](docs/SECURITY.md), [API](docs/API.md), [evidence](docs/EVIDENCE.md), [QA report](docs/QA_REPORT.md), [design](docs/DESIGN_SYSTEM.md) |

**Building on it?** One call, `level(safe)`, tells your contract or app whether a Safe is protected. [API](docs/API.md).

## Security and reliability

- **Attacked first.** [Attack suites](docs/SECURITY.md#tests) run against Safe 1.3.0, 1.4.1 and 1.5.0. Then defences are removed from the contract one by one, and the tests have to notice each time.
- **Nothing from outside is believed.** Hashes, signers and the meaning of a payment are worked out again on the device.
- **Signatures are bound.** To this payment, this Safe, this key set, this chain and an end date. Changing keys ends every earlier approval.
- **Strict pages.** A content security policy lets the site talk to X Layer, Safe's service and our own server, and to nobody else.
- **It keeps going.** Two X Layer nodes, and payments travel by link when Safe's service is down.
- **You can leave.** One approved transaction removes Countersign.

The [security model](docs/SECURITY.md) says what each kind of thief can and cannot do. To report a problem, [open an issue](https://github.com/duongnq2798/countersign/issues).

## Roadmap

| | |
|---|---|
| **Live** | Contracts, the app from the first owner to the last payment, a second approver, payments that need both, the demo on mainnet, regular payments, history |
| **Written, not switched on** | Telegram alerts for waiting payments and announced exits |
| **Next** | An independent audit, before we suggest it for large amounts. Then more than two approvers |

## Contributing

Issues and pull requests are welcome. [Development](docs/DEVELOPMENT.md) has the setup and what a change should bring with it: for a contract, an attack test.

One developer makes Countersign. Updates: [@countersign_pq](https://x.com/countersign_pq).

## License and credits

[MIT](LICENSE). Countersign stands on [Safe](https://safe.global), on [X Layer's post-quantum SDK](vendor/xlayer-pqc) (MIT or Apache-2.0), and on [noble](https://github.com/paulmillr/noble-post-quantum) and [viem](https://viem.sh).
