---
title: Call the API
---

# Call the API

Every call sends `Authorization: Bearer <access_token>`, to `https://api.ebilladdress.com`. Bodies are JSON and times are ISO 8601.
The full list of routes is in the [API reference](../reference/index.md).

```ts check
import { EbillClient } from "@ebilladdress/app-sdk";

const ebill = new EbillClient({ accessToken: tokens.accessToken });

const installation = await ebill.getInstallation();

const draft = await ebill.createDraft({
  kind: "invoice",
  fromAddress: "accounts$acme.example",
  toAddress: "customer$ebilladdress.com",
  documentNumber: "INV-1001",
  title: "October",
  issuedAt: new Date().toISOString(),
  currency: "AUD",
  lineItems: [{ description: "Subscription", quantity: "1", unitPriceMinor: 2500, lineTotalMinor: 2500, taxAmountMinor: 0, taxCategory: "none" }],
});
await ebill.sendDocument(draft.id, { idempotencyKey: `send-${draft.id}` });

for await (const document of ebill.documents("incoming")) {
  console.log(document.id, document.kind);
}
```

Amounts are whole minor units (cents), and `fromAddress` must be one of the organisation's own addresses.

## Catching up after an outage

Each document has an `updatedAt`. Read the ones that changed since a time, oldest change first, with `updatedSince`:

```ts check
import { EbillClient } from "@ebilladdress/app-sdk";

const ebill = new EbillClient({ accessToken: tokens.accessToken });

// Go back a few minutes before the last `updatedAt` you handled, and skip what you already have.
const since = new Date(Date.now() - 15 * 60 * 1000);
for await (const document of ebill.documents("incoming", { updatedSince: since })) {
  console.log(document.id, document.updatedAt);
}
```

A write that commits late can land just behind one you read, so the overlap matters: handling a document twice is harmless, missing
one is not. Moving a document to the trash is a change; being seen, starred or archived is not.

## Paying an invoice

With `payments:write`, send the same payment event the web sends:

```ts check
import { EbillClient } from "@ebilladdress/app-sdk";

const ebill = new EbillClient({ accessToken: tokens.accessToken });

const payment = await ebill.sendPaymentEvent("DOCUMENT_ID", { action: "mark_partly_paid", amountMinor: 2500 });
console.log(payment.status, payment.events?.length ?? 0);
```

The answer is the payment as it stands, with the new event queued; what counts is what the other party answers. An invoice whose address
holds its own key is refused (`409 own_key_payment`): eBillAddress cannot read it, and its owner's browser signs its events. The call
always carries an `Idempotency-Key`, one made for the call unless you give your own, so a retry never sends it twice: the same key and
the same action answer again with the payment as it stands, and the same key with another action is `409 idempotency_key_reused`.

## Idempotency

Send an `Idempotency-Key` on any call that creates or changes something. Repeating the call with the same key does the work once.
Sending requires one, so a retried send is never sent twice. Keep the key with what it is for, such as the draft's id.

## Errors

A non-2xx answer has a JSON body, which the SDK throws as `EbillApiError`:

```json
{ "error": "invalid_request", "message": "to is required", "reference": "K7M2-9QXD" }
```

`error` is a stable code; `message` is for people. Quote `reference` to eBillAddress support: it finds that request. A request that got
no answer throws `EbillNetworkError`.

## Retrying

429 is always retried, honouring `Retry-After`: the request was not processed. 5xx and network failures are retried on `GET`, `PUT`
and `DELETE`, and on `POST` or `PATCH` only with an `idempotencyKey`, because otherwise a retry could do the work twice. Other 4xx are
never retried. The SDK retries up to 3 times, with backoff and jitter.

## Lists

List routes answer `{ data, next }`. Pass `next` back as `?after=<next>` for the next page; `next: null` is the last. The SDK's
`documents()` and `paginate()` do this for you.
