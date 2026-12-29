---
title: Apps and templates
---

# Apps and templates

Every listing in the Marketplace is an **app**, of one of two kinds. Its `[app] kind` in `ebill.app.toml` says which.

## Integrations

An integration connects eBillAddress to something else, and runs on your own server. It:

- is installed by an organisation's owner or admin, who approves exactly the [scopes](./scopes.md) it asks for;
- calls eBillAddress's API with the tokens the install gives it;
- hears what happens through signed [webhooks](../build/webhooks.md);
- may ask the organisation for [settings](../build/settings.md), which eBillAddress draws and keeps.

Accounting products sending their invoices through eBillAddress instead of email, subscriptions that issue an invoice every month,
and receipts sent once a payment arrives are all integrations.

## Templates

A template changes how documents look, and nothing else: the whole look of the kinds of document it covers (any of invoice,
receipt, payslip, letter and agreement). You design it in plain HTML and CSS with the kit's sample documents, and the kit compiles
it into `template.json`, the only file pushed.

- It has no server and asks for no access.
- An organisation chooses it in Compose. eBillAddress draws each document from it with its own engine, and the picture travels
  with the document, so whoever receives it sees it as it was drawn.
- It can never change what a document says: eBillAddress writes every amount, date, sender, receiver and payment detail, and a
  fact can never be hidden, covered or changed.

See [Building a template](../build/template-format.md).

## What no app can do

Nothing you build runs inside eBillAddress. An app never reaches anyone's keys, never signs for anyone, never sees another
organisation's data, and can do only what its scopes allow while it is installed.
