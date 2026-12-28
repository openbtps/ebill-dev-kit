# {{name}}

A template for the eBillAddress Marketplace, in the template format, created with `ebill app init --template`.

You design it in plain HTML and CSS. The kit compiles the design into `template.json`, and **only `template.json` is
pushed**: your HTML and CSS never leave this computer.

## Files

- `design/invoice.html`: the invoice, written with the sample invoice's values. Add `receipt.html`, `payslip.html`,
  `letter.html` or `agreement.html` beside it for those kinds; a kind without a design is drawn with eBill's default
  layout in your theme.
- `design/template.css`: the look. The colours on `:root` are the theme's.
- `design/template.toml`: the page size, and which colours a business may change.
- `design/fonts/`: eBill's fonts, to design with exactly the faces eBill draws.
- `template.json`: the compiled template, written by `ebill app compile`. Do not edit it by hand.
- `ebill.app.toml`, `listing.toml`: the app and its Marketplace page.

## Work on it

```sh
ebill app samples invoice   # the sample's values: type them where each fact goes
ebill app preview           # your HTML beside the compiled template, with every sample and stress document
ebill app compile           # writes template.json from design/
ebill app validate          # the checks eBill runs when you push
ebill app deploy            # pushes template.json
```

`compile`, `preview` and `validate` read your design in a real browser on this computer: Google Chrome, or the Chromium
that `npx playwright-core install chromium` fetches once.
