---
title: Your developer account
---

# Your developer account

Your developer account is where you try your apps before anyone reviews them. It replaced the sandbox. Each organisation has one,
made in the developer portal (**Developer**, then **Developer account**). Its people are your organisation's owners and admins;
anyone who stops being one stops being in it.

It has a real eBillAddress address of its own, `developer.<name>$<domain>`, with its own key. You choose the name when you make it:
3 to 30 letters, digits, dots, hyphens and underscores. No app can be registered until it exists.

## What it can do

- `ebill app dev` installs your app's **dev version** there: checked, never reviewed, replaced each time you run it, and never
  installed anywhere else.
- It sends and receives real documents, over BTPS, with its **test partners** (below). Your app hears them as it would anywhere,
  `document.received` included, and reads them through the API.
- Its tokens act in the developer account alone.

## Test partners

A developer account reaches only the addresses on its own list of test partners: **at most 10**. Add one in the portal's **Test
partners**, with the kinds of document you mean to send it. Each is an ordinary address, `name$domain`; it can't be another
developer account, or the account's own address.

Each partner is there by **consent**. Adding an address asks it, as the developer account, for permission to send. The partner
accepts by allowing that request, as it would any request, and can leave at any time by blocking or deleting it. The portal shows
where each one stands: not asked yet, waiting for them, allowed, or ended.

A partner who wants to send to the developer account asks it for permission in the same way, and you allow it from inside the
developer account.

Removing a partner ends what was allowed both ways, then takes the address off the list. Documents already held stay.

Anything sent to or asked of an address that is not on the list is refused, and so is anything from one.

## How what it sends looks

Everything that comes from a developer account is marked **From a developer account (testing)** for the people who get it: under
the sender in their lists, on the document's page, and in their notifications. Its address begins `developer.`, and nobody else's
may.

## What it cannot do

A developer account sends nothing by email. It can't have a custom domain, pay or be paid, have a team of its own, or register
apps: you register and manage apps from your organisation.

A dev version's failing webhooks never suspend your released app's.
