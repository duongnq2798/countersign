<p align="center"><img src="brand/logo-256.png" width="96" alt="Countersign logo"></p>

# Countersign

**A post-quantum approval for the Safe multisig your team already uses on X Layer.**

Whoever collects enough owner keys, by theft today or with a quantum computer later, takes the whole treasury. With Countersign on, a Safe also needs a post-quantum signature over that exact transaction. X Layer's precompiles verify it on-chain. The Safe, its address, its owners and its funds stay where they are.

| Key | Scheme | Where it lives | Used for |
|---|---|---|---|
| Approval key | ML-DSA-65 (FIPS 204) | on a device, or in an OKX post-quantum account | everyday approvals |
| Paper key | SLH-DSA-SHA2-128s (FIPS 205) | 24 words on paper | a lost device |

No admin, no upgrade switch, no fee. If every post-quantum key is lost, the owners can leave after a public wait of 7 to 30 days. [How it works and what it does not stop](docs/SECURITY.md).

## Live on X Layer mainnet (version 1)

| | |
|---|---|
| Guard | [`0x6107ade0c3179612f175a7c323131b4d1afe3a05`](https://www.oklink.com/x-layer/address/0x6107ade0c3179612f175a7c323131b4d1afe3a05) |
| Handler | [`0xae9be5b357df07bbb5081cfc8326f606dee7c66d`](https://www.oklink.com/x-layer/address/0xae9be5b357df07bbb5081cfc8326f606dee7c66d) |

What happened in our own test Safe ([`0x0fd93e1e27B2599207726e59456E13b76645c4da`](https://www.oklink.com/x-layer/address/0x0fd93e1e27B2599207726e59456E13b76645c4da)). It is ours, not a user's:

1. Both owners signed a transfer, nobody approved it: [refused](https://www.oklink.com/x-layer/tx/0xc1048b2172fb9bf9cbdb6b70497c4782fa993e0b07e4185bf3fec289acdcd51e)
2. [Approved with ML-DSA-65](https://www.oklink.com/x-layer/tx/0x28336a25f6bcc0c835647172151cfa9ae4d43da6323744d6a569896589718411), then [paid](https://www.oklink.com/x-layer/tx/0xca682fdbbf370412d64967a9ceab565badd018f49f70e852b22d88dbcb91fd11)
3. [Approved with the paper key](https://www.oklink.com/x-layer/tx/0xc1abe7f44a10e3f9b885d7cd9884bf64c8119475de397f187a8feed59a735a9a), then [paid](https://www.oklink.com/x-layer/tx/0x2d388332b022dacdffb57592d6664af67972d7d4785ddda0878f1cb1f6d4557f)

## In development (version 2, not deployed)

- **One step.** Approve and pay in the same transaction.
- **Teams.** 1 to 8 approval keys with a threshold, plus one paper key. Yes needs the threshold, no needs one key.
- **Regular payments.** Approve a supplier budget or an exact payroll list once. The owners can then repeat it each day, week or month without the phone.
- **An exit you can object to.** Owners alone can leave only after a public wait. An approved payment cancels a pending exit, and one post-quantum key can object to it. Someone has to notice it.
- **Hidden modules blocked** on Safe 1.5.0, and off-chain Safe messages that need both kinds of signature.
- **A phone app**, in English and Vietnamese. The full journey passes on a private copy of X Layer; it has not been used on mainnet yet.
- **Alerts** in Telegram for waiting payments and announced exits. Written and tested, not running yet.

Code: [`contracts/v2`](contracts/v2), [`web/src/app`](web/src/app), [`alerts`](alerts).

## Run it

Needs Node.js 20.19 or newer.

```sh
npm ci
npm run dev              # the site and the in-browser demo, http://localhost:5173
npm test                 # version 1: attack tests on Safe 1.4.1
npm run test:v2          # version 2: attacks, rules, exits, app and zero-fee route
npm run test:v2:mutants  # breaks one defence at a time; the tests must notice
```

The contract tests are read-only calls against live X Layer state, using the real Safe contracts and the real precompiles. They need internet access, send nothing and need no key.

| Folder | What is in it |
|---|---|
| [`contracts`](contracts) | Version 1 (live) and version 2 |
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
