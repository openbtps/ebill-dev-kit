---
title: Changelog and versioning
---

# Changelog and versioning

The SDK and the CLI follow [semantic versioning](https://semver.org). Webhook payloads are versioned apart from them, by
`[webhooks] api_version` in your `ebill.app.toml`: a change that could break your code comes as a new API version, and yours keeps
the payloads it was written for.

| Webhook API version | Notes          |
| ------------------- | -------------- |
| `2026-12`           | The first one. |

## Unreleased

- **BTPS SDK 1.2.0-rc.3.8**: the CLI and `@ebilladdress/templates` use `@btps/sdk` and `@btps/boundview` 1.2.0-rc.3.8,
  whose BoundView holds more: 5,000 pieces of text (was 1,000), 10,000 elements (was 2,000), 1.5 MiB of JSON (was
  384 KiB) and 40,000 px of height and position (was 20,000, about 35 A4 pages). Paths, images and fonts are unchanged.
  A design now stops fitting much later: the starter holds about 780 line items, where it held about 150. A template is
  said to be sent without its design only when the long stress document passes one of these limits.
- `@ebilladdress/templates` follows eBill's template engine, which reads every one of BoundView's limits from the SDK's
  `BTPS_FIELD_LIMITS.boundView` instead of copying them: `LIMITS` gains `imageSide`, `imageData` and `pageWidth`, and
  `COMPILED` gains `bytes`; a compile too big as JSON says so; the long bill is as many lines as BoundView's pieces of
  text (`LONG_LINES`), and the "about N A4 pages" is worked out from the height. A test fails if one of those numbers is
  written out in the package. `ebill app validate`'s check descriptions take theirs from the same place.
- **Font sets**: a template may offer a business up to 4 font sets to choose between (`theme.fontSets`, each a label, an
  optional line and the faces it changes). In `design/template.toml`, `[fontSets.<name>]` with `label`, `about` and
  `families = { "Design family" = "Set's family" }`; `ebill app compile` writes each set and carries its fonts.
  `ebill app validate` checks each set as eBill does at push (its faces, its fonts' digits, its words) and compiles every
  kind's full sample in each. `ebill app preview` draws the full sample in each set, with a switch between them. The
  starter's `template.toml` shows one, commented out. See [What a business can change](build/template-format.md#what-a-business-can-change).
- `@ebilladdress/templates` follows eBill's template engine: the schema takes `theme.fontSets`, and the package exports
  what a business's choices are and how they apply (`customised`, `choiceFor`, `editableColours`, `fontSetsOf`,
  `colourNotes`), also alone as `@ebilladdress/templates/customise`. `isTemplateFormat` is removed, with the early formats.
- **The early template formats 1 and 2 are removed**: the template format is the only way to make a template.
  `ebill app init --template` no longer takes `--format` or `--kind`, and starts a design in the template format.
  `ebill app validate` refuses a `template.json` in an early format with one failure, `template-early-format`, saying how to
  make it again. Their checks are gone: `template-size`, `template-value`, `contrast`, `section-once`, `section-required` and
  `section-text`. `InitOptions` loses `format` and `kind`. The examples `harbour-template` and `format-2-templates` are
  removed; `tide-template` is the worked example.
- Settings are blocks: each `[[settings.sections]]` has a `key`, a `title`, an optional `description` and `components`. New
  component types `textarea`, `checkbox` and `button` (a link to a page on your own domain, shown after a "You're leaving eBill"
  step); `text` takes `max_length` and `placeholder`, `number` takes `step`, `date` takes `min` and `max`. A section's `fields` is
  now `components`, and the type `boolean` is now `switch`: both are refused with what to write instead. New checks:
  `settings-component-type`, `settings-renamed`, `settings-button-host`. The CLI exports `COMPONENT_TYPES` in place of `SETTING_TYPES`.
- App subscriptions: `[pricing] model = "subscription"`, for an integration, sold by the month (A$5 to A$10,000) and optionally by
  the year (at most 12 months' price), with a 14-day free trial. `ebill app validate` refuses it on a template (`template-pricing`).
  See [Subscriptions](build/subscriptions.md).
- Unlist and retire an app from the developer portal ([Unlist and retire](publish/unlist-and-retire.md)). From a retired app's date its tokens,
  client id, secrets and webhooks stop, and its installations end; there is no delete, and its handle stays reserved.
- **The template format**. Design a template in plain HTML and CSS with eBill's sample documents, no eBill
  markers; the kit finds each fact by its value and compiles the design into `template.json`, the only file pushed.
  The kit checks, compiles and draws it with **eBill's own code**, the new package `@ebilladdress/templates` (generated
  from eBill's template engine: its code unchanged): the schema and static checks, the fact catalogue, the samples and stress documents for every
  kind, the engine and the font tool. New commands: `ebill app compile`, `ebill app preview` (your HTML beside the
  compiled template as receivers see it, drawn by BTPS's viewer, for every sample and stress document), `ebill app
samples` and `ebill app fonts` (eBill's font catalogue, added to a design at the commit eBill pins). A template carries
  its own fonts, made from the design's font files. `ebill app validate` runs eBill's static checks (`template-schema`,
  `template-json-size`, `template-nodes`, `template-words`, `template-fonts`, `template-facts`,
  `template-required-facts`, `template-placed-node`, `template-conditions`, `template-limits`) and its stress checks
  (`template-stress`, eBill's push job's own suite), warns when a long document passes BoundView's limits and at about
  how many line items, and, in a browser, `template-design` and `template-compiled`. `ebill app init --template` starts
  one, with Geist and Geist Mono. See [Building a template](./build/template-format.md).
- `ebill app deploy` and `ebill app dev` print the warnings eBill's checks give on a push they keep (the answer's
  `warnings`, `{ check, path, reason }` as its `failures`); only failures make them fail.
- `listDocuments` and `documents` take `updatedSince`, and each document has `updatedAt`.
- `sendPaymentEvent` sends a payment event (`payments:write`).
- The `payment.updated` webhook topic (`payments:read`): a payment's status changed.

## 0.1.0

The first preview of `@ebilladdress/app-sdk` and `@ebilladdress/cli`.
