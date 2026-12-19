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

- Unlist and retire an app from the developer portal ([Unlist and retire](publish/unlist-and-retire.md)). From a retired app's date its tokens,
  client id, secrets and webhooks stop, and its installations end; there is no delete, and its handle stays reserved.
- Template format 2 (BTPS 1.2): `ebill app validate` checks payslip and letter templates (and an invoice's in format 2) with the same rules, paths
  and words as eBill's own checks. `ebill app init --template` takes `--format 1|2` and `--kind invoice|payslip|letter`. A new check, `item-once`,
  says a kind, a letterhead field or a signature slot is listed twice.
- `listDocuments` and `documents` take `updatedSince`, and each document has `updatedAt`.
- `sendPaymentEvent` sends a payment event (`payments:write`).
- The `payment.updated` webhook topic (`payments:read`): a payment's status changed.

## 0.1.0

The first preview of `@ebilladdress/app-sdk` and `@ebilladdress/cli`.
