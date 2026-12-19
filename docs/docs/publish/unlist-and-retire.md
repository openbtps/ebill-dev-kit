---
title: Unlist and retire
---

# Unlist and retire

An app is never deleted. When you no longer want new organisations to find it, **unlist** it. When you want it to end, **retire** it.
Both are on the app's **Overview** in the developer portal, under **Listing and retirement**. Only your organisation's owners and admins
can use them, and neither needs eBillAddress's review.

## Unlist

Unlisting takes a published app out of the Marketplace's browse and search. Nothing else stops:

- Its page still opens from a direct link. It says the app is no longer available for new installs, and shows no Install or Buy.
  An organisation that bought the app before can still install it.
- Every organisation that has it installed keeps it. Its tokens, webhooks and `/v1` calls work as before.
- You can still push and release new versions, for example fixes for the organisations already using it.

**Relist** puts it back in browse and search at any time, as long as a version is released.

Unlisting is yours. It is not the same as eBillAddress taking an app down, which only eBillAddress can do or undo.

## Retire

Retiring ends the app. You choose the day it retires. For an app any organisation uses, the day must be **at least 30 days** after you
press Retire. The app retires at 00:00 UTC on that day, and the portal shows that moment in your own time zone. The question you confirm
states the date and what stops.

From the moment you press Retire:

- the app takes no new installs or purchases, and its page says when it retires;
- every organisation using it is told, in the app and by email, with the date;
- nothing else stops yet: installations, tokens and webhooks work as before.

Until the day, you can **cancel the retirement**. Every organisation that was told is told again that the app is no longer retiring.

On the day:

- its webhooks end;
- its access tokens and refresh tokens are refused, and its client id stops working at the token endpoint;
- its client secrets and webhook signing secrets are revoked, and no new one can be made;
- every installation ends;
- its Marketplace page goes.

An app that was never published, or that no organisation has installed, retires at once.

What is kept: the app's sales and payout records, for tax and accounting, and its **handle**, which stays reserved for your app for
ever. Another app can never take it.

## One-time purchases

A one-time purchase is **not refunded** when an app retires. Organisations are given at least 30 days' notice, and no new purchases are
taken once a retirement is scheduled. The usual refund window (14 days after paying) is unchanged:
[Pricing and payouts](pricing-and-payouts.md#refunds).
