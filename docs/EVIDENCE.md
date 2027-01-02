# What happened on X Layer mainnet

Every line links to its transaction. All of it is our own testing, except the Safes under [Who uses it](#who-uses-it).

To check it without opening the links: `npm ci && npm run verify`. It needs no key and sends nothing.

## The contracts

| | |
|---|---|
| Countersign, version 2 | [`0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e`](https://www.oklink.com/x-layer/address/0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e), [source on Sourcify](https://repo.sourcify.dev/196/0x3Dfdc7B7766155ebD36a1461A370cBa77536Fc7e) |
| Its handler for signed messages | [`0x580751f25640C985474ee3162886DD9979C93562`](https://www.oklink.com/x-layer/address/0x580751f25640C985474ee3162886DD9979C93562), [source on Sourcify](https://repo.sourcify.dev/196/0x580751f25640C985474ee3162886DD9979C93562) |

`node scripts/deploy-v2.mjs --check` proves that both were created from the source in this repository.

## Our test Safes

The first five steps are from [`0x0fd93e1e27B2599207726e59456E13b76645c4da`](https://www.oklink.com/x-layer/address/0x0fd93e1e27B2599207726e59456E13b76645c4da), the last one made [`0xc6231f23ED545e226f15BBA502fbC3f89720a19f`](https://www.oklink.com/x-layer/address/0xc6231f23ED545e226f15BBA502fbC3f89720a19f).

| Step | Fee, OKB |
|---|---|
| Two stolen owner keys try to pay: [refused](https://www.oklink.com/x-layer/tx/0xb264f2212e6e5d8a1ce5e80bf8a6e155fbfe0fd88df41c59de020bbd33a239a9) | 0.00000163 |
| [Approved with ML-DSA-65 and paid](https://www.oklink.com/x-layer/tx/0x6f771144df1694a5fdb31dcb3f7718681505513b144610e6011933e7a915b630), one transaction | 0.00000335 |
| [Approved with the paper key and paid](https://www.oklink.com/x-layer/tx/0x1be98dbe9db72f8c5cb3bde271b2e49c872c49cec5a072d924075952d4a311a2), one transaction | 0.00000698 |
| [A weekly budget approved](https://www.oklink.com/x-layer/tx/0xc9c4333cf59e0e339f77530048a58ed2ecdb5b2034adea58f0548b326c517c8c) | 0.00000377 |
| [Paid inside that budget](https://www.oklink.com/x-layer/tx/0xdcd7c355ccdc835604698a0f1c73ee364f987b4e15d4fd79cb1b73d82d40d6d8), nobody asked again | 0.00000190 |
| [A real phone makes its key and publishes the public half](https://www.oklink.com/x-layer/tx/0x82680f0c11b979d7c4f06687b7d646696909e2ba2a9046ccdde6c738549de0a7) | 0.00001810 |
| [25 seconds later the owner's wallet creates the Safe with that key](https://www.oklink.com/x-layer/tx/0x9647108d7c49731096260657a5a1bd143df18ddb22b16a17684d1b6d0e0a2f53) | 0.00000814 |
| [A new Safe, protected from its first block](https://www.oklink.com/x-layer/tx/0xc71591c680d9567bb82b667aa53314cf87d0824e4af371f32d87d2047b9748ad): created, two owners, approval keys and Countersign, one transaction | 0.00002284 |

The first of these Safes began with [version 1](../deployments/196.json) and [moved to version 2](https://www.oklink.com/x-layer/tx/0x0ed3ad48d6ba7338c522fb3ac4fc4fb014a62a51aefa24da8683c281975b315a) with one approved transaction.

## Three runs of the public demo

In a row, through [the page anyone can use](https://countersignpq.com/live), on 31 December 2026.

| Run | Safe created and protected | Theft: take the money | Theft: remove Countersign | Approved with ML-DSA-65 and paid |
|---|---|---|---|---|
| 1 | [created](https://www.oklink.com/x-layer/tx/0x20244af94c58ea35bda7e1f54635d85265ce533f36dc3e544d0a214e0383fad4) | [refused](https://www.oklink.com/x-layer/tx/0xc7502871393fa1017e37ff07d7a48bc00362bd517a3c6731b6b5873e804c9a84) | [refused](https://www.oklink.com/x-layer/tx/0x6dd18d30326fdbc4cea0a5d7f24f0ddce516f5d9f8e5ee82a48e107584acc0e0) | [paid](https://www.oklink.com/x-layer/tx/0x57d44fae6b11bff41433dacece16ff9e59ffe32c4d8652dbb851b9f1cc781b15) |
| 2 | [created](https://www.oklink.com/x-layer/tx/0xd305c2c34e8d7739679a655bb3a1956be1d0dc4cd574d53810815c08ecf82716) | [refused](https://www.oklink.com/x-layer/tx/0x22ed524b7fa3e2e68d9ec8efb23192e9ac68e8ebfb8c02cdb53b9c72c6f23692) | [refused](https://www.oklink.com/x-layer/tx/0x79ba01c31c399363583606feae193015a1becd106c85471b0440466bdd40b0bf) | [paid](https://www.oklink.com/x-layer/tx/0xcaf74937e1d9a96f43df0007d6a5c5602dd5d8b0cdf43f7bcd79d8781745292e) |
| 3 | [created](https://www.oklink.com/x-layer/tx/0xb2482b587a08900a49f9ed812851f4e011c82ac8d8bcdcbc61b788c6b17130e3) | [refused](https://www.oklink.com/x-layer/tx/0x5882bb778f6e776733ee7056a6dbbdfef49c9647e7c63af7d88463f5605c992a) | [refused](https://www.oklink.com/x-layer/tx/0x8c8bac98c47fba65711cdb4401f0f4572e25d24d4462d7c521af90514a2bb018) | [paid](https://www.oklink.com/x-layer/tx/0xbbd86f6315f8f00f309f64881a2f0f846a69f59c13376eac185f804f2e2a36ed) |

## The demo with a real iPhone as the lock

Our own run on 2 January 2027. A computer showed the code. An iPhone scanned it with its camera, made the approval key in the browser and kept it. The computer held both owner keys and never had that one.

| Safe created and protected | Theft with both owner keys | Approved on the iPhone with ML-DSA-65 and paid |
|---|---|---|
| [03:50:05 UTC](https://www.oklink.com/x-layer/tx/0x8b6ef6b95f192f52bcf1479a526d627031294b8e768144f622f4e613348c91da) | [refused, 03:50:49 UTC](https://www.oklink.com/x-layer/tx/0x2a9e16d4c6ca80caa13494d16362670039fedcfb23920cfa18d054d3d6c6701a) | [paid, 03:51:35 UTC](https://www.oklink.com/x-layer/tx/0x2bfdc30a0431ce00b42df3e0564a27c64d216ff345fbb929e90dbb588899c883) |

[The result page](https://countersignpq.com/safe/0x6F883bbB9c5AaC23d3770fF47DFda95D7f604a0d#theft=0x2a9e16d4c6ca80caa13494d16362670039fedcfb23920cfa18d054d3d6c6701a&paid=0x2bfdc30a0431ce00b42df3e0564a27c64d216ff345fbb929e90dbb588899c883) reads all of it from X Layer again. The chain shows the keys and the signatures. That the key was on a phone is our word: a key looks the same wherever it was made.

## A payment that two devices approved

On 2 January 2027 we made a Safe of our own, [`0xb558Cc96dE59A2EB965b36393A34CAAa6eAAEAab`](https://www.oklink.com/x-layer/address/0xb558Cc96dE59A2EB965b36393A34CAAa6eAAEAab), and gave it two approvers on two devices, both needed. This is our own test, not a user's.

| UTC | What happened | Fee, OKB |
|---|---|---|
| 11:22:29 | [The Safe is created and protected](https://www.oklink.com/x-layer/tx/0xbd27906448b61c34c7faddf7cbbf7193d629048d68bd4ea48110df0687f1b416), with one approver | 0.00002225 |
| 11:27:49 | [The second device's public key is put on X Layer](https://www.oklink.com/x-layer/tx/0xd9a5fddb83e54e2282b2ac40b803af3309e3f4f657a53cbe508f283e0b79ba3c) | 0.00002433 |
| 11:28:24 | [The first device approves the change, and from now on both are needed](https://www.oklink.com/x-layer/tx/0xc035fecc933e471bfb54c677863cfabf1d9928c4575db582d803d97385290744) | 0.00000339 |
| 11:30:09 | [One device approves a payment of 0.0001 OKB. Its signature is kept on X Layer](https://www.oklink.com/x-layer/tx/0x9100feb7c99344a0c5bd46e4cc1105d11456692d4bfb0e5f0de37b43b1e8c90c); no money moves | 0.00001637 |
| 11:30:31 | [The other device finds that signature, adds its own, and the payment runs](https://www.oklink.com/x-layer/tx/0x646e569ab1189a61c96fd7b5fa204e13f8c1ae5198cf2f789c17b4cf0b69378d) | 0.00000742 |

The contract's event names both keys: `signers` is 3, the first and the second bit. The two approvals were sent from two different accounts. [The receipt in the app](https://countersignpq.com/app#/0xb558Cc96dE59A2EB965b36393A34CAAa6eAAEAab/tx/0xd53c1801ca62abe0570d5cd9ba8b4fd879019b55662b5b42133280f230c3a392) reads it from X Layer again. That the keys were on two devices is our word.

## Eight use cases

On 2 January 2027, between 12:06 and 12:38 UTC, our script ran eight situations of a shared Safe, each in a new test Safe of our own: 47 transactions, 35 went through and 12 were refused by the contract, as intended. Every step with its transaction is in the [README](../README.md#eight-use-cases-run-on-mainnet), and [countersignpq.com/cases](https://countersignpq.com/cases) plays all of them through again on X Layer. The script held every key, those of the owners, of the phone, of the paper key and of the thief, so nothing here says that a person or a phone was there. Payday, the supplier and the two approvers were run twice, because the first run showed less than it could: the changed name and the changed address came after the rule was used up, and the kept approval was not the one that paid. The first runs stay in the file, under `earlier`. The record is [deployments/cases-196.json](../deployments/cases-196.json), the script [scripts/cases.mjs](../scripts/cases.mjs).

`npm run test:cases` asks X Layer for each of them: did it end as we say, does it end the same way when it is run again at the block before, with the same reason, and is each approved transaction refused when its approval is left out? For the changed name and the changed address it also asks whether the right payment would have gone through at that moment. It would.

## Who uses it

`npm run ledger` reads every Safe on the live contract and sorts it into three groups: protected by accounts that are not ours, made by the public demo, and ours. The list of our own accounts is at the top of [`scripts/ledger.mjs`](../scripts/ledger.mjs).

| Safe | Created and protected | Money put in | Approved payments by 2 January 2027, 08:48 UTC |
|---|---|---|---|
| [`0xae86507F54d817DDf59B610cd2A71FC6D1CD458E`](https://www.oklink.com/x-layer/address/0xae86507F54d817DDf59B610cd2A71FC6D1CD458E) | [1 January 2027, 16:59 UTC](https://www.oklink.com/x-layer/tx/0x309800b8a35bb3e73fe7be6558323f857ecc3c68eee96838b4a2e604c668f520), in one transaction | [0.001 OKB, 1 January 2027, 17:15 UTC](https://www.oklink.com/x-layer/tx/0xe7ccd8f2ffe2b04cbe22ab64efea8fd4fb8c5c07f7ca3422c9e7cd8caa129344), from another wallet of that person | 1: [0.0005 OKB, 17:41 UTC, with ML-DSA-65](https://www.oklink.com/x-layer/tx/0x3c9c52a7ec9a210622dcb233f322e56e7f273d35f40c60215ef9f36803a73306), back to the owner's own wallet |
| [`0x59f55d8e657D7139255c09578753EaA03988E2D8`](https://www.oklink.com/x-layer/address/0x59f55d8e657D7139255c09578753EaA03988E2D8) | [2 January 2027, 08:44 UTC](https://www.oklink.com/x-layer/tx/0xa55224fd736b8d66bf2c79f57494a472a4d43a91b9acf7d0495c64b962415454), in one transaction | [0.0005 OKB, 2 January 2027, 08:45 UTC](https://www.oklink.com/x-layer/tx/0x11920b046e0e0f48d0d0dd43b20343c1f748081e6c7d3ba63f44dedfafddd9d9), from the owner's wallet | 1: [0.0001 OKB, 08:46 UTC, with ML-DSA-65](https://www.oklink.com/x-layer/tx/0x4843d3d35863a540522656c869cf1a20e7ae032744d9b8f3e9952e927ac25242), back to the owner's own wallet |

Each has one owner, a person we invited, who used their own money. None of our accounts owns them, made them or paid their fees. X Layer cannot prove who a person is, so that part is our word.
