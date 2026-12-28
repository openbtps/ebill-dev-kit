---
title: Settings
---

# Settings

Your app can ask each organisation for settings: payment terms, an account to post bills to, whether to send receipts. You
declare them in `ebill.app.toml` as **blocks**: sections, each a list of components. eBillAddress draws every one in its own
design, checks what is typed, and keeps the values per installation. You never build a settings screen, never send HTML, and
never ask anyone for a password to another service.

Everything you write here is plain text. There is no HTML, markdown, colour or layout to set: a section is a card with its
title and description, and its components are drawn in order, as eBillAddress draws its own settings.

## Sections

```toml
[[settings.sections]]
key = "invoicing"
title = "Invoicing"
description = "Where your bills are posted."
```

| Key           | Rule                                                                  |
| ------------- | --------------------------------------------------------------------- |
| `key`         | required, `^[a-z][a-z0-9_]{0,39}$`, unique among your sections        |
| `title`       | required, 1 to 60 characters                                          |
| `description` | optional, up to 200 characters                                        |
| `components`  | required, 1 to 25 components, in the order they are drawn (see below) |

Values are kept by each input's own `key`, never by its section, so a later version may move an input to another section
without losing what organisations saved.

## Components

Every component names a `type`. A type eBillAddress doesn't draw is refused, with the types it does, so new types can be
added later without changing the ones you use.

```toml
[[settings.sections.components]]
type = "select"
key = "bill_account"
label = "Bills go to"
help = "The account new bills are posted to."
required = true
default = "ap"
options = [
  { value = "ap", label = "Accounts payable" },
  { value = "expenses", label = "Expenses" },
]
```

### Inputs

An input holds a value. Every input has:

| Key        | Rule                                                                            |
| ---------- | ------------------------------------------------------------------------------- |
| `type`     | one of the types below                                                          |
| `key`      | required, `^[a-z][a-z0-9_]{0,39}$`, unique across all your sections             |
| `label`    | required, 1 to 60 characters                                                    |
| `help`     | optional, up to 200 characters, shown under the input                           |
| `required` | optional, `true` or `false` (not for a `switch`)                                |
| `default`  | optional; must be a value the input itself accepts. Shown when nothing is saved |

And its own options:

| Type       | What it is                    | Its options                                                                                        | Its value                   |
| ---------- | ----------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------- |
| `text`     | one line of text              | `max_length` 1 to 200 (default 200), `placeholder` up to 60 characters                             | a string, trimmed, one line |
| `textarea` | several lines of text         | `max_length` 1 to 2000 (default 2000), `rows` 3 to 8 (default 4)                                   | a string, as typed          |
| `number`   | a number                      | `min`, `max`, `step` (above 0). Whole numbers unless `step` has decimals: `step = 0.01` allows two | a number                    |
| `switch`   | on or off                     | none (it is always on or off, so it is never `required`)                                           | `true` or `false`           |
| `checkbox` | a single tick, e.g. "I agree" | none. With `required = true` it must be ticked to save                                             | `true` or `false`           |
| `select`   | one choice from a list        | `options`: 2 to 50 `{ value, label }`, each value once; label 1 to 60 characters                   | one of the option values    |
| `date`     | a day                         | `min`, `max`, each written `"YYYY-MM-DD"`                                                          | a string, `"YYYY-MM-DD"`    |
| `email`    | an email address              | none                                                                                               | a string                    |
| `url`      | a web address                 | none                                                                                               | a string, https only        |

An input left empty is left out of the values, so your app uses its own default for it.

### The button

A `button` stores nothing and has no `key`. It opens a page of your own app, for a step eBillAddress doesn't draw: connecting
another service, choosing from a long list, a set-up wizard.

```toml
[[settings.sections.components]]
type = "button"
label = "Open Xero setup"
url = "https://apps.example.com/xero/setup"
style = "primary"
```

| Key     | Rule                                                                                      |
| ------- | ----------------------------------------------------------------------------------------- |
| `label` | required, 1 to 40 characters                                                              |
| `url`   | required, https, on your app's own domain: the host of one of your `[auth] redirect_urls` |
| `style` | optional, `"primary"` or `"secondary"` (the default)                                      |

eBillAddress never adds anything to the address: not who the person is, nor their organisation. Your page signs them in as any
of your pages does. To change the address, release a new version; it is reviewed like any other change.

#### What people see when they click your button

- Under the button, the domain it opens, as the browser reads it: "Opens apps.example.com". An internationalised domain is
  shown in its ASCII form (`xn--…`), so a look-alike can't hide.
- Pressing the button never leaves eBillAddress by itself. A step asks first, every time: **You're leaving eBill**, "_Your app_
  will open apps.example.com in a new tab. eBill doesn't control that page.", with **Open apps.example.com** and **Cancel**.
- **Open** opens your page in a new tab, with no opener and no referrer. **Cancel** opens nothing.

## Limits

| What                       | Limit |
| -------------------------- | ----- |
| Sections                   | 10    |
| Components in one section  | 25    |
| Components in all sections | 80    |

## Renamed

`ebill app validate` and eBillAddress refuse the earlier shape with what to write instead:

- a section's `fields` is now `components`: rename it;
- the type `boolean` is now `switch`.

## A full example

```toml
[[settings.sections]]
key = "invoicing"
title = "Invoicing"
description = "How your invoices are sent."

[[settings.sections.components]]
type = "number"
key = "terms_days"
label = "Payment terms (days)"
default = 14
min = 0
max = 120

[[settings.sections.components]]
type = "switch"
key = "send_receipts"
label = "Send a receipt when an invoice is paid"
default = true

[[settings.sections.components]]
type = "textarea"
key = "footer"
label = "Invoice footer"
help = "Printed at the foot of every invoice."
max_length = 500
rows = 3

[[settings.sections]]
key = "accounting"
title = "Accounting"

[[settings.sections.components]]
type = "select"
key = "bill_account"
label = "Bills go to"
required = true
default = "ap"
options = [
  { value = "ap", label = "Accounts payable" },
  { value = "expenses", label = "Expenses" },
]

[[settings.sections.components]]
type = "date"
key = "sync_from"
label = "Copy bills from"
min = "2026-01-01"

[[settings.sections.components]]
type = "checkbox"
key = "agree"
label = "I agree to the Acme terms"
required = true

[[settings.sections.components]]
type = "button"
label = "Open Xero setup"
url = "https://apps.example.com/xero/setup"
style = "primary"
```

## Reading them

```ts
const { values, updatedAt } = await ebill.getSettings();
```

`values` is keyed by your inputs' keys: `{ terms_days: 14, send_receipts: true, bill_account: "ap", ... }`. When an owner or
admin changes them, you hear `app.settings.updated`, with the new `values`.
