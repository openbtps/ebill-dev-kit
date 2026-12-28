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
- **The template format** (EBA-595). Design a template in plain HTML and CSS with the kit's sample documents, no eBill
  markers; the kit finds each fact by its value and compiles the design into `template.json`, the only file pushed.
  New commands: `ebill app compile`, `ebill app preview` (your HTML beside the compiled template, for every sample and
  stress document) and `ebill app samples`. `ebill app validate` runs the template format's checks (`template-schema`,
  `template-json-size`, `template-words`, `template-fonts`, `template-required-facts`, `template-placed-facts`,
  `template-limits`) and, in a browser, `template-design`, `template-compiled` and `template-stress`. `ebill app init
--template` starts a template in the template format, with eBill's fonts. The drawing and the checks are interim
  until eBill's engine and checks are published. See [Building a template](./build/template-format.md).
- Template format 2 (BTPS 1.2): `ebill app validate` checks payslip and letter templates (and an invoice's in format 2) with the same rules, paths
  and words as eBill's own checks. `ebill app init --template` takes `--format 1|2` and `--kind invoice|payslip|letter`. A new check, `item-once`,
  says a kind, a letterhead field or a signature slot is listed twice.
- `listDocuments` and `documents` take `updatedSince`, and each document has `updatedAt`.
- `sendPaymentEvent` sends a payment event (`payments:write`).
- The `payment.updated` webhook topic (`payments:read`): a payment's status changed.

## 0.1.0

The first preview of `@ebilladdress/app-sdk` and `@ebilladdress/cli`.
