---
title: Building a template
---

# Building a template

A template is the look of a document: its colours, fonts, bands, shapes and where each detail sits. You design it in
**plain HTML and CSS** on your own computer, with the sample documents the kit gives you. The kit compiles your design
into the template format's JSON, `template.json`, and **only that JSON is pushed**. eBillAddress never receives your
HTML or CSS.

The kit checks, compiles and draws your template with **eBillAddress's own code**: the template format's schema and
checks, its sample documents, and the layout engine that turns a template and a document into the BoundView receivers
see (`@ebilladdress/templates`, generated from eBill's template engine, its code unchanged). What passes on your computer passes when you push.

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
every kind (an invoice, a receipt, a payslip, a letter and an agreement), from HTML to the `template.json` that is
pushed. [A worked example](#a-worked-example) below walks through it.

:::info Early access
Until eBillAddress accepts the template format at push, `ebill app deploy` of a template in it is refused by eBill.
:::

## A template project

| File                                                    | What it is                                                                                                                                                                   |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `design/<kind>.html`                                    | A design for one kind: `invoice.html`, `receipt.html`, `payslip.html`, `letter.html` or `agreement.html`. Any of them.                                                       |
| `design/template.css`                                   | The look. Every custom property on `:root` that is a colour becomes one of the theme's colours, by its name (`--primary` is `primary`).                                      |
| `design/template.toml`                                  | The page size (`a4` or `letter`), which theme colours a business may change (with the label eBill shows beside each colour picker), and any font sets it may choose between. |
| `design/fonts/`                                         | The design's font files and `fonts.css`, their `@font-face` rules. The template carries its fonts, made from these files.                                                    |
| `design/sample-logo.png`, `design/sample-signature.svg` | The sample's logo and drawn signature: where you show them, eBill draws the real ones.                                                                                       |
| `template.json`                                         | The compiled template. `ebill app compile` writes it; never edit it by hand. It is the only file of the template that is pushed.                                             |

A template covers the kinds you design, and only those: a business using it for another kind is told this template
does not cover it.

## Samples, and how facts are found by value

`ebill app samples <kind>` lists the full sample of a kind: every fact with its value, every list's rows, the logo and
signature images, and a letter's body. Each kind also has **"missing optional"** variants (no due date, no tax, no
discount, no notes, no logo) and **stress documents** (very long names, the longest amounts, 60 lines, a full payslip,
a three-page letter, Latin Extended text). `--sample <name>` lists one of them.

How the compiler reads your design:

- **A value is found whole, as a word**: nothing but space or punctuation beside it. `INV-2026-0042` in "Invoice
  INV-2026-0042" is the invoice number, and "Invoice " is your own words.
- **Money as eBill writes it**, in one of three ways: with its currency's mark (`A$8,810.00`), with its code
  (`8,810.00 AUD`) or plain (`8,810.00`). The template keeps which way you wrote, and eBill writes every document's
  amount that way, in its own currency.
- **Dates as eBill writes them**: short (`1 Dec 2026`), long (`1 December 2026`) or as numbers (`01/12/2026`).
  `ebill app samples` lists every way for each fact.
- **An address over lines**: a `<br>` or any white space where the value has a line break.
- **Lists**: write every row of the sample's list (the four invoice lines, every earning), each in its own element
  (a `<div>` or a `<tr>`), drawn alike. The kit finds each row by its description, then the row's other values inside
  it, so a line's amount is never taken for the total. **eBill draws a list's columns and names them** from the
  document itself (a Discount column only when a line has a discount; a tax column only when a line is taxed): your rows
  give their look. The description's style is the rows' words, the other figures' style their figures, a line's amount
  may have its own; the row before the first (or a `<thead>`) is the header, its fill the header's; a second row with
  another fill gives the stripes; a row's bottom border the rules between rows; a cell's padding every cell's. Words of
  your own inside a row are refused: eBill writes each row from the document's own columns.
- **The totals**: the subtotal, tax and total, one to a row in that order, are eBill's totals list: eBill adds a
  whole-invoice discount's row when an invoice has one, and names each row. The total's style is the last row's.
- **The logo and a drawn signature** are `<img src="sample-logo.png">` and `<img src="sample-signature.svg">`, at the
  size you give them.
- **A letter's body and an invoice's notes** are markdown: put the sample's (`ebill app samples letter` prints it) in
  one element, and style its `p`, `h2`, `ul`, `li` and `strong`. eBill writes each document's own body in those styles.
- **Optional facts**: a part of the design that shows only one fact, such as a due date and its label in one element,
  is shown only when the document has it. Put a label and its value in one element so they come and go together.
- **Everything else is your own words**, in the template's words table, and is checked (see below).

**The same JSON on every computer.** The compiler takes sizes, tracks, gaps and positions from your CSS as you wrote
it, never from what the browser measured (text widths and heights differ with each system's fonts rendering), so
`ebill app compile` writes the same `template.json` on macOS, Windows and Linux, in Chrome, Edge or Chromium. The
space between blocks comes from their margins, collapsed as CSS collapses them.

A fact written across two elements (`<span>INV-</span><b>0042</b>`) is not joined: write each fact in one element.

## The CSS the template format carries

| You write                                                                                                                                                                                                                                                          | It becomes                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `display: flex` (row or column, `gap`, `align-items`, `justify-content`, `flex-wrap`, `flex-grow`)                                                                                                                                                                 | a stack                                                                                                                                                           |
| `display: grid` with `grid-template-columns`/`-rows` in px, %, `fr`, `auto`, `minmax()`, `repeat(n, …)`; `grid-column`/`grid-row` by line numbers and spans                                                                                                        | a grid, its tracks as written                                                                                                                                     |
| blocks one under another, with margins                                                                                                                                                                                                                             | a stack, the space between them as the browser laid it out                                                                                                        |
| a `<table>` that is not a list                                                                                                                                                                                                                                     | grid rows; each column as its first row's cell declares its `width` (px or %), any other column a share of what is left                                           |
| `position: absolute` with `top`, `right`, `bottom`, `left`                                                                                                                                                                                                         | a placed node, pinned to its positioned ancestor. Pinned to the page (the body), decoration is page art, drawn on every page (a rail down its edge). Never a fact |
| `position: fixed` with `bottom: 0` / `top: 0`                                                                                                                                                                                                                      | the page's footer / header region, on every page, inside the page's margins (the body's padding). It may hold facts (a remittance line, the payee)                |
| any other `position: fixed`                                                                                                                                                                                                                                        | page art, repeated on every page                                                                                                                                  |
| `padding`, `background-color`, `linear-gradient()`, `radial-gradient(circle, …)` (up to 8 stops)                                                                                                                                                                   | a frame's padding and fill                                                                                                                                        |
| borders, each side, `solid`, `dashed`, `dotted` or `double`; `border-radius`                                                                                                                                                                                       | a frame's border and corners                                                                                                                                      |
| `opacity`                                                                                                                                                                                                                                                          | opacity                                                                                                                                                           |
| `transform` (rotate, scale, skew, flip, about its centre) on an element with nothing in it                                                                                                                                                                         | a shape, with eBill's rotate, skew, scale and flip                                                                                                                |
| inline `<svg>` with `path`, `rect`, `circle`, `ellipse`, `line`, `polygon`, `polyline`                                                                                                                                                                             | shapes                                                                                                                                                            |
| `font-family` (a face of your `@font-face` files), `font-weight`, `font-style`, `font-variant-numeric: tabular-nums`, `font-size`, `line-height`, `letter-spacing`, `text-align` (not `justify`), `text-transform` (upper or lower), `color`, `-webkit-line-clamp` | a type style, and a font the template carries                                                                                                                     |
| `break-inside: avoid`                                                                                                                                                                                                                                              | keep together across a page break                                                                                                                                 |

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

A template **carries its own fonts**: the compiler makes each face your design uses into the glyph data a BoundView
carries (`template.fonts`), with eBill's own font tool, from the font files your `@font-face` rules name in `design/`.
eBillAddress never receives a font file. Any font BoundView can carry may be used (`.ttf`, `.otf` or `.woff`; not
`.woff2`), within its limits: at most **8 faces**, a face being one family at one weight and style (Geist 400 and
Geist 700 are two), and 256 characters each. A face your files do not draw is refused: the browser would make text
bolder or slant it, eBill cannot. `font-variant-numeric: tabular-nums` bakes tabular figures into that face's font.

eBill's catalogue is a ready-made set of faces, from google/fonts at the commit eBill pins:

```bash
ebill app fonts                                   # the catalogue's faces
ebill app fonts lora/700 eb-garamond/400/italic   # adds their files, licences and @font-face rules to design/fonts/
```

Each file is checked against the SHA-256 eBill recorded for it before it is written. The starter comes with Geist and
Geist Mono. Whatever the font, **every font a fact is drawn in must draw its digits legibly** (money, dates and numbers);
eBill checks each against reference drawings, so a font that draws a 1 like a 7 is refused. And the stress checks
compile every sample with your fonts: a character a sample needs that a font lacks (an accented letter, a currency
code) is a failure, named where it is drawn.

## What a business can change

A business that installs your template can change two things, in its template settings, and nothing else: **the colours
you make editable**, and **which of your font sets** it is drawn in. Its words, layout, facts and fonts' shapes stay
yours. A business's choices are kept by the colour's role and the set's name, so a new version of your template keeps
them; a choice your new version no longer offers is left out until a version offers it again.

### Colours

Each colour on `:root` is a theme colour. The ones listed in `design/template.toml` get their own full colour picker in
the business's template settings, with your label:

```toml
[colours.primary]
label = "Main brand colour"

[colours.secondary]
label = "Accent"
```

Expose at least `primary` and `secondary`. Everywhere your CSS uses that colour (`var(--primary)`), the business's
choice is used **exactly as picked**: eBill never deepens, lightens or swaps it. Where a picked colour would make text
hard to read, the settings page says so, and still uses it; at Send, eBill's engine checks the real document as it
does every document.

### Font sets

A font set is another set of fonts the business may choose for your template: at most **4**, each with a label it
chooses it by and, optionally, a line saying what it is. In `design/template.toml`, a set swaps a family your design
draws in for another, at the same weights, styles and figures:

```toml
[fontSets.figures]
label = "Plain figures"
about = "Amounts in Geist"
families = { "Geist Mono" = "Geist" }
```

Each family a set swaps in must be named by an `@font-face` rule of your design (`ebill app fonts` adds the
catalogue's), and a family it swaps out must be one your design draws in. The compiler writes each set into
`template.json` (`theme.fontSets`), its fonts carried beside your own: **every set's fonts count toward the template's
8 fonts and its 2 MB**. A set name is letters and digits, starting lowercase; its label and line are words a business
reads, checked like the template's own words.

Each set is checked as your own faces are: a face it names must be one of `theme.faces`, every font it draws a fact in
must draw its digits legibly, and the stress checks **compile each kind's full sample in every set**. A font that cannot draw a
character a sample needs fails, with the set named:

```text
template.json:layouts.invoice.children[2]  (template-stress)
    a character has no glyph in its font (with the sample "Every field, four lines", invoice/full), with the font set "mono"
```

## Previewing

`ebill app preview` writes `.ebill-preview/index.html`: your HTML beside the compiled template, for the full sample,
each "missing optional" variant and each stress document, with what could not be carried and what eBill's checks found
under each. The compiled side is **eBill's engine, drawn by BTPS's own viewer** (`renderBoundView`, the one eBill's web
app uses): exactly what a receiver sees, page by page. A sample the receiver would not show is drawn as compiled, with
the reasons beside it. A template with font sets has each kind's full sample drawn in each set too, with a switch
between them, as a business choosing one sees it.

`compile`, `preview` and `validate` read your design in a real browser on your computer, through Playwright
(`playwright-core`, a dependency of the CLI with no browser of its own, about 8 MB): Google Chrome or Microsoft Edge if
installed, or the Chromium that `npx playwright-core install chromium` fetches once (about 170 MB). `EBILL_BROWSER` may
name another Chromium-based browser. eBill's engine and the checks need no browser.

## Validating

`ebill app validate` runs the checks eBill runs when you push, with eBill's own code and words. The static checks:

| Check                     | Refused when                                                                                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `template-schema`         | any unknown key or value; any wrong type; a `format` eBill does not know                                                                                                  |
| `template-json-size`      | the JSON, its fonts included, is over 2 MB                                                                                                                                |
| `template-nodes`          | over 1,500 nodes, or nested over 40 deep                                                                                                                                  |
| `template-words`          | not plain words; payment or contact details; text that looks like an amount or a date; a status or trust word (a colour's label and a font set's label and line included) |
| `template-fonts`          | a face the template does not carry; over 8 fonts; a font a fact is drawn in whose digits cannot be read; the same in a font set, or a set naming a face the theme lacks   |
| `template-facts`          | a fact, list or slot eBill does not know, or not of a kind that draws it                                                                                                  |
| `template-required-facts` | a fact a kind you design must show not bound, or bound only under a condition that could hide it                                                                          |
| `template-placed-node`    | a fact inside a placed node or page art                                                                                                                                   |
| `template-conditions`     | a condition that is not one of eBill's                                                                                                                                    |
| `template-limits`         | over 8 gradient stops, 500 shapes, 30,000 path characters or 150 pieces of words per page, 20,000 in one path, and the like                                               |

Then `template-stress`: **eBill's own push job's suite**, run here as eBill runs it at push, in its words. eBill's
engine compiles every kind you design with every sample and stress document (60 lines, discounts, the longest names
and amounts, a three-page letter, Latin Extended text), and each kind's full sample in each of your font sets, and each must pass the receiver's checks (`checkBoundView`) and
eBill's: every fact shown in full, nothing drawn over one, every fact readable against what is behind it, every
character drawn. Each failure names the node in `template.json` and the sample that showed it. With a browser,
`template-design` (something in the design cannot be carried) and `template-compiled` (`template.json` is not what your
design compiles to: run `ebill app compile`).

**Too long for a BoundView is a warning, never a refusal.** BoundView holds about 17 A4 pages and 1,000 pieces of text.
For an invoice or a receipt, eBill compiles a deliberately long one and says at about how many line items your design
stops fitting; for another kind, which sample was too long. Such a document is sent without its design, in the
receiver's own view of its details, and its sender is told why. `validate` prints these as warnings, and so do
`ebill app status`, and `ebill app deploy --wait` and `ebill app dev --wait` once eBill's checks have passed with warnings:

```text
Warning: template.json:layouts.invoice  (too-long)
    An invoice stops fitting this design at about 140 line items: a BoundView holds at most 1,000 pieces of text. A longer invoice is sent without this design, in the receiver's own view of its details, and its sender is told why.
```

**Words a template may say.** Plain words only: no `<` or `>`, no hidden or right-to-left characters, no run of 4 or
more digits, no web, email or `$` address, nothing that looks like an amount or a date, and no status or trust word
(_paid, unpaid, overdue, due now, copy, draft, void, cancelled, refunded, signed, verified, certified, authentic,
encrypted, secure, delivered, BTPS_). Whole words only, so "Signature" is fine. A label is at most 40 characters. Only
eBill writes amounts, dates and statuses. `{page}`, `{pages}` and `{n}` are filled by eBill, in a page header or footer.

## A worked example

[`examples/tide-template`](https://github.com/openbtps/ebill-dev-kit/tree/main/examples/tide-template) covers every
kind. Its invoice's head, as written:

```html
<div class="rail"></div>
<div class="head">
  <div>
    <h1>Tax invoice</h1>
    <div class="ref">No. HV-2026-0412</div>
  </div>
  <img class="logo" src="sample-logo.png" alt="" />
</div>
```

- `.rail` is `position: absolute; top: 0; bottom: 0; left: 0` with a gradient: decoration pinned to the page, so it is
  page art, drawn down every page's edge.
- "Tax invoice" is the sample's title and `HV-2026-0412` its number: two fields, `document.title` and
  `document.number`; "No." is the template's own words.
- The logo is the `logo` slot, 48 by 48.

compiles to (abridged: its styles are in the theme, its fonts in `fonts`):

```json
{
  "type": "frame",
  "layout": "stack",
  "direction": "row",
  "justify": "between",
  "children": [
    {
      "type": "frame",
      "layout": "stack",
      "direction": "column",
      "children": [
        { "type": "field", "fact": "document.title", "style": "text1" },
        {
          "type": "frame",
          "layout": "stack",
          "direction": "row",
          "children": [
            { "type": "text", "words": "no", "style": "text2" },
            { "type": "field", "fact": "document.number", "style": "text2" }
          ]
        }
      ]
    },
    { "type": "slot", "slot": "logo", "size": { "width": 48, "height": 48 } }
  ]
}
```

Its lines are four `.row`s, the sample's four lines: one `repeat` over `lines`, styled from them, with eBill's columns.
Its payslip shows every list the same way, its letter and agreement the body as markdown and the signature slot.
`ebill app compile` writes `template.json` (fonts included, about 650 KB); `ebill app validate` passes it with every
sample of every kind; `ebill app deploy` pushes only that file.

## Publishing

```bash
ebill app validate
ebill app deploy
```

`deploy` pushes `ebill.app.toml`, `listing.toml` and `template.json`, never `design/`. It answers at once, "Submitted ...:
checking": eBill checks the template again in the background (see
[Versions and review](../concepts/versions-and-review.md#a-templates-checks-run-in-the-background)); `ebill app status` shows the
result, and `ebill app deploy --wait` waits for it. Its
release review checks your shapes for lettering, figures, logos and stamps drawn as shapes (refused), and once
released, businesses install it from the Marketplace. A template is **free or a one-time price**
(`[pricing] model = "free"` or `"one_time"`); never a subscription.
