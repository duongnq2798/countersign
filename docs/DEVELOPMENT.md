# Development

- [Set up](#set-up)
- [Commands](#commands)
- [A private copy of X Layer](#a-private-copy-of-x-layer)
- [Settings](#settings)
- [Before you send a change](#before-you-send-a-change)

## Set up

Node.js 20.19 or newer, and an internet connection: the tests read live X Layer state.

```sh
git clone https://github.com/duongnq2798/countersign.git
cd countersign
npm ci
npm run dev        # http://localhost:5173
```

The site and the app need no settings and no key. The demo at `/live` runs against the private copy of X Layer in development, see below.

## Commands

| Command | What it does | Needs |
|---|---|---|
| `npm run dev` | Site, demo and app, with reloading | |
| `npm run build && npm start` | The version that is deployed, on port 4173 | |
| `npm run verify` | Checks the live contracts, our transactions, the eight use cases, and the Safes and payments of two outside users | Internet |
| `npm run market` | Counts the shared Safes on X Layer that are in use, and those with $1,000 or more | Internet |
| `npm run ledger` | Counts every Safe on the live contract | Internet |
| `npm run diagrams` | Draws the pictures in `docs/diagrams` again | |
| `npm run contracts` | Compiles the contracts | |
| `npm run test:core` | Hashes, decoding, paper key, tokens | Internet |
| `npm run test:v2` | Attacks, rules, exits, agreement of `core` with the contract, fees, on Safe 1.4.1. Another version: `node test/v2/attacks.mjs 1.5.0` | Internet, some minutes |
| `npm run test:create` | Opens protected Safes and attacks them | Internet |
| `npm run test:service` | The app when Safe's service is slow, busy or down | |
| `npm run test:app` | The demo in the browser, every mix of stolen keys, the page of a Safe (`/safe/0x…`), the fee purse, what became of a payment, keys made by older versions | Internet |
| `npm run test:live` | The demo, on one page and with a phone that makes the key, and everything its server refuses. Uses four ports from 8551 up, or from `PORT` | Internet |
| `npm run test:alerts` | The alert service | |
| `npm run test:v2:mutants` | Removes one defence at a time and expects the tests to fail | Internet, long |
| `npm run test:cases` | Runs the 47 transactions of the use cases again at their own block, tries the budgets that the page lets a visitor try, and checks that the README says the same. `node scripts/cases-docs.mjs` writes that section | Internet |
| `npm run test:words` | No text in the app is written over by another | |
| `npm test` | The attack suite on the live contract's source, Safe 1.4.1. The first part of `test:v2` | Internet |
| `npm run test:v1` | Version 1, not in use, kept for the record | Internet |

The contract tests are read-only calls to X Layer with the real Safe contracts and the real precompiles. They send nothing.

## A private copy of X Layer

```sh
npm run devchain   # http://127.0.0.1:8545, keep it running
npm run dev        # in a second terminal
```

Then open `http://localhost:5173/app?dev=http://127.0.0.1:8545`. The wallet list shows test owners. Every step works as on mainnet and costs nothing. The demo is at `http://localhost:5173/live?dev=http://127.0.0.1:8545`; without `?dev=` it says that it is switched off. Only a development build accepts `?dev=`.

[`test/ui/journey.js`](../test/ui/journey.js) walks all screens there: paste it into the browser's console without the word `export`, then `await all()`.

## Settings

| Name | Where | For |
|---|---|---|
| `DEMO_KEY` | The hosting settings only | The wallet that pays for `/live`. Without it the page says that the demo is off |
| `DEPLOYER_KEY` | `.env.deploy`, never committed | `scripts/deploy-v2.mjs`. The website never reads it |

## Before you send a change

- `npm ci` may warn about `solc` and its helper `tmp`. They only compile contracts on a developer's computer and are in nothing that visitors load.
- A change to a contract comes with an attack test, and `npm run test:v2:mutants` must still notice every removed defence.
- A change to what a payment means goes into `core`, not into a screen.
- Text in the app lives in `src/console/text.js`. Words on a screen say what happens, in the order it happens.
- The look follows the [design system](DESIGN_SYSTEM.md).
- What was tried, and what was not, goes into the [QA report](QA_REPORT.md).
