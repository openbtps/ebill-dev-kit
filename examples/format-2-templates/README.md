# format-2-templates

Two example eBillAddress Marketplace templates in format 2 (BTPS 1.2), the format that adds payslips and letters to
invoices and receipts. Each folder is a template app of its own; `harbour-template` beside this one is the format 1
invoice.

| Folder     | Draws                    | What it is                                                                                      |
| ---------- | ------------------------ | ----------------------------------------------------------------------------------------------- |
| `payslip/` | a payslip                | Every section with signed fields is shown (the period, earnings, deductions, leave and totals). |
| `letter/`  | a letter, and agreements | A letterhead that places the sender's own fields, a sign-off and signature slots. Never a body. |

Each has an `ebill.app.toml`, a `listing.toml` and a `template.json`. Start your own with:

```sh
ebill app init my-payslip --template --kind payslip
ebill app init my-letter --template --kind letter
```

then check it, register it in the developer portal, and push it as `harbour-template`'s README says. `template.test.ts`
checks both folders as `ebill app validate` does. The same rules and words as for format 1 hold: nothing but words, no
amount, bank or card number, no link or address, nothing hidden or fetched, text that can be read, and at most 16 KB.
