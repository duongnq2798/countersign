# Design research for the Countersign site

Written on 31 December 2026, before the redesign. It records what we looked at, what we took and what we left out.

## Where the project stood

- **Stack.** React 19, Vite 8, motion 15, plain CSS with custom properties. Two fonts, both self-hosted. A strict content security policy. Three pages: the site, the app and the mainnet demo. Since 1 January 2027 they run on Next.js 16; see [QA_REPORT.md](QA_REPORT.md).
- **Strongest asset.** A demo that is not a video. The visitor holds both owner keys and robs a Safe. Every answer comes from an X Layer node running the real contracts.
- **Strongest image.** A payment order on security paper, with ink signatures, a third line and a rubber stamp. No other product in this field looks like it.
- **What held it back.**
  - The proof, the explanation and the prices were three rows of equal cards, the layout every generated page has.
  - More than a dozen text sizes, several of them too close together to read as a hierarchy.
  - Both signatures were drawn at the same moment, so it looked like one machine and not two people.
  - The page ended on a price list, not on the visitor's own Safe.
  - One button, "Protect this Safe", had almost no contrast on its card.

## Repositories

Nothing from these repositories was installed. We read their documentation and source and used the ideas with what the project already has.

### Worth integrating as rules

| Repository | What we use |
|---|---|
| [emilkowalski/skills](https://github.com/emilkowalski/skills) | Durations and curves as tokens; one lead per moment; reduced motion means gentler, not none |
| [anthropics/skills](https://github.com/anthropics/skills), frontend-design | Open with the most characteristic thing the product has; one name per action from start to end |

### Techniques worth adapting

| Repository | What we take from it |
|---|---|
| [lochie/torph](https://github.com/lochie/torph) | The timing of its stamp: fast fall, a hard stop, then rest. The paper shakes at the moment of contact |
| [rough-stuff/rough-notation](https://github.com/rough-stuff/rough-notation) | Hand-drawn pen marks, used rarely and only on facts, as fixed SVG paths |
| [codrops/LineHoverStyles](https://github.com/codrops/LineHoverStyles) | A line that is drawn under text links |
| [enesozturk/dimensional-drawing](https://github.com/enesozturk/dimensional-drawing) | Explaining by annotating the real object |
| [Leonxlnx/cinetic](https://github.com/Leonxlnx/cinetic) | One object that survives every scene: the payment order |
| [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) | Cause, pause, result |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | One authored moment per page |
| [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | Sections that follow from one another |
| [Nutlope/hallmark](https://github.com/Nutlope/hallmark) | One print texture and a budget for it; no two neighbouring sections with the same composition |

### Worth studying

| Repository | Why only that |
|---|---|
| [codrops/OnScrollTypographyAnimations](https://github.com/codrops/OnScrollTypographyAnimations) | Shows how scale alone can carry a section. Its scroll effects need GSAP |
| [greensock/gsap-skills](https://github.com/greensock/gsap-skills) | Good vocabulary. A second animation library would add weight for things motion already does |
| [kaankiziltug/logo-design-skill](https://github.com/kaankiziltug/logo-design-skill) | Used as a check of the mark: its stroke was too thin at small sizes |
| [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md) | Confirms giving each colour one job |

### Left out

| Repository | Why |
|---|---|
| [Ephibbs/flowtoken](https://github.com/Ephibbs/flowtoken) | For streamed chat text, which this page does not have |
| [WinterCore/react-text-transition](https://github.com/WinterCore/react-text-transition) | motion already does this |
| [tameemsafi/typewriterjs](https://github.com/tameemsafi/typewriterjs) | Typed text makes people wait to read |
| [codrops/ScrollBlurTypography](https://github.com/codrops/ScrollBlurTypography) | Blurred headings hurt reading, and it bundles GSAP |
| [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | Its suggestions for crypto and security are the look we want to avoid |

We also looked at the first screens of linear.app, stripe.com, family.co, 1password.com and safe.global. All of them show one headline, one or two buttons and little else. None lets a visitor do the thing itself.

## 1 January 2027: certik.com

We studied how [CertiK](https://www.certik.com/) earns trust, not how it looks.

| What works there | What we did with it |
|---|---|
| Every service has its number beside it | Every claim has its result beside it, and a link that proves it |
| Findings are shown as a table: what, how serious, what happened | "Or ask X Layer yourself" is a table: question, answer, how, where to look. The browser asks the first three; the last two are earlier results and stand apart |
| One idea per section, much space, thin rules between | Kept: a stage, slips, a table, a close-up, a rate list, a form |
| Dark page, one strong colour | We keep lavender and peach paper on a dark desk. None of the sites we looked at has it |

Left out: security scores, badges, client logos and an "audited" mark. We have none of these to show. What CertiK shows as a picture of a report, we let the visitor run: the browser asks X Layer three questions and prints the answers.

## 2 January 2027: the middle of the page

Four AI reviewers looked at the live site without knowing of each other: creative direction, UX, motion, engineering. All of the first three named the same weak place. The robbery at the top was strong, and below it came two and a half screens of thin lines and grey text. The newest feature, a Safe that needs both approvers, was one sentence in the longest paragraph.

| Question | Decision |
|---|---|
| A new look? | No. The paper, the lines from the real key and the dark desk are what people remember. The new parts are made of them |
| What should the middle be? | Something the visitor does. They choose which keys a thief holds, and X Layer answers. A picture of two signatures would only have claimed it |
| Could it be faked with a table of 64 answers? | It could, and nobody would notice. So it is not: each answer is a call to the real contracts, and `test/bench.mjs` holds all 64 against the rules in plain words |
| Scroll effects for the steps? | No. Each step stands still, and the page can be read at any speed |
| From the repositories | The line under a link that is drawn over a resting one (codrops/LineHoverStyles). Nothing else was needed, and no dependency was added |

What changed in order: the refused theft opens the proof, the number of other people's Safes stands beside the heading, the theft question follows, then how to turn it on, then the price on paper with a button, then four fair questions.

## Constraints we kept

- No new dependency.
- No effect may invent an answer. The stamp waits until both signatures are written, about a second. If X Layer is slower than that, the page says it is waiting.
- Nothing on the page that is not true today, unless it is labelled as coming.
- Nothing takes over scrolling.
