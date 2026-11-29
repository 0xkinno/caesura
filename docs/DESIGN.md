# DESIGN

## Concept

A quarterly magazine about attention, printed on warm grey paper, with one green phosphor line running through it. The
landing page reads like the cover and first spread of "The Pause Issue": editorial serif headlines, wide margins, numbered
sections, hairline rules, folios, tracked small caps. The only light on the page is the G2's own green, used as glow on the
HUD mirror and on hover. A soft lavender is the colour of silence.

## Tokens

| Token | Value | One role |
|---|---|---|
| `paper` | `#F2F0EB` | page background, with a 3% fractal noise grain |
| `paper-deep` | `#E7E3DA` | panels and card backs |
| `ink` | `#15171C` | text and rules |
| `ink-soft` | `#4A4E58` | secondary text (4.5:1 on paper, checked) |
| `phosphor` | `#33F59A` | the G2 green: HUD mirror text, glows, the live dot. One accent per view |
| `lull` | `#B9AEF0` | silence and pauses in timelines, the mark fill on light |
| `signal` | `#C8402A` | break-through and refusals only |
| `hud-black` | `#07110C` | the HUD mirror background |

Glow: `box-shadow: 0 0 0 1px rgba(51,245,154,.35), 0 0 24px rgba(51,245,154,.25), 0 0 64px rgba(185,174,240,.18)`.
Never glow body copy.

## Type (self-hosted, `font-display: swap`)

| Role | Face | Licence |
|---|---|---|
| Display serif | Gambetta (Indian Type Foundry, via Fontshare) | Fontshare free licence, commercial use allowed |
| Text and UI | Satoshi (Indian Type Foundry, via Fontshare) | Fontshare free licence, commercial use allowed |
| Mono, HUD mirror, numbers | Departure Mono (Helena Zhang) | SIL Open Font Licence 1.1 |

## Mark

The musical caesura: two parallel slanted strokes. SVG with round caps, 2 px stroke at 24 px. The same mark built from 2 x 2
pixel blocks is the 24 x 24 store icon (lit pixels from 2 x 2 blocks, strokes at least 2 px). The wordmark `CAESURA` is set
in Gambetta with 0.12em tracking, and the mark sits between `CAE` and `SURA` once, on the cover only.

## Navigation

A square capsule (radius 12), floating, centred, hairline ink border, paper-deep at 70% with backdrop blur. Items: Issue,
How it works, Proof, Desk, For judges. One primary button: Open the desk. No wallet, no power button. On narrow screens the
capsule becomes a bottom sheet.

## Pages

1. **Cover**, 2. **The moment**, 3. **How it works** (three tilted cards), 4. **The instrument** (animated diagram),
5. **Measured** (numerals read from `FACTS.json`), 6. **What it will not do**, 7. **For judges**, 8. **Colophon**.
`/desk`: HUD mirror at 1x and 2x with ring buttons, the engine timeline (self above, other below, silence in lavender, the
live threshold dashed, releases in phosphor, collapses in signal), the held queue with its score parts, the audit log and
measured service status. `/proof`: charts from `FACTS.json`. `/judge`: the 15 second, 60 second, 3 minute and 10 minute
doors. `/setup`: Telegram login in the browser.

## Motion

Waveform draws in over 900 ms, the gap opens, the mark fades in, the HUD line types in, once. Section reveals: opacity and a
12 px rise over 400 ms, 60 ms stagger. Cards lift 6 px and glow on hover and on keyboard focus. `prefers-reduced-motion`
shows the final state.

## Quality bar

WCAG 2.2 AA, no horizontal scroll at 375 px, no overlapping boxes, zero console errors, two logged design passes from
captures before the video (`design-changes-1.md`, `design-changes-2.md`).

## Version 2: depth, colour and motion

Pass 3 raised the page from flat paper to layered paper. The tokens above stand; these were added.

| Token | Value | One role |
|---|---|---|
| `paper-hi` | `#FBF9F4` | top of every raised surface (cards, glass panels) |
| `sand` | `#E8DDC6` | warm field under the page, never text |
| `lull-deep` | `#6C5FC0` | the strong end of the silence colour: playhead, folios, the gradient numeral |
| `ph-deep` | `#0B9A5A` | the readable phosphor on light backgrounds (graph strokes, release marks) |
| `ember` | `#F2A65A` | the third card's glow only |

- **Backdrop.** Three blurred fields (lavender for silence, phosphor for the glasses, sand for warmth) drift slowly behind a dot grid that fades out by mid page. Fixed, behind content, ignored by assistive technology.
- **Surfaces.** Raised cards use a paper-hi to paper-deep gradient, a hairline ink edge, an inner highlight and a long soft shadow. Glass panels add a 10 px backdrop blur.
- **Cover.** The empty left side holds concentric silence rings and a ruler; the right side holds the scene (glasses, sound wave that stops, reply card floating, the ring with a tap ripple), which moves a few pixels against the scroll. Under both, the pause strip draws the whole idea: two voices, the pause, one card, an empty display everywhere else.
- **Measured.** A before and after bar pair and one large gradient numeral replace three plain figures.
- **Motion rules.** Triggers observe a container with area, never a zero-width element. Everything respects `prefers-reduced-motion`.
- **Found by looking at captures, not by the automated checks:** the hero drawing had dropped out of the first screen (grid placement), a decorative mark crossed the headline, a gradient stroke on vertical lines drew nothing, and scroll-triggered bars that start at zero width never started.
