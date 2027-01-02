# QA report: the site and the mainnet demo

31 December 2026. How the new site was checked, what the checks found, and what has not been checked.

## Three review cycles

**1. Creative, by the author.** Every step photographed, and the motion captured as frames. Changed: the stamp no longer covers the amount, the tear stays clear of the button, the paper edge returns in the proof section, and sections stop sharing one layout.

**2. Three independent reviews of the live site,** each by an AI reviewer with its own browser and no knowledge of the others: creative direction, UX and accessibility, engineering. They returned 35 findings.

**3. Fixes, then a second pass** over every changed screen and every failure they had reproduced.

| Found | Now |
|---|---|
| The first press seemed to break the headline's promise | The first round says "First, a Safe without Countersign", and the order carries a "Countersign off" or "Countersign on" label |
| "Safe" was never explained | The first sentence explains it |
| "Rewind with Countersign on" stood still for about 3 s | 0.4 s. The slow signature is made while the visitor reads |
| With X Layer's node silent, the button waited about a minute | Six seconds a try, and the second try goes to another node run by OKX |
| After a failed connection the main button stayed dead | One press reconnects and continues |
| A double click skipped the lost-phone scene | The second click is ignored |
| "Nothing is sent" was hidden on phones | Shown |
| On small phones the words and the slider fell below the screen | Words, then phone, then button, all in view at 360 by 640 |
| The paper key was drawn as a dot code | Drawn as what it is: 24 numbered words |
| Checking a Safe lost keyboard focus and could leave an old verdict beside a new address | Focus stays, and a new address clears the old answer |
| Shared links had no picture | They have one |
| Without scripts the page was empty | The headline and first sentence are in the HTML |

## 1 January 2027: the lines come back, drawn from the key

The flat version of the same day was clear but had no face of its own. The lavender and peach paper is back, and its lines are now drawn from the Safe's post-quantum public key ([how](DESIGN_SYSTEM.md#the-protective-lines)). A new table on the front page lets the visitor's browser ask X Layer three questions itself.

| Found while building it | Now |
|---|---|
| Lines and seal ran through "Countersignature" and "Valid" | Every amount, address, status and label is measured and left free |
| At 360 by 640 the stamp covered the address | It stands under it |
| Between 640 and 1,024 px "Valid" touched the next column | Only the tick is drawn there; the word stays for screen readers |
| The table's links were dark on dark | Light, and underlined |
| The first draft made a slow signature on the page's own thread | It is made in a worker, so the page never stops |

Run on the production build: the whole demo at 1440x900 and 375x812, with the keyboard only at 1280x800, old links, a damaged phone code, a missing page and a stranger's frame. On the development server: 1920x1080, 1024x768 with reduced motion, 768x1024, 640x340 and 360x640, the app's tabs, and the mainnet page on the private chain, desktop and phone. No console errors from our pages and no sideways scroll. Text on the paper measures 4.88:1 or more at both ends of its colour. Core 110/110, alerts 106/106, demo server 25/25, fee wallet 9/9, `npm run verify` 50/50. The app's 22-step journey passed on the private chain.

All 45 broken variants of the contract were run again, and the tests caught every one. The first pass ran out of time and printed two as "survived" without having finished them; run again on their own, both were caught. A suite that is cut off is now reported as an error, not as a survivor.

Four reviewers also read the move to Next.js. Fixed from their findings: Next.js loads a file named `.env`, so the deploy key now lives in `.env.deploy`, which it does not; the local server listens on this computer only; the error page loads again instead of repeating a failed download; the app's icons also answer below `/app`, where Safe{Wallet} looks for them.

Then three reviewers looked at the new code, the pictures and the words, and three others tried to refute what they found. Fixed:

| Found | Now |
|---|---|
| In the signed USDT0 transfer both owner keys were marked "Valid", but the Safe refuses before it looks at them | No mark there. The other two attacks keep it, because the Safe checks the owners first |
| When X Layer did not answer a second attack, the page still said "Refused" from the one before | The old verdict is cleared as soon as a new attack starts |
| Two earlier results stood among the live answers and looked like them | They have their own heading, "Checked before you came", and another colour |
| With reduced motion the lines still drew themselves | Nothing draws itself |
| At 1366 by 657 the slider was below the window | It is brought into view |
| On a phone the order did not say whether Countersign is on | It does |
| The mainnet page said "Countersign on" before its Safe existed | "No Safe yet", and the lines wait too |
| When Safe's service was away, the app's regular payments showed the wrong sentence | Its own sentence, and a button to try again |

While checking these we found one more: the page is drawn before its code arrives, and a press in that moment was lost. It is now kept and carried out, also on a phone slowed down six times.

## 1 January 2027: header and footer

Checked on the production build: header, menu and footer on the front page, `/live`, `/app` and a missing page at 1440x900, 1024x768, 768x1024 and 375x812; no sideways scrolling, no console errors. The whole demo again at 1920x1080, 1440x900, 1366x657, 1024x768 with reduced motion, 768x1024, 640x340, 375x812 and 360x640. The demo with Tab and Enter only, the skip link, and the menu by keyboard. All 25 footer links: every address answered, except that OKLink refuses scripts, so its contract and transaction pages were opened in a browser. On the private chain: the mainnet demo at two sizes and the 22 steps through the app.

## 1 January 2027: flat colour (replaced the same day)

The order's gradient, wave pattern, pen ring, tilted key slips and shadows are gone. The paper is one flat lilac, the third line starts with an ✕, and the stamp is one solid block. The behaviour did not change.

Checked again after the change: the whole demo at 1920x1080, 1440x900, 1024x768, 768x1024, 640x340, 375x812 and 360x640, with no console error and no sideways scroll; the mainnet page on the private chain, desktop and phone; the app's four tabs. On small phones the stamp now stands clear of the signatures. Text on the lilac measures 4.67:1 or more.

## 1 January 2027: Next.js

The site, the app and the demo's server moved from Vite to Next.js 16. The screens and the contracts did not change. Addresses are now `/live` and `/app`; the old ones redirect and keep the part after `#`.

Run again on the production build unless noted: the whole demo at 1920x1080, 1440x900, 1024x768 with reduced motion, 375x812 and 360x640; the app's tabs; old links, a damaged phone code, a missing page, and a stranger's site trying to frame the app. On the development server with the private chain: the mainnet page and the app's 22-step journey. Core 110/110, alerts 106/106, demo server 25/25, `npm run verify` 50/50.

## 1 January 2027: creating a protected Safe, and two rounds of review

New that day: a Safe that is protected from its first block, payment orders in the app that look like the one on the front page, any ERC-20 token, the state of every owner, a fourth live question, and `npm run ledger`.

The new code was reviewed in two rounds, four reviews and then three: security, engineering, UX, and the view of a judge. The reviewers were AI models, and every finding went to a different model whose task was to refute it. What survived was fixed:

| Found | Now |
|---|---|
| Two owners who made a payment within a minute could be given the same number | The number is always asked afresh |
| When the last owner signed on another device a moment before the approval, the approval was only recorded | The payment runs at once |
| The first repair of that put late signatures in the wrong order, so a Safe would refuse about half of them. The second round caught it | Signatures are ordered in one place. Tried with two browsers, in both orders |
| A new Safe's address came from a server, and its random number lived only in the open page | The address is worked out on the device, and an unfinished Safe can be finished after a reload |
| Somebody who created the empty Safe first could block the opening for good | The opening goes on without that step, to the same owners and the same protection |
| Leaving the page while making keys lost them without a word | It asks first |
| With Safe's service away, the app said "No payments waiting" | It says that it cannot know, and offers to try again |
| After a failed read, the last screen could call a Safe protected that was not | Only X Layer's own answer leads to that screen |
| A token called `USDT0.` or `U$DT0` kept that name | It is shown by its address, and every token off our list carries its address |
| Signatures that arrived with a link were not passed on once the service was back | They are |
| On a phone without a wallet, "Connect wallet" led nowhere | A link that opens the page in OKX Wallet, and one to copy. The first follows OKX's documentation and has not been tried on a phone |
| Tiny amounts in alerts and in the Safe checker were shown as 0 | "under 0.00000001" |

Run after the last fix:

| Check | Result |
|---|---|
| The app on a private copy of X Layer, 25 steps in one go | 25/25 |
| The same with an owner who took OKX's upgrade | 6/6 |
| Creating Safes: 1 of 1, 2 of 2, 2 of 3 and 7 of 10, then robbing them | 40/40 |
| Core, Safe's service, demo engine, fee wallet, alerts | 121/121, 17/17, 19/19, 9/9, 106/106 |
| Contract on Safe 1.4.1 and 1.5.0: attacks, rules, timing, core match | 264/264, 471/471, 28/28, 26/26 on each |
| Fees paid by others, upgraded owners | 22/22, 36/36 |
| Live contracts: `npm run verify`, demo server | 50/50 (53/53 with the new Safe), 25/25 |
| Production build: whole demo at 1440x900 and 375x812, keyboard only, a phone slowed six times, old links, a stranger's frame, the app's pages at 390 and 1100 px | Completed, no script errors, no sideways scrolling |

The contracts did not change, so their 45 broken variants were not run again. Creating a Safe was then done on mainnet.

**On X Layer mainnet, the same day:** [one transaction](https://www.oklink.com/x-layer/tx/0xc71591c680d9567bb82b667aa53314cf87d0824e4af371f32d87d2047b9748ad) through the public page created our own test Safe `0xc6231f23ED545e226f15BBA502fbC3f89720a19f` with two owners, its approval keys and Countersign, for 0.0000228 OKB. The ready screen came 3.8 seconds after the button. Read back from two nodes: Safe 1.5.0, 2 of 2 owners, no modules, and Countersign as guard, module guard and fallback handler. A payment with both genuine owner signatures and no approval is refused with `PostQuantumApprovalRequired()`; with the guard taken away in the simulation, the same signatures go through. That payment was simulated, not sent. The wallet in this run was a test program, not a wallet app.

This run also found a mistake in `npm run ledger`: only the first address in its list of our own accounts was recognised. It is fixed. The counts given before were right, because no other account on that list had switched on protection for another Safe.

## 1 January 2027: a shorter check of the paper key

Making keys asked people to tap all 24 words again, in order. It now asks three questions, one from each third of the list: which word has this number, out of six words from the same paper. A wrong answer brings another number. A double tap does not answer the next question, and the keyboard keeps its place.

The same pictures showed that "Use fingerprint or face" was cut off on phones. Buttons now move to the next line.

Run again: all 25 steps of the app, one of which starts with a wrong answer; the 6 steps of an owner with OKX's upgrade; the new check at 320, 375 and 1280 px; and the app's other pages at 320 and 375 px, where no button is cut off.

## 1 January 2027: when the browser refuses a passkey

On one Windows computer the browser’s passkey window was closed, several times, and the app only answered "You closed the request". It did not say what the window was for or how else to go on.

Changed: the app asks for this device's own check and not for a phone or a USB key; it says before it starts that the browser asks twice, and why; each refusal has its own message; after a refusal the passphrase becomes the main way on, with the 24 words kept; and a passkey that was made but not opened is used again instead of making a second one.

Tried with a simulated fingerprint reader: success, a refused check and a new try, a second window that is closed, and a device whose passkeys cannot hold a key. Not tried with a real fingerprint reader.

## 1 January 2027: the first Safe made with a wallet app

We made a Safe on mainnet with an ordinary browser wallet and a passphrase: `0x22DA104f43aa760cE3287DB9074Ece44343A0cF2`. It is ours, not a user's. The passkey did not work there, in a desktop browser on Windows, after several tries, so it may fail for others too. Passkeys have not been tried on a real phone yet.

Changed: the passphrase is now the first way to lock a key, with a box to show what was typed; fingerprint or face is a second choice on the same screen. When a Safe is empty or holds too little, the payment form shows its address and a code to send money to. The narrow header's balances are in line with the address again.

Run again: all 25 steps of the app, and the four passkey cases with a simulated reader.

## 1 January 2027: putting money in, and the first payment made by hand

From the Safe above we sent 0.00002 OKB with an ordinary browser wallet and a passphrase. It was approved with ML-DSA-65 and paid on mainnet, for a fee of 0.00000364 OKB. A person did it on the public site, not a test program. It is our own payment, not a user's.

Before that, the payment form was mistaken for the place to put money in, and "0,0002" was refused without saying why. Changed: an owner puts money in from the connected wallet, on the same page; a decimal comma is named and a button offers the amount with a point, which is never assumed; the Safe's own address as a payee is explained; and the balance at the top is asked for twice after a payment, because it stayed old for some seconds.

Run again: all 25 steps of the app, now with money put in from a wallet, and the core tests, 123/123.

## 1 January 2027: the dialog that connects a wallet

Made again with the paper of the payment order as its head. Tried at 926, 375 and 320 pixels with made-up wallets: a wallet that answers late after another was pressed is ignored, a closed request is named and can be tried again, a row says when it waits for the wallet, Escape and a press outside close it, and a browser without a wallet is told what to do. All 25 steps of the app passed again.

## 1 January 2027: diagrams and documents

Six diagrams are drawn by `npm run diagrams`. Each was opened as a picture, and a script looked for words that overlap or leave their box. Three independent readers compared them and the documents with the code; what they found wrong was corrected. Every transaction named in the documents was looked up on X Layer, 23 of 23 with the outcome that is stated. The steps to install, build and start were followed in a clean copy.

The same round found that the new wallet dialog drew its lines before it was open, which left errors in the browser's console on the public site. That is fixed and checked on a production build.

## 1 January 2027: the approval key moves to a phone

A new Safe can now get its key from a phone: the computer shows a code, the phone makes the key and publishes its public part, and both show seven words to compare. An independent AI reviewer attacked this before it went online and came back with twelve findings, each reproduced on a private chain.

| Found | Now |
|---|---|
| Opening a link was enough to leave somebody else's fee purse on a phone, and the app could later ask to fill it | A link alone stores nothing. Such a purse is only spent from, and its address is never shown |
| If the Safe was created with other keys, the phone kept waiting, or called it protected | It says in red that the Safe uses another key. It goes by what it made itself, not by the link |
| Scanning again, or going back, made a second key | The phone returns to the key it has, also when it could not pay to publish it yet |
| On iPhone the advice to use the Home Screen led nowhere, because that app starts empty | The link can be copied and pasted there |
| The computer's search for the key could start over without end after a long break | It goes on where it stopped. Tried with a day of blocks and a server that keeps refusing |

All 18 replayed cases pass, with two or three separate browsers. It was then done once for real on mainnet, by hand, with a real phone and an ordinary browser wallet. The phone [published its key](https://www.oklink.com/x-layer/tx/0x82680f0c11b979d7c4f06687b7d646696909e2ba2a9046ccdde6c738549de0a7) and paid the fee itself. 25 seconds later the wallet [created the protected Safe](https://www.oklink.com/x-layer/tx/0x9647108d7c49731096260657a5a1bd143df18ddb22b16a17684d1b6d0e0a2f53). That Safe is ours, not a user's. The same round made Countersign explain 17 common requests to contracts that a Safe runs, such as a new owner or new code. Each is shown as a request with a warning, never as a promise of what the contract will do.

The checker on the front page had turned away 392 of the 2,412 Safes we found on X Layer, 16%, because they run another official build of the same three versions. Those five builds have now passed the attack and rule suites too, 264/264 and 471/471 each, and the checker accepts them.

## 1 January 2027: owners who took OKX's post-quantum upgrade

On Safe 1.5.0 such an owner can now sign with the post-quantum key and sends no transaction. Simulated against the live contracts, 96/96: accounts from OKX's factory, and the code of a real upgraded account with a test key added for the simulation. Altered, expired and misplaced signatures are refused. In a browser, on a private copy of X Layer, all eight steps with an upgraded owner passed on Safe 1.5.0, and all six on 1.4.1. No released OKX Wallet has been tried, and neither has the limit that Safe's service is reported to put on long signatures. On-chain approval is always offered as the other way.

Run on this version: core 182/182, creating a Safe 44/44, Safe's service 17/17, alerts 106/106, search for phone keys 8/8, `npm run verify` 113/113, and the 27 steps of the app.

## 1 January 2027: on the mainnet demo, the visitor's phone makes the approval key

Until now the computer made the demo's approval key and could pass it to a phone in the code. That contradicted what the product is for. Now the code carries the two owner keys only, which are stolen in this story, and the phone makes the approval key itself. Everything below ran on a private copy of X Layer, with separate headless Chrome browsers for the computer and the phone. It has not been done with a real phone on mainnet yet.

| Tried | Result |
|---|---|
| The whole story, four times, after the fixes below | From the press on the phone to a protected Safe 4.1 to 4.7 seconds on the phone; the computer went on about 1 second later. From the slide to "Paid" on the computer 1.3 to 2.5 seconds, 0.2 to 1.1 seconds after our server had answered the phone |
| A phone on a slow line with a processor four times slower | Protected after 5.7 to 10.1 seconds |
| The code scanned twice, two phones at the same moment | One holds the key. The other says that the key was already made |
| The computer reloaded at the code, after the theft, and while it waits for the approval | It goes on where it was |
| The phone reloaded with the key, and with a key whose Safe was not open yet | The same key is used |
| The phone's tab closed before the approval | The computer offers a run on one page, and that run ends at "Paid" |
| The payment approved before the computer asked for it | The order comes up and is stamped |
| The code opened in the browser that shows it | Both pages say that the key is on the same device |
| Our server refuses the phone, or cannot be reached | The phone says so and keeps its key for the next try. The computer calls nothing protected |
| X Layer silent while the computer waits | It says so and keeps asking |
| A damaged code, an older code with a key in it | The damaged one is named, the older one still works |

An independent attack on this change then found the following. Each was reproduced, fixed and tried again in the browser on 2 January 2027.

| Found | Now |
|---|---|
| A double click, or Enter held down, on "Next: approve a payment" pressed "Use one on this page" and threw the visitor's Safe away | At the payment step that is a small link in another place, and the heading has the focus. Tried with second clicks after 0.18 and 0.7 seconds at five widths, and with Enter held |
| With the run on one page, Enter held down on the same button also approved the payment. The slide in the app is the same one | A held key no longer approves |
| A theft sent at the same moment as the payment failed for another reason (`GS026`), was called refused by the lock, and went into the link | Only the contract's own reason counts |
| "It was never on this computer" was said although a copied link may be opened on the same computer | Said for a scanned code only |
| A phone that slept through more than six other transactions never found the theft | It searches every block where the demo wallet sent something, oldest first |
| A reload while X Layer gave no receipts lost the theft | What was answered is kept in the tab. What was not is asked for again |
| One old answer made the phone say that its Safe was not open | After it was seen open, only the payment changes that |
| The start gave no sign while our server was asked | The button says so, and an early press is kept |
| A made-up code could show a stranger's address as the demo wallet while our server was silent | No key is made until our server has named the wallet |

## What was run on 31 December, before Next.js

| Check | Result |
|---|---|
| Whole landing demo: three attacks, slide, lost phone, paper key, at 1920x1080, 1440x900, 1024x768, 768x1024, 375x812, 360x640 and 640x340 (a laptop at 200% zoom) | Completed, no console errors, no sideways scrolling |
| First screen at 320x640 | No sideways scrolling. The button is partly below the first screen |
| Whole landing demo on the public site with Tab and Enter only | Completed, and focus always lands on the next thing to press |
| Both nodes blocked, then back | Clear message, and one press continues |
| Main node blocked | Demo runs on the second node |
| Mainnet demo on a private copy of X Layer, desktop and phone | Create, two refused thefts, approve, paid |
| Safe checker with a protected and an ordinary Safe | Correct answers from mainnet |
| Demo engine test | 19/19 |

Run on the same day, before the last site changes, which did not touch the code they test: `npm run verify` 50/50, core 110/110, mainnet demo relay 25/25, alerts 106/106, contract and core agreement 26/26, fee wallet 9/9, and the 22 steps through the app.

**On X Layer mainnet:** three complete runs in a row through the public page, 12 transactions, each checked by its receipt. After the review fixes went live, one more complete run passed: [created](https://www.oklink.com/x-layer/tx/0x62cec49a648cc0b85f4cbda8fc8533c88db14dab4c3fd714bc2dd5ede9ccffd5), [refused](https://www.oklink.com/x-layer/tx/0xf07585b381a69ce4e4051249edf1a9acfecfac1df2fb47bf924717e251f469af), [refused](https://www.oklink.com/x-layer/tx/0x5a197438dbf76bc3138d3259ccbbb35df23a3073833691cb9a83d8ec8e3fdd1f), [paid](https://www.oklink.com/x-layer/tx/0xd48e0e0fa80b8f929808151ee4faa36625007c1cf90dfdc0e8b55f7ea07d3d00). The first three are linked in [Evidence](EVIDENCE.md#three-runs-of-the-public-demo) and all four are our own test runs.

## 2 January 2027: a second approver, and what three reviewers found

Reviewers read the design as a thief would, used the app as a new tester, came back to a Safe days later, and read everything as a judge. What they found and could show was fixed the same day:

- **Second approver.** The paper words are compared with the paper key before this device signs, so a server that lies about the current keys gets no signature. A removal is approved with the paper key, which the other device cannot refuse. Either device can still refuse what the other approved, until it has run. Both screens say that leaving a payment alone does not stop it.
- **Wallets.** The app follows the account chosen in the wallet, says when it is not an owner, explains a request that is still open, and checks that the wallet really changed to X Layer before it sends money.
- **Regular payments.** One that waits behind another number no longer asks for an approval, which could have paid somebody twice. A new one for the same address says what it takes the place of. When Safe's service lags, the list says that something may be missing.
- **The 24 words** are covered until somebody asks for them, as a tester proposed, and again when the page is left. They can be copied, with a warning.
- **A forgotten passphrase** now leads to the paper words on the same screen.

Every step of `test/ui/journey.js` ran on private copies of X Layer, on a computer's or a phone's screen size, and the second approver on both. The second approver had not been used on mainnet or with two real devices at that time; [that happened the same day](EVIDENCE.md#a-payment-that-two-devices-approved).

## 2 January 2027: payments that need both approvers

Three reviewers read the change, each from another side: what a stranger on the chain can do, what two people see on their screens, and whether anything that worked before changed. What they found was fixed before it went live, and the cases that matter most became tests:

- **A copied signature.** Somebody could copy the first approver's signature to the next place with a later end, and the second device would have sent something the contract refuses. Each signature is now checked against the exact payment, keys and end that it is kept for.
- **A spoilt place.** One cheap call to CreateX can make a place unusable while it still looks empty. Both devices now pass over such a place. Checked with a simulated call on X Layer.
- **An approval without an end.** A first signature that claims to count for longer than the app ever gives is passed over.
- **A payment decided meanwhile.** Before the first signature is kept, the contract is asked again, so nobody pays a fee for a payment that was just refused.
- **Both slide at the same moment.** The screen says that both have approved and that one of them slides once more.
- **A changed choice.** A second code no longer shows the words of the first one.

`test/pair.mjs` has 35 checks. With simulated calls, the live contract accepts both signatures, refuses one alone and one given twice, and accepts one for a refusal. The walks `bothAdd`, `bothPay`, `bothRefuse`, `bothLate`, `bothAtOnce` and `bothSwitch` ran on private copies of X Layer, and so did every older walk after the change.

**On mainnet, with two real devices.** At 11:30 UTC on 2 January 2027 a person, not a test program, approved a payment of our own test Safe on one device and then on a second one. The first signature was [kept on X Layer](https://www.oklink.com/x-layer/tx/0x9100feb7c99344a0c5bd46e4cc1105d11456692d4bfb0e5f0de37b43b1e8c90c) (818,673 gas), and 22 seconds later the payment [ran with both](https://www.oklink.com/x-layer/tx/0x646e569ab1189a61c96fd7b5fa204e13f8c1ae5198cf2f789c17b4cf0b69378d) (296,690 gas). `npm run verify` checks that the signature in the second transaction is the one that was kept in the first.

## 2 January 2027: eight use cases on mainnet

**What was built.** A script ran eight situations of a shared Safe on mainnet, and [countersignpq.com/cases](https://countersignpq.com/cases) shows them. Every transaction can be played through again on X Layer from the visitor's browser, those with an approval also without it, and three of the Safes can be paid from in a simulation.

**Review.** Three AI reviewers on the finished page: is every sentence true, is the code right, and would a judge with two minutes understand it. 26 findings. The ones that mattered most:

| Found | Now |
|---|---|
| The changed payroll and the changed supplier address were refused after the rule was used up, so the right payment would have been refused as well | Both were run again with new Safes, before the rule was used. A check asks X Layer whether the right payment would have gone through at that moment: yes |
| The first approval that was kept on X Layer was not the one in the payment | Run again. The payment carries exactly the kept signature, and a check compares the two |
| If a payment had also gone through without its approval, the page would have said nothing | That counts as a different answer, and the page says so |
| A different answer was reported as "got no answer" | The two are counted apart. Tested with a false answer put in between |
| Without a connection the button stayed busy for minutes | It gives up after about ten seconds |
| A screen reader heard 63 messages during one run, and 31 links with the same name | One message, and each link names its step |
| At 1000 px the header was too narrow for its links | The menu button takes over below 1100 px |

**The footer** was rebuilt: what to do next, four columns, and a large signature at the end. Every link that leaves the site now carries an arrow, here and in the whole site. Checked at 1440, 900 and 390 px on `/`, `/cases`, `/live` and a Safe page: no arrow stands alone on a line, and nothing scrolls sideways.

**The Countersign SDK** ([`packages/sdk`](../packages/sdk/README.md)) was built apart from this. 48 tests on private copies of X Layer and 6 on mainnet, which only read, pass. It was not tried in a browser, and it is not on npm.

## 2 January 2027: the front page rebuilt below the first screen

**What was wrong with the page before.** Four AI critics read the live site, each from one side: a judge with two minutes, a treasury lead, a designer and a front-end engineer. The page explained the rule with three steps of text, where the product itself can show it. The proof came late, and the setup, the plans and the fair questions were thin or missing.

**What was built.** "What would a thief have to steal?" lets the visitor take any of five keys and choose the rule. X Layer runs each theft on the real contracts and answers. The mainnet transactions come first, then four moments of setting it up on one sheet, the plans, and the answers to four fair questions. No package was added.

**Round 1, our own look at five window sizes.** The headline broke in two and the main button left the screen as soon as Windows showed a real 15 px scrollbar. All widths now follow the page and not the window. The stamp was cut off on phones.

**Round 2, three AI reviewers** on the production build: creative, use, engineering. 27 findings, some of them the same. The ones that mattered most:

| Found | Now |
|---|---|
| With "Either phone", taking both phones said "It took all four" although three were enough. With "Both phones", the words said one line was empty and the order showed two | Each of the ten cases has its own words, and words that do not fit X Layer's answer are never shown |
| The stamp lay on the signatures it judges | Clear of both at 390, 640, 820 and 1440 px, measured |
| The keyboard lost its place after every step | The heading takes the focus |
| If the worker with the keys failed once, "Try again" waited for ever | Every new try starts a new worker |
| On a phone the reason stood below the screen | The order of the parts changed, and the page moves to the answer when it has to |
| "X Layer answered again" was spoken when nothing had answered | Only after three real answers |

**Round 3, after the changes.** The production build was walked again: tab order, space and arrow keys, 12 quick presses, an outage and the recovery, reduced motion, and the whole robbery on a phone. All passed. Whole-page pictures at 1440, 1100, 820 and 390 px show no sideways scroll. Between 1366 and 1920 px wide, with a real scrollbar, the headline stays on one line, the main button is on the screen and layout shift is at most 0.004. Scripts at first load went from 323 kB to 294 kB.

Run on the final code: core 239/239, answers of the theft section 64/64, the page of a Safe 71/71, demo engine 11/11, checks of the live contracts 123/123. During the walks several browsers asked X Layer's public server at once, and it turned some requests away. The page asked again by itself, and the walks went on.

## Not checked

- More than one real phone, or a real screen reader. Other phone sizes were emulated in Chrome.
- Safari and Firefox.
- A released OKX Wallet in the app.

## 2 January 2027: a page for every Safe, the visitor's phone as the lock, and receipts

Three changes were built apart from each other. For each, a second AI reviewer then tried to break it, and the builder reproduced and fixed what was found: 14 findings for the page of a Safe, 8 for the demo, 14 for the app. The ones that mattered most:

| Found | Now |
|---|---|
| A contract that pretends to be a Safe could make the app show "Paid" | "Paid" needs genuine Safe code at that block and, for tokens, the token's own record of the transfer. Otherwise the page says that it cannot confirm it |
| The page of a Safe said "failed" when the owners had just switched Countersign off | The protection is read in the same call as the simulated theft |
| A second click at the payment step of the demo threw the Safe away | The way out is a small link in another place, and the heading takes the focus |
| A theft that failed because the payment had just gone through was called refused | Only the contract's own reason, `PostQuantumApprovalRequired`, counts as refused |
| A list of Safes said "Nothing waits" while one had an announced exit | That Safe comes first, in red |

Run on the merged version: core 239/239, what became of a payment 57/57, the page of a Safe 71/71, demo engine 11/11, fee wallet 16/16, phone keys 8/8, Safe's service 19/19, the live demo 114/114. On a private copy of X Layer: the steps of the app at 1000 and 390 px, a computer and a phone as two separate browsers (both said Paid 0.3 s apart), and the demo with a phone as the lock.

**On a real iPhone, on mainnet, the same day.** The camera opened the code, the phone made the key, the computer's theft with both owner keys was refused, and the payment approved on the phone went through: [created](https://www.oklink.com/x-layer/tx/0x8b6ef6b95f192f52bcf1479a526d627031294b8e768144f622f4e613348c91da), [refused](https://www.oklink.com/x-layer/tx/0x2a9e16d4c6ca80caa13494d16362670039fedcfb23920cfa18d054d3d6c6701a), [paid](https://www.oklink.com/x-layer/tx/0x2bfdc30a0431ce00b42df3e0564a27c64d216ff345fbb929e90dbb588899c883). From the new Safe to the payment: 90 seconds. Two things came out of it, both fixed: the computer's last screen did not say that the phone had signed, and the phone drew dark bars above and below the light page.

**What the first person who was not us ran into.** They wrote down 24 words, chose a passphrase and signed, and only then the app said that the wallet had no OKB for the fee. The first screen now says what creating costs and what the connected wallet holds, and the line changes by itself when the money arrives. The same on the last screen, before a phone gets its fees, and before the keys for an existing Safe are made. New step `feeAhead` in `test/ui/journey.js`, run with an empty wallet at 1000 and 390 px.

Not checked: Safari on a computer, Firefox, and the app's new screens on a real phone.
