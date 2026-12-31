# Design system

The rules behind the site, the mainnet demo and the app. The code is the source of truth: [style.css](../web/src/style.css) holds what every page shares, [stage.css](../web/src/stage.css) the robbery, [site.css](../web/src/site.css) the site's other sections.

## The idea

A payment is a paper order that hangs on its Safe by a perforation.

- **Paid:** the order tears off and leaves with the money.
- **Refused:** it pulls, gets stamped and stays where it is.

So the headline, "Steal both keys. The money stays put.", and the picture say the same thing, without colour, sound or reading. The same paper returns for the real transactions, for the explanation, and at the end for the visitor's own Safe.

## Colour: one job each

| Token | Value | Job |
|---|---|---|
| `--bg` | `#131211` | the desk everything lies on |
| `--ink`, `--dim` | `#f6f2ec`, `#b0a89e` | text on the desk |
| `--paper` | `#c9b6ff`, one flat colour | payment orders and the logo's field |
| `--violet` | `#5a1fe0`, words `#4a17bf` | countersigned |
| red | stamp, solid `#c91c0c`; words on paper `#9c1005`, words on the desk `#ff6a55` | refused or stolen |
| `--dark` | `#17130f` | print and the owners' ink |
| `--lilac` | `#c9b6ff` | the logo and focus rings; the same colour as the paper |

Red and violet always come with a word, so nothing depends on seeing colour. A theft from an unprotected Safe is stamped "Paid" in black. Violet "Paid" appears only after a countersignature.

## Type

Funnel Display for headings, names, amounts and stamps. Geist for everything else. The system's monospace for addresses, keys and hashes only. Amounts use tabular figures, so digits do not jump while they count.

The headline is one line and exactly as wide as the paper under it: its size is the content width divided by 17.08. Below 900 px it breaks at the full stop.

## Space and shape

- One content width for every section: at most 1,240 px, or 1,440 px on a large screen.
- Paper has 6 px corners. Screen panels have 16 to 20 px. Buttons are pills.
- Flat colour only: no gradients, no shadows, no background pattern. The one cut-out is the perforation, because the order tears there.
- The third line starts with an ✕, as on a paper form. It is the same mark as in the banner, and it stays empty until the countersignature.
- No two neighbouring sections share a layout: a stage, a stack of slips, a close-up with notes, a rate list, a form.

## Buttons

- One filled button per screen. It names what happens: "Steal 5,000 USDT0", not "Get started".
- It stays in one place through the demo. On a phone it sits directly under the order.
- The next step's button appears in the same place, so a double click counts once.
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
| Approval | The visitor's thumb writes the third signature. Let go early and the ink runs back |

Nothing loops, nothing takes over scrolling, and no section waits for an animation before it can be read. No effect invents an answer: the stamp comes only after the node has replied.

With reduced motion, signatures, amounts and stamps appear finished, and the colour and opacity changes stay.

## Words

- Short sentences for someone who has never seen the product.
- One name per thing, from the button to the result.
- What is not running yet is labelled "Coming next".
- A simulation is called a simulation next to the headline.
