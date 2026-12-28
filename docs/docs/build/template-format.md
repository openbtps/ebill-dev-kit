---
title: Building a template
---

# Building a template

A template is the look of a document: its colours, fonts, bands, shapes and where each detail sits. You design it in
**plain HTML and CSS** on your own computer, with the sample documents the kit gives you. The kit compiles your design
into the template format's JSON, `template.json`, and **only that JSON is pushed**. eBillAddress never receives your
HTML or CSS.

There are no eBill attributes, classes or markers of any kind. You type the sample's values where you want them (the
sample invoice's number where the number goes, its total where the total goes) and the kit finds each fact **by its
value**, the way BoundView's own capture does.

```bash
ebill app init my-template --template
cd my-template
ebill app samples invoice   # the values to type
ebill app preview           # your HTML beside the compiled template
ebill app compile           # writes template.json
ebill app validate          # the checks eBill runs when you push
```

The finished example is [`examples/tide-template`](https://github.com/openbtps/ebill-dev-kit/tree/main/examples/tide-template):
an invoice, a receipt and a letter, from HTML to the `template.json` that is pushed.

:::info Early access
eBillAddress's own layout engine and checks are being built now. Until they are published, the kit draws your compiled
template with an **interim renderer** of its own (the browser's flexbox and grid, one continuous page), and runs its
own copy of the checks, written from the same rules. Both are replaced by eBill's engine and checks when those are
published; what passes then on your computer passes at push. Until eBillAddress accepts the template format at push,
`ebill app deploy` of a template in it is refused by eBill.
:::

## A template project

| File                   | What it is                                                                                                                              |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `design/<kind>.html`   | A design for one kind: `invoice.html`, `receipt.html`, `payslip.html`, `letter.html` or `agreement.html`. Any of them.                  |
| `design/template.css`  | The look. Every custom property on `:root` that is a colour becomes one of the theme's colours, by its name (`--primary` is `primary`). |
| `design/template.toml` | The page size (`a4` or `letter`), and which theme colours a business may change, with the label eBill shows beside each colour picker.  |
| `design/fonts/`        | eBill's fonts, bundled. Use them by name.                                                                                               |
| `template.json`        | The compiled template. `ebill app compile` writes it; never edit it by hand. It is the only file of the template that is pushed.        |

A kind you do not design is drawn with eBill's default layout for it, in your theme's colours and fonts, so every
template covers every kind, including kinds eBill adds later.

## Samples, and how facts are found by value

`ebill app samples <kind>` lists the full sample of a kind: every fact with its value, every list's rows, the logo and
signature images, and a letter's body. Each kind also has **"missing optional"** variants (no due date, no tax, no
discount, no notes, no logo) and **stress documents** (very long names, the longest amounts, 60 lines, a full payslip,
a three-page letter, Latin Extended text). `--sample <name>` lists one of them.

How the compiler reads your design:

- **A value is found whole, as a word**: nothing but space or punctuation beside it. `INV-2026-0042` in "Invoice
  INV-2026-0042" is the invoice number, and "Invoice " is your own words.
- **Money in any grouping and decimal mark**, with its prefix or suffix: `$3,886.58`, `3.886,58 €`, `AUD 3,886.58`.
  The template keeps the way you wrote it, and eBill writes every amount that way.
- **Dates in any of BTPS's patterns**: `17 Dec 2026`, `17 December 2026`, `Dec 17, 2026`, `17/12/2026`, `2026-12-17`
  and the others the samples list.
- **An address over lines**: a `<br>` or any white space where the value has a line break.
- **Lists**: write every row of the sample's list (the three invoice lines, both earnings), each in its own element
  (a `<div>` or a `<tr>`), drawn alike. The kit finds each row by its description, then the row's other facts inside it,
  so a line's amount is never taken for the total. The rows become one `repeat`; the element just before the first row,
  showing no fact, is the list's header; a second row with a different fill gives the stripes.
- **The logo and a drawn signature** are `<img src="sample-logo.svg">` and `<img src="sample-signature.svg">`.
- **A letter's body**: paste the sample body (`ebill app samples letter` prints it as HTML) into one element, and style
  its `p`, `h2`, `ul` and `li`. eBill writes each letter's own body in those styles.
- **Optional facts**: a part of the design that shows only an optional fact, such as a due date and its label in one
  element, is shown only when the document has it. Put a label and its value in one element so they come and go
  together. A discount column (the cell and its header) appears only when a line has a discount.
- **Everything else is your own words**, in the template's words table, and is checked (see below).

**The same JSON on every computer.** The compiler takes sizes, tracks, gaps and positions from your CSS as you wrote
it, never from what the browser measured (text widths and heights differ with each system's fonts rendering), so
`ebill app compile` writes the same `template.json` on macOS, Windows and Linux, in Chrome, Edge or Chromium. The
space between blocks comes from their margins, collapsed as CSS collapses them.

A fact written across two elements (`<span>INV-</span><b>0042</b>`) is not joined: write each fact in one element.

## The CSS the template format carries

| You write                                                                                                                                                      | It becomes                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `display: flex` (row or column, `gap`, `align-items`, `justify-content`, `flex-wrap`, `flex-grow`)                                                             | a stack                                                                                                                                                                                            |
| `display: grid` with `grid-template-columns`/`-rows` in px, %, `fr`, `auto`, `minmax()`, `repeat(n, …)`; `grid-column`/`grid-row` by line numbers and spans    | a grid, its tracks as written                                                                                                                                                                      |
| blocks one under another, with margins                                                                                                                         | a stack, the space between them as the browser laid it out                                                                                                                                         |
| a `<table>`                                                                                                                                                    | a stack of grid rows; each column as its first row's cell declares its `width` (px or %), any other column a share of what is left. Use `table-layout: fixed` so the browser draws it the same way |
| `position: absolute` with `top`, `right`, `bottom`, `left`                                                                                                     | a placed node, pinned to its positioned ancestor or the page. Decoration and fixed words only, never a fact                                                                                        |
| `position: fixed` with `bottom: 0` / `top: 0`                                                                                                                  | the page's footer / header region, repeated on every page. It may hold facts (a remittance line, the payee)                                                                                        |
| any other `position: fixed`                                                                                                                                    | page art, repeated on every page                                                                                                                                                                   |
| `padding`, `background-color`, `linear-gradient()`, `radial-gradient(circle, …)` (up to 8 stops)                                                               | a frame's padding and fill                                                                                                                                                                         |
| borders, each side, `solid`, `dashed`, `dotted` or `double`; `border-radius`                                                                                   | a frame's border and corners                                                                                                                                                                       |
| `opacity`                                                                                                                                                      | opacity                                                                                                                                                                                            |
| `transform` (rotate, scale, skew, flip) on an element with nothing in it                                                                                       | a shape, the transform worked into it                                                                                                                                                              |
| inline `<svg>` with `path`, `rect`, `circle`, `ellipse`, `line`, `polygon`, `polyline`                                                                         | shapes                                                                                                                                                                                             |
| `font-family` (a catalogue family), `font-weight`, `font-size`, `line-height`, `letter-spacing`, `text-align`, `text-transform`, `color`, `-webkit-line-clamp` | a type style                                                                                                                                                                                       |
| `break-inside: avoid`                                                                                                                                          | keep together across a page break                                                                                                                                                                  |

Anything else is refused at your own element and CSS rule, in plain words, for example:

```text
design/invoice.html
  div.badge  (box-shadow, set by `.badge` in template.css)
    shadows are not carried: BoundView draws no shadow
```

Refused: shadows, filters, blend modes, clip paths and masks, floats, multi-column text, underlines, outlines, named
grid areas, `order` and reversed directions, sticky positioning, `::before`/`::after` content, background images and
`<img>` other than the sample logo and signature, form controls and media, list markers (draw them as words or
shapes), text in an SVG, a `text-transform` on a fact (a fact is shown exactly as eBill writes it), a transform on
something holding text, and a fact inside a placed node. The design loads nothing from the network: a font or
stylesheet from anywhere else is refused, and the kit fetches nothing.

## Fonts

Every font in eBill's catalogue is in `design/fonts/`, so you design with exactly the faces eBill draws:
**Geist**, **Geist Mono**, **Source Serif 4** and **Atkinson Hyperlegible Next**, each a variable font (any weight
in its range), subset to Latin, Latin-1 and Latin Extended-A, under the SIL Open Font License. A template uses at most
**7 faces**; a face is one family at one weight (Geist 400 and Geist 700 are two). No other font is accepted, because
a custom font could draw one digit as another.

## Colours a business may change

Each colour on `:root` is a theme colour. The ones listed in `design/template.toml` get their own full colour picker in
the business's template settings, with your label:

```toml
[colours.primary]
label = "Main brand colour"

[colours.secondary]
label = "Accent"
```

Expose at least `primary` and `secondary`. Everywhere your CSS uses that colour (`var(--primary)`), the business's
choice is used.

## Previewing

`ebill app preview` writes `.ebill-preview/index.html`: your HTML beside the compiled template drawn, for the full
sample, each "missing optional" variant and each stress document, with what could not be carried and what the stress
checks found under each. The compiled side is drawn by the kit's interim renderer until eBill's engine is published.

`compile`, `preview` and `validate` read your design in a real browser on your computer, through Playwright: Google
Chrome or Microsoft Edge if installed, or the Chromium that `npx playwright-core install chromium` fetches once.
`EBILL_BROWSER` may name another Chromium-based browser.

## Validating

`ebill app validate` runs the checks eBill runs when you push, with the same names and wording:

| Check                     | Refused when                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `template-schema`         | any unknown key or value; any wrong type; a `format` eBill does not know                                      |
| `template-json-size`      | JSON over 96 KiB, or over 1,500 nodes                                                                         |
| `template-words`          | not plain words; payment or contact details; text that looks like an amount or a date; a status or trust word |
| `template-fonts`          | a face not in eBill's font catalogue; more than 7 faces                                                       |
| `template-required-facts` | a required fact of any kind you design not bound, or bound only under a condition                             |
| `template-placed-facts`   | a fact inside a placed node                                                                                   |
| `template-limits`         | over 8 gradient stops, 500 shapes, 30,000 path characters or 150 pieces of words per page, 20,000 in one path |

Then, in the browser: `template-design` (something in the design cannot be carried), `template-compiled` (`template.json`
is not what your design compiles to: run `ebill app compile`), and `template-stress`: every kind you design is drawn
with every sample and stress document, and each fact must be shown in full, at 8 px or more, with 4.5:1 contrast
against everything behind it (3:1 at 24 px, or 18.66 px bold), against every stop of a gradient.

**Words a template may say.** Plain words only: no `<` or `>`, no hidden or right-to-left characters, no run of 4 or
more digits, no web, email or `$` address, nothing that looks like an amount or a date, and no status or trust word
(_paid, unpaid, overdue, due now, copy, draft, void, cancelled, refunded, signed, verified, certified, authentic,
encrypted, secure, delivered, BTPS_). Whole words only, so "Signature" is fine. Only eBill writes amounts, dates and
statuses. `{page}`, `{pages}` and `{n}` are filled by eBill.

## Publishing

```bash
ebill app validate
ebill app deploy
```

`deploy` pushes `ebill.app.toml`, `listing.toml` and `template.json`, never `design/`. eBill checks it again, its
release review checks your shapes for lettering, figures, logos and stamps drawn as shapes (refused), and once
released, businesses install it from the Marketplace. A template is **free or a one-time price**
(`[pricing] model = "free"` or `"one_time"`); never a subscription.
