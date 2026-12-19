---
title: Paid apps
---

# Paid apps

An app or a template can be free, or bought once (an integration can also be sold by [subscription](subscriptions.md)):

```toml
[pricing]
model = "one_time"
```

## Before you can release it

1. **Set up payouts.** In the developer portal, **Set up payouts** takes you to Stripe to set up your organisation's account.
   Whether it can be paid is Stripe's to say: the portal shows it once Stripe has.
2. **Set its price**, in the portal, from A$5 to A$10,000. A price change needs no review.

A paid version can't be released until both are in place.

## What a buyer sees

The Marketplace shows your price. An owner or admin buys it once, through Stripe, and can then install it, or choose your template in
Compose. Until it is bought, it can't be installed.

## What you are paid

eBillAddress keeps a commission on each sale: 5% at launch, then 10%. You receive the rest through Stripe, less Stripe's fees,
monthly, on the 1st. Prices are in Australian dollars. The rates, when the launch rate ends, and payouts are in
[Pricing and payouts](../publish/pricing-and-payouts.md).

## Refunds

A buyer may ask eBillAddress for a refund within 14 days of paying. When eBillAddress refunds a purchase, the buyer gets the whole
payment back, your share of it is taken back, eBillAddress's commission is returned, and the app's access for that organisation
ends.

Retiring an app refunds nothing: organisations are told at least 30 days ahead ([Unlist and retire](../publish/unlist-and-retire.md)).

## Going from free to paid

An organisation that installed your app while it was free keeps the version it has, which goes on working. It moves to a paid version
only once it buys the app.
