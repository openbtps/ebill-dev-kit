---
title: Subscriptions
---

# Subscriptions

An integration can be sold by subscription: by the month, and optionally by the year, with a 14-day free trial. eBillAddress is
the merchant of record: businesses pay eBillAddress, which issues their tax invoices and charges GST, and pays you through Stripe.
A template is free or bought once, never a subscription.

```toml
[pricing]
model = "subscription"
```

## Prices and the trial

You set them in the developer portal, on the app's **Overview**, never in the manifest, so a change needs no review:

- **Monthly price**: A$5 to A$10,000 a month, before GST.
- **Annual price** (optional): at most 12 times the monthly price. Any discount is yours to give; the Marketplace shows what paying
  by the year saves.
- **Free trial**: 14 days, on unless you switch it off. A business gives a card up front and nothing is charged until day 14. Each
  organisation gets one trial of your app, ever. The Marketplace page says whether your app has one.

As for a one-time price, a subscription version can't be released until your payouts are set up and the app has a price.

## What a business sees

An owner or admin presses **Start free trial** (or **Subscribe**, when there's no trial for them) on your app's page and chooses
monthly or annual. Stripe takes a card, and the app can be installed at once. With the trial, the first payment is taken on day 14,
and the business is reminded 3 days before. Without one, the first payment is taken within the hour. Then it is paid on the same
day each month or year.

The business's **Settings › Billing** shows each subscription, its next payment, its tax invoices, and **Cancel**.

## When a payment fails

Stripe tries the card again over 7 days, and the business is told. The app keeps working meanwhile. After 7 days unpaid, your app is
**paused for that organisation**: every `/v1` request with its token is answered `402` with the error `subscription_paused`, and
eBillAddress sends it no webhooks. It is not uninstalled, and it resumes the moment a payment goes through. Treat
`subscription_paused` as "don't do anything for this organisation for now", not as an uninstall.

```json
{ "error": "subscription_paused", "message": "This organisation's subscription to your app is unpaid past its 7 days' grace, ...", "reference": "…" }
```

## Cancelling and uninstalling

A business that cancels keeps your app until the end of the period it has paid for, with no part refund; then it is uninstalled
(you get `app.uninstalled`, as ever). Uninstalling a subscribed app cancels it the same way. A business that cancels during its
trial pays nothing, and the app stops at the trial's end.

## Changing your price

- **New subscribers** pay the new price at once.
- **A cut** reaches existing subscribers at their next renewal.
- **A rise** reaches existing subscribers only after **30 days' notice** (eBillAddress tells them), at their first renewal after it.

## Unlisting and retiring

Unlisted, your app keeps its subscribers, and they keep paying; nobody new can subscribe. Retired, billing stops on the retirement
date: nothing more is charged, and no part refund is made for days already paid.

## What you are paid

Each payment is a sale, as a one-time sale is: eBillAddress keeps the same commission (5% at launch, then 10%), worked out on that
payment, and every renewal counts towards your lifetime sales. Payouts are monthly, on the 1st. The **Payouts** page shows how
many organisations pay, are in a trial or are paused, and your monthly recurring revenue: counts only. You never learn which
organisations subscribe. The details: [Pricing and payouts](../publish/pricing-and-payouts.md).
