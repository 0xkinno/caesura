# Design pass 1 (from captures)

Captured with `scripts/check-site.ts --shots` and `scripts/e2e-desk.ts` at 375x812, 1280x800 and 1920x1080.

| Seen in the capture | Change |
|---|---|
| Landing, "Measured" section blank in the full page capture | The numerals fade in on scroll. The capture script now scrolls the whole page before it shoots, so what is checked is what a visitor sees. |
| Landing body text in two CSS columns produced overlapping text boxes in the overlap check, and the second column read worse | One column at 64 characters, 19 px. |
| `/desk` at 375 px scrolled sideways by 251 px | The single column grid could grow past the viewport. Columns are now `minmax(0, 1fr)`. |
| Tables scrolled sideways with no keyboard access (axe serious) | Scroll regions are focusable and labelled. |
| Setup page secondary text 4.0:1 on white | Darkened to `#666`, 5.7:1. |
| Timeline: the `release` and `collapse` labels print on top of each other when they happen within half a second | Labels are staggered on two rows (pass 2 applied it). |
