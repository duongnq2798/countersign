# Design system

The rules behind the site, the mainnet demo and the app. The code is the source of truth: [style.css](../src/style.css) holds what every page shares, [stage.css](../src/stage.css) the robbery, [site.css](../src/site.css) the site's other sections.

## The idea

A payment is a paper order that hangs on its Safe by a perforation.

- **Paid:** the order tears off and leaves with the money.
- **Refused:** it pulls, gets stamped and stays where it is.

So the headline, "Steal both keys. The money stays put.", and the picture say the same thing, without colour, sound or reading. The same paper is the payment order in the app ([Order.jsx](../src/console/Order.jsx)): every owner signs a line, and the last line is the countersignature. It also returns for the real transactions, for the explanation, and at the end for the visitor's own Safe.

## The protective lines

Paper money carries fine lines that a forger cannot draw again. Our lines are drawn from the Safe's own ML-DSA-65 public key ([weave.js](../src/weave.js)): the first 24 numbers of each of its six polynomials set the waves, and each polynomial is one ring of the seal. Another key gives another drawing, and a Safe keeps its drawing until its approval key changes. It is on the orders of the two demos, on the Safe's card in the app and on the refused payment on the front page, whose numbers come from mainnet ([sample-lines.mjs](../scripts/sample-lines.mjs)).

| State | Lines |
|---|---|
| Countersign off | Every line is the same, faint, and stops at the perforation |
| Turned on | The Safe's own lines run out of the Safe and across the order |
| Theft pulls at the order | They darken, and are seen whole in the gap |
| Refused | They hold; the seal turns red |
| Being approved | The six rings turn at the speed of the thumb until their gaps stand in line |
| Paid | They let go at the perforation, and the order leaves |

Three rules. They never cross an amount, an address or a status: those places are measured and left free. They stay fainter than any word. They never move without one of the events above.

They are a picture, not a check. Nobody should compare drawings to decide whether to pay; the app has seven check words for that.

## Colour: one job each

| Token | Value | Job |
|---|---|---|
| `--bg` | `#131211` | the desk everything lies on |
| `--ink`, `--dim` | `#f6f2ec`, `#b0a89e` | text on the desk |
| `--paper` | lavender `#d6c7ff` to peach `#ffd3bd`, always from the Safe outward | payment orders and the Safe's card |
| `--violet` | `#5a1fe0`, words `#4a17bf` | countersigned |
| red | stamp, solid `#c91c0c`; words on paper `#9c1005`, words on the desk `#ff6a55` | refused or stolen |
| `--dark` | `#17130f` | print and the owners' ink |
| `--lilac` | `#c9b6ff` | the logo, focus rings, and answers from X Layer on the desk |

Red and violet always come with a word, so nothing depends on seeing colour. A theft from an unprotected Safe is stamped "Paid" in black, and "Taken" on the page of a real Safe (`/safe/0x…`), where nobody was paid. Violet "Paid" appears only after a countersignature.

## Type

Funnel Display for headings, names, amounts and stamps. Geist for everything else. The system's monospace for addresses, keys and hashes only. Amounts use tabular figures, so digits do not jump while they count.

The headline is one line and exactly as wide as the paper under it: its size is the content width divided by 17.08. Below 900 px it breaks at the full stop.

## Space and shape

- One content width for every section: at most 1,240 px, or 1,440 px on a large screen.
- Paper has 6 px corners. Screen panels have 16 to 20 px. Buttons are pills.
- The paper is the only gradient, with a paler version of it on the phone's screen, and it carries the only pattern. No shadows, no glow. One sheet has one gradient, also when it is torn or split into parts. The one cut-out is the perforation, because the order tears there.
- The third line starts with an ✕, as on a paper form. It is the same mark as in the banner, and it stays empty until the countersignature.
- The dialog that connects a wallet has a strip of the same paper as its head, and one list under it, parted by hairlines. On a phone it comes up from the bottom. A wallet without a picture gets its first letter.
- No two neighbouring sections share a layout: a stage, a stack of slips, five keys over an order, four moments on one sheet, one priced sheet, questions, a form.
- Below the questions to X Layer, every screen has paper on it.
- Widths are measured from the page, never from the window (`100%` and `cqw`, not `100vw`): a window on Windows includes its scrollbar, and that broke the headline in two.

## Evidence

- A claim stands next to its result and the place to check it: a transaction, the verified source, the contract, the test.
- What the visitor's browser can ask X Layer itself, it asks, with keys made on the spot. The block at which it began to ask stands above the answers. When X Layer is silent, the row says so and shows no result.
- Results from earlier, by others or by us, stand under their own heading and in white, not in the lilac of a live answer.
- No scores, no badges and no logos of others.

## What would a thief have to steal?

`src/steal.jsx` and `src/bench.js`. Five things lie above an order: two owner keys as tags, two phones, one paper slip. Each is a switch. What is stolen turns to paper and slides onto the order, and its signature is written on its own line.

- The answer comes from X Layer. The code knows which story the keys tell, for the words only; it does not know who wins. If X Layer is silent, the section says so and offers another try.
- Only the newest choice is answered. An answer to an earlier one is thrown away.
- Under each answer stands one reason and, where there is one, the next thing worth trying. Three presses lead through the whole idea.
- "Taken" is shown as plainly as "Refused". A page that only shows wins proves nothing.

## Header and footer

One pair for every page of the site (`src/frame.jsx`, `src/frame.css`). All addresses are in `src/links.js`, all words in `src/text.js`.

- **Header.** Logo, sections, GitHub and X, Open app. Above 900 px it stays on the screen, and a pen stroke marks where the reader is. Below, it scrolls away and the sections move into a menu that also works without the page's code.
- **Footer.** It opens with the third line of the order, and we sign it when the reader arrives. Then the links in five columns: product, security, on X Layer, open source, built on. Every link opens something that exists.
- **App.** The app keeps its own short header with the wallet, and a one-line footer.
- The first Tab on a page is "Skip to content". Icons have names. A link that opens a new tab says so to a screen reader.

## Buttons

- One filled button per screen. It names what happens: "Steal 5,000 USDT0", not "Get started". The one exception is the start of the mainnet demo on a computer, where two ways of equal standing are offered: the visitor's own phone, or this page.
- It stays in one place through the demo. On a phone it sits directly under the order.
- The next step's button appears in the same place, so a double click counts once. A finger's second tap cannot be told from a new one, so a button that throws something away never stands where the last one was. Where a step is only waiting, the heading gets the focus, not the way out.
- It works from the first frame. A press before X Layer is connected is kept, not lost.

## Motion

Only three events are strong: ink being signed, the stamp landing, and the money moving. Everything else fades or shifts by a few pixels in 0.3 seconds or less.

| Event | What moves |
|---|---|
| Signing | The second owner starts when the first is nearly done, as two people would |
| Waiting | The order leans on its perforation until X Layer answers |
| Verdict | The stamp falls in 0.18 s; the paper moves at contact |
| Paid | 0.42 s after the stamp, the order tears off and the balances change |
| Refused | The order snaps back, and the empty line turns red |
| Paper key | Signing takes seconds, so the third line is written that slowly |
| A key is stolen | It slides 22 px onto the order and tilts a little, and its line is signed |
| The robbery's first press | Each key leans towards the order while its own signature is written |
| A live answer | The words rise by 6 px, and a line runs once under the row. The row has its full height from the start, so nothing below it moves |
| A refused order under the pointer | It pulls 7 px and holds: the lines stay whole in the gap. A paid one slides further away |
| Approval | The visitor's thumb writes the third signature and turns the seal. Let go early and both run back |

Nothing loops, nothing takes over scrolling, and no section waits for an animation before it can be read. No effect invents an answer: the stamp comes only after the node has replied.

With reduced motion, signatures, amounts and stamps appear finished, and the colour and opacity changes stay.

## Words

- Short sentences for someone who has never seen the product.
- One name per thing, from the button to the result.
- What is not running yet is labelled "Coming next".
- A simulation is called a simulation next to the headline.
