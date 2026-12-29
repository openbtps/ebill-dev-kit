---
title: Pricing and payouts
---

# Pricing and payouts

A paid app or template is bought once, per organisation; an integration may instead be sold by subscription. This page is what a
sale pays you, and when. How to make an app paid is in [Paid apps](../build/paid-apps.md), and how to sell one by subscription in
[Subscriptions](../build/subscriptions.md).

## The price

- You set it in the developer portal, on the app's page: **A$5 to A$10,000**, in Australian dollars only.
- A price change needs no review.
- A paid version can't be released until the app has a price and your payouts are set up.

A price set before the minimum was A$5 stays, and the portal flags it until you set one of A$5 or more.

## eBillAddress's commission

eBillAddress keeps a commission on each sale:

- **5%, the launch rate**, for two years from the Marketplace's launch date, or until your organisation's lifetime sales reach
  A$100,000, whichever comes first;
- **10%, the standard rate**, after that.

The Marketplace's launch date is not set yet. Until it is, every sale is at the launch rate, and the launch rate has no end date.

The rate is worked out for each sale when the buyer goes to pay, and kept with that sale:

- **Lifetime sales** are what buyers paid your organisation, less refunds.
- **The sale that takes them to A$100,000 or over** is still at 5%; the next is at 10%.

Stripe's card fee for each payment comes out of your share: for each payment you receive what the buyer paid, less any GST,
less the commission (worked out on the price before GST), less the fee Stripe actually charged for that payment. It is never an
estimate: eBillAddress reads the fee from Stripe after the payment, then pays you the rest. The portal's **Payouts** shows each
month's sales, the commission, Stripe's fees and what was paid to you.

## Payouts

Payouts go through Stripe. In the developer portal, **Payouts**, then **Set up payouts**, takes you to Stripe to set up your
organisation's account. Whether it can be paid is Stripe's to say; the portal shows "Payouts are set up" once Stripe has.

Payouts are **monthly**: a month's sales, less eBillAddress's commission, are paid on the **1st of the next month**.

The **Payouts** page shows:

- what was paid out this month, the next payout, and your lifetime sales;
- your commission: the current rate, your lifetime sales towards A$100,000, and the day the launch rate ends by the calendar. In the
  90 days before that day, it reminds you how many days are left;
- your Stripe account, with **Manage in Stripe**;
- the payout history, by month: when it was paid, the sales, eBillAddress's share, and what was paid to you.

## Subscriptions

What you agree to when you sell an integration by subscription:

- **eBillAddress is the merchant of record.** Businesses pay eBillAddress, which issues their tax invoices and charges GST through
  Stripe Tax. You don't invoice them.
- **The commission** is the one above, on **each payment**, at the rate of the day it is taken. Every renewal counts towards your
  lifetime sales, so crossing A$100,000 moves you to 10% from the next payment.
- **Your share** of each payment is its price before GST, less eBillAddress's commission. The GST is eBillAddress's to remit.
- **The trial** is 14 days, once per organisation, unless you switch it off.
- **A price rise** reaches existing subscribers only after 30 days' notice; a cut at their next renewal.
- **A cancel** takes effect at the end of the period paid, with no part refund. **Retiring** your app stops billing on the
  retirement date, with no part refund for days already paid.
- **A failed payment**: 7 days' grace, then your app is paused for that organisation until it pays.
- **Who subscribes** is never shown to you: Payouts shows paying, trialing and paused subscribers and your monthly recurring revenue,
  as counts.

## Refunds

A buyer may ask eBillAddress for a refund within 14 days of paying. A refund is of the whole amount: what you were paid for the sale
is taken back, and eBillAddress's commission is returned. The refunded sale no longer counts towards your lifetime sales, and the
buyer's installation ends.

Stripe keeps its card fee on a refunded payment, and that fee is yours to bear. It is taken out of your next payouts, to the cent:
each new sale's share first pays back what you owe, and you are paid the rest. If a month's sales don't cover it, the rest carries
over to the next sales, so a payout is never negative. **Payouts** in the developer portal shows it as its own line, "Stripe fee kept
on refunds", and what is still to come out. You see amounts only, never who was refunded.

A purchase is not refunded when you retire the app: buyers are given at least 30 days' notice. See [Unlist and retire](unlist-and-retire.md).
