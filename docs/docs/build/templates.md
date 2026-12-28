---
title: Templates
---

# Templates (early formats)

:::warning Being replaced
This page describes the early formats 1 and 2, which are removed before launch. New templates are made in
**the template format**: plain HTML and CSS, compiled by the kit. See [Building a template](./template-format.md).
`ebill app init --template` now starts one in the template format; `--format 1|2` or `--kind` still start an early one.
:::

A template app is three files: `ebill.app.toml` with `kind = "template"`, `listing.toml`, and `template.json`, the layout.

```bash
ebill app init my-template --template
ebill app validate
```

`--template` writes an invoice and receipt template in format 1. `--format 2` writes it in format 2 (BTPS 1.2), and
`--kind payslip` or `--kind letter` starts a payslip's or a letter's, which are format 2 only (see
[Format 2](#format-2-payslips-and-letters)).

The finished examples are [`examples/harbour-template`](https://github.com/openbtps/ebill-dev-kit/tree/main/examples/harbour-template)
(an invoice, format 1) and [`examples/format-2-templates`](https://github.com/openbtps/ebill-dev-kit/tree/main/examples/format-2-templates)
(a payslip and a letter).

A template is never installed and asks for nothing, but its `ebill.app.toml` still has the sections every app has: `[auth]` with a
redirect URL nothing is sent to, and `[access]` with `scopes = []`.

## `template.json`

```json
{
  "format": 1,
  "kinds": ["invoice", "receipt"],
  "page": { "font": "geist", "size": "normal", "density": "comfortable", "background": "#ffffff", "text": "#102a43", "muted": "#486581", "accent": "#1f5f8b" },
  "logo": { "position": "top-right", "size": "medium" },
  "sections": ["header", "parties", "details", "lines", "totals", "payment", "notes", "terms", "footer"],
  "labels": { "title": "Tax invoice", "to": "Billed to", "amountDue": "Total due" },
  "lines": { "style": "plain", "header": "plain" },
  "totals": { "style": "boxed" },
  "text": { "terms": "Payment within fourteen days of the invoice date.", "footer": "Thank you." }
}
```

| Key                                          | Rule                                                                         |
| -------------------------------------------- | ---------------------------------------------------------------------------- |
| `kinds`                                      | `invoice` and or `receipt`                                                   |
| `page.font`                                  | `geist`, `source-serif-4`, `atkinson-hyperlegible-next` or `geist-mono`      |
| `page.size`, `page.density`                  | `small`, `normal` or `large`; `compact` or `comfortable`                     |
| `page.background`, `text`, `muted`, `accent` | `#rrggbb`; text and muted contrast at least 4.5:1, the accent at least 3:1   |
| `logo.position`, `logo.size`                 | `top-left`, `top-center`, `top-right` or `none`; `small`, `medium`, `large`  |
| `sections`                                   | their order, each once; all but `terms` and `footer` required                |
| `labels`                                     | your words for eBillAddress's labels, 1 to 40 characters of plain text       |
| `lines.style`, `lines.header`                | `plain`, `striped` or `boxed`; `plain` or `accent`                           |
| `totals.style`                               | `plain`, `boxed` or `accent`                                                 |
| `text.terms`, `text.footer`                  | plain text, up to 2000 and 300 characters; required when `sections` has them |

The logo is always the sender's own. A template is at most 16 KB, and unknown keys are refused.

## Format 2: payslips and letters

Format 2 is format 1 for invoices and receipts, word for word but for `"format": 2`, and adds two more kinds of template. A template is
for one of the three, by its `kinds`, and never mixes them. Every rule above still holds.

A **payslip's template** has the keys above with the payslip's own sections and labels:

```json
{
  "format": 2,
  "kinds": ["payslip"],
  "page": { "font": "geist", "size": "normal", "density": "comfortable", "background": "#ffffff", "text": "#1f2933", "muted": "#52606d", "accent": "#0b6e4f" },
  "logo": { "position": "top-left", "size": "small" },
  "sections": ["header", "parties", "period", "earnings", "deductions", "contributions", "leave", "totals", "footer"],
  "labels": { "title": "Pay advice", "net": "Take-home pay" },
  "lines": { "style": "plain", "header": "accent" },
  "totals": { "style": "boxed" },
  "text": { "footer": "Example Pty Ltd" }
}
```

Its sections are `header`, `parties`, `period`, `earnings`, `deductions`, `contributions`, `leave`, `totals`, `terms` and `footer`; all
but `terms` and `footer` carry signed fields, so each must be shown, once. Its labels are `title`, `employer`, `employee`,
`employeeId`, `payPeriod`, `payDate`, `payRate`, `earnings`, `deductions`, `contributions`, `leave`, `description`, `rate`, `quantity`,
`amount`, `balance`, `gross`, `taxWithheld`, `net` and `yearToDate`. An invoice's labels are not a payslip's.

A **letter's template** (kinds `letter`, `agreement`, or both) sets the page, a letterhead that places the sender's own fields, and a
footer with a sign-off and signature slots. It never styles the body, which is the sender's own text: there are no `sections` and no
`labels`.

```json
{
  "format": 2,
  "kinds": ["letter", "agreement"],
  "page": {
    "font": "source-serif-4",
    "size": "normal",
    "density": "comfortable",
    "background": "#ffffff",
    "text": "#1f2933",
    "muted": "#52606d",
    "accent": "#0b6e4f"
  },
  "logo": { "position": "top-right", "size": "medium" },
  "letterhead": { "fields": ["name", "address", "email", "phone", "identifiers"], "align": "start" },
  "footer": { "signOff": "Yours sincerely,", "signature": { "slots": ["signature.drawn", "signature.name", "signature.title"], "align": "start" } }
}
```

| Key                           | Rule                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `letterhead.fields`           | all five of `name`, `address`, `email`, `phone`, `identifiers`, each once, in your order                                                          |
| `letterhead.align`            | `start`, `center` or `end`                                                                                                                        |
| `footer.signOff` (optional)   | plain text, up to 300 characters                                                                                                                  |
| `footer.signature` (optional) | `slots`: one or more of `signature.drawn`, `signature.typed`, `signature.name`, `signature.title`, each once; `align`: `start`, `center` or `end` |

The same words rule applies to a sign-off: no number of four or more digits, and no address. A payslip's or a letter's template in
format 1 is refused (`format` must be 2), and `ebill app validate` says each problem with the same check, path and reason as eBill's
own checks at deploy.

## What a template's words may not say

Your labels and text are printed on every document drawn with your template, so they may never say where to pay or whom to contact:
no number of four or more digits, no web, email or BTPS address, and no hidden or direction-changing characters. Payment details are
always the sender's own.

## How it travels

A document drawn with your template carries a reference to it, by name, version and fingerprint, from eBillAddress's registry.
A receiving provider fetches it once, when the document arrives, checks the fingerprint, and draws with it. If anything fails, the
document is shown in the standard view: what was signed is never in doubt.
