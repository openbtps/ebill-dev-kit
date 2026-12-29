# App contract, v0

How an app on the eBillAddress Marketplace talks to eBill, and what eBill sends back. The SDK and CLI in this repository follow this document. It is
version 0: details may still change before the Marketplace opens, and changes will be listed here.

## Base URL

`https://api.ebilladdress.com`. Both packages let you point at another base URL for testing.

## Installing an app: OAuth 2.0 authorization code

1. The user approves your app in eBill.
2. eBill redirects the browser to one of your `redirect_urls` with `?code=...&state=...`.
3. Your server swaps the code for tokens:

```http
POST /oauth/token
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code&code=...&redirect_uri=...&client_id=...&client_secret=...
```

`redirect_uri` must be the URL the user came back to, exactly as listed in `ebill.app.toml`. A code works once.

### Starting the install from your app, and `state`

To connect a signed-in user of your app to their eBill organisation, send their browser to
`https://app.ebilladdress.com/marketplace/apps/<handle>/install?state=<value>`. eBill hands `state` back unchanged with the code. It must be
1 to 500 printable ASCII characters.

- Make `state` a random value you keep in that user's session (a cookie, for example), and check it matches when the browser comes back.
  Refuse a callback whose `state` you didn't give to this browser.
- Link the eBill organisation to the user your session says is signed in, never to a user named by `state`. Otherwise someone could start
  an install from their own account and send the link to an organisation's owner, joining that organisation to their account.
- When the install began in eBill instead (from the Marketplace), eBill makes up its own random `state`. Your app has no session for it:
  sign the person in to your app first, then link the organisation to them.

4. eBill answers:

```json
{
  "access_token": "...",
  "refresh_token": "...",
  "token_type": "Bearer",
  "expires_in": 3600,
  "installation_id": "...",
  "scopes": ["documents:read"]
}
```

Store the tokens per `installation_id`, encrypted.

To get a new access token:

```http
POST /oauth/token
Content-Type: application/x-www-form-urlencoded

grant_type=refresh_token&refresh_token=...&client_id=...&client_secret=...
```

The answer has the same shape. If it carries a new refresh token, store it in place of the old one.

## Calling the API

Every call sends `Authorization: Bearer <access_token>`. Request and response bodies are JSON.

| Call                            | Answer                                                                                   |
| ------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET /v1/installation`          | `{ id, organisation: { id }, app: { handle, version }, scopes: string[], installedAt }`  |
| `GET /v1/installation/settings` | `{ values: Record<string, unknown>, updatedAt }`, keyed by the setting keys you declared |

Your app is never told who installed it (EBA-611). `organisation.id` is your app's own id for the organisation: the same in every call,
also after the organisation installs your app again, and the same as Sign in with eBill's `ebill_org`, but another app is given another
id for the same organisation, so two apps cannot match one. There is no organisation name. What the organisation lets your app read,
its documents, carries its own details as documents do. To tell your users apart, use what they give you in your own app.

Drafts, sending, documents, files, payments and contacts are described by eBill's OpenAPI document, of which the SDK keeps a copy
(`packages/app-sdk/openapi.json`) and from which its types are generated. The SDK's generic `request` reaches any `/v1/` path.

Times are ISO 8601 strings.

### Idempotency

Send an `Idempotency-Key` header on any call that creates or changes something. Repeating the call with the same key does the work once.

`POST /v1/drafts` takes an `Idempotency-Key` too, optional: the same key with the same body (its keys in any order) inside 24 hours answers the
draft the first call made, with `201`, and makes no second; the same key with another body is `409 idempotency_key_reused`. Send one whenever a
create may be retried: a draft is not in `GET /v1/documents?direction=outgoing` (that lists what was sent), so a create that timed out cannot be found
again by listing.

### Errors

A non-2xx answer has a JSON body:

```json
{ "error": "invalid_request", "message": "to is required", "reference": "..." }
```

`error` is a stable machine-readable code; `message` is for people. Quote `reference` when you contact eBill support. A `Retry-After` header (seconds,
or an HTTP date) may come with 429 and 503.

Every refusal of a document or payment operation is a 4xx with a stable `error` code (never a 500: a 500 is eBill failing, and carries a `reference`).
The codes a route answers:

| Status | `error`                                                               | Meaning                                                                                                        |
| ------ | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 400    | `invalid_request`                                                     | The body, a parameter or a cursor is not valid, or a receipt names an invoice it cannot.                       |
| 400    | `invalid_idempotency_key`                                             | A key is needed and is not 8 to 128 printable characters.                                                      |
| 401    | `unauthorized`                                                        | The access token is missing, expired, or not one of an installation in force.                                  |
| 402    | `subscription_paused`                                                 | The organisation's subscription to your app is unpaid past its 7 days' grace: do nothing for it until it pays. |
| 403    | `insufficient_scope`, `forbidden`                                     | The scope was not granted; or the person may not do it.                                                        |
| 404    | `not_found`                                                           | No such record for this organisation.                                                                          |
| 409    | `not_a_draft`, `in_trash`                                             | The document is not in a state to be sent or changed.                                                          |
| 409    | `still_sending`                                                       | It is being sent now: try again in a few seconds (`Retry-After: 5`).                                           |
| 409    | `trust_required`, `kind_not_allowed`, `privacy_not_allowed`           | The receiver's permission does not cover it.                                                                   |
| 409    | `own_key_send`, `own_key_payment`, `from_device`, `email_not_allowed` | The address holds its own key, was sent from a phone, or the document would go by email: an app cannot do it.  |
| 409    | `payment_not_allowed`, `payment_unavailable`, `receipt_over_owing`    | The payment action is not offered now, there is nothing to pay against, or a receipt is for more than is owed. |
| 409    | `idempotency_key_reused`                                              | The same key with a different body.                                                                            |
| 429    | `sent_too_soon`                                                       | The same document was sent a moment ago: wait the `Retry-After`.                                               |
| 429    | `send_limit`                                                          | The document has been sent as many times as it may be: write a new one. `Retry-After` only where a wait helps. |
| 503    | `sending_disabled`, `sealed_unavailable`, `unavailable`               | Sending is switched off, an organisation's data cannot be opened now, or eBill is not available: retry later.  |

Anything a newer eBill refuses that this table does not list is still a 4xx: `invalid_request` for what is not valid, `not_allowed` for what is not
consented to, `rate_limited` (with `Retry-After`) or `unavailable` for what to try again later, otherwise `refused`. Branch on the code, never the message.

### Retrying

Retry 429, 5xx and network failures, with exponential backoff and jitter, honouring `Retry-After`. Never retry any other 4xx. The SDK retries up to 3
times by default. It retries 5xx and network failures on `POST` and `PATCH` only when the call carries an `Idempotency-Key`, because otherwise a retry
could do the work twice. 429 is always retried: the request was not processed.

### Lists

List endpoints answer `{ data: T[], next: string | null }`. Pass `next` back as `?after=<next>` for the following page. `next: null` is the last
page. Every row is reachable: a page never hides one.

### What an invoice's content says of its seller

An invoice's `content` (readable documents only; `null` for one kept with its owner's own key) carries `parties`: `{ seller: { name, email } | null }`.
It is what the document itself says: the seller's name, and the email its issuer stated, either of which may be `null`, and `seller` is `null` when it
names neither. It has no registration number and no buyer yet: the sending business's registration number will come as a BTPS 1.2 detail value,
and `parties.seller` gains `registration` then. A line's `discount.percent` is text (`"10"`), as the web's is. Match a supplier by `parties.seller.name`, and treat it as the sender's word, not as who sent it
(`from` is that).

### Catching up after an outage

`GET /v1/documents?direction=…&updated_since=<ISO 8601 time with its zone>` lists the documents that changed at or after that time, **oldest
change first**, a page at a time, in place of newest first. Pass `updated_since` again with each `after`; a cursor from the newest-first list is
refused (400 `invalid_request`), as is a time with no zone.

Each document carries `updatedAt`, when it last changed in a way an app hears of: its state moving (sent, delivered, failed, received), its payment
(status and amounts), and its being moved to or from the trash. Being seen, starred or archived is not a change. To catch up:

1. Keep the greatest `updatedAt` you have handled, per direction.
2. After an outage, read from a little before it (a few minutes) with `updated_since`, every page until `next` is `null`.
3. Skip what you already have by `id` and `updatedAt`. A write that commits late can carry an `updatedAt` just behind one you read, so the overlap
   is what keeps you from missing it; handling a document twice is harmless, missing one is not.

A document that changes while you read is met again, later, by its new `updatedAt`. Encode `+` in a zone offset as `%2B` (the SDK does).

### Paying: `POST /v1/documents/{id}/payment`

Needs `payments:write`. Sends the same payment event the web sends, for either side of the invoice, and answers `202` with the payment as it
stands (the same shape as `GET`), the new event queued. Delivery is in the background, and what counts is what the other party answers.

```json
{ "action": "mark_partly_paid", "amountMinor": 2500, "message": "First half" }
```

`action` is `mark_paid`, `mark_partly_paid` (`amountMinor`), `dispute` (`reason`: `rejected`, `amount_wrong` or `not_as_agreed`), `ask_refund`,
`withdraw` (`answers`: the proposal still waiting) for the payer; `record_paid`, `refund` (`amountMinor`, `answers`: the request) for the biller;
`accept` (`remainingDueDate` on a part payment) and `reject` (both with `answers`: the event answered) for either. `amountMinor` is whole minor
units. `message` is up to 2000 characters. Unknown fields are refused.

Refusals: `400 invalid_request` (the body, or an amount or reason that does not fit the invoice), `403 insufficient_scope`, `404 not_found`
(an invoice that is not the organisation's), `409 payment_not_allowed` (that action is not offered now: read the payment's events),
`409 payment_unavailable` (nothing to record a payment against: not delivered, or sent before eBill kept what an event names it by),
`409 trust_required` (no permission in force between the two addresses), `503 sending_disabled`, and `409 own_key_payment`: **an invoice whose
address holds its own key is never recorded here.** eBill cannot read it, and its event is signed in its owner's browser.

**`Idempotency-Key` is required** (8 to 128 printable characters; without one, `400 invalid_idempotency_key`): a payment counted twice is a money
bug, and apps retry. The same key with the same body, inside 24 hours, sends nothing a second time and answers `202` with the payment as it
stands now; the same key with a different body is `409 idempotency_key_reused`. A refused action does not use up its key. Keep the key with
what it is for, such as the invoice and the payment's own reference. The SDK's `sendPaymentEvent` makes one for each call when you give none,
so its own retries are safe.

## Webhooks

eBill `POST`s events to your `[webhooks] url`:

```json
{ "id": "...", "topic": "document.delivered", "createdAt": "...", "installationId": "...", "data": {} }
```

Headers:

| Header            | Value                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| `Ebill-Event`     | the topic                                                                                         |
| `Ebill-Delivery`  | a UUID, the same on every retry, and equal to the body's `id`. It is not covered by the signature |
| `Ebill-Signature` | `t=<unix seconds>,v1=<hex>`                                                                       |

Skip repeats by the body's `id`, which is signed: remember the ids you have handled. Never by `Ebill-Delivery` alone: within the 300 seconds a
captured delivery could be sent again with a new one.

`v1` is HMAC-SHA256, keyed with your webhook secret, over the exact string `${t}.${rawBody}`, in lowercase hex. While a secret is being rotated the
header carries one `v1` per secret; accept the delivery if any of them matches.

To verify: take the body bytes exactly as received, recompute the HMAC, compare in constant time, and refuse a `t` more than 300 seconds from your
clock. Answer 2xx quickly; do slow work after responding. `verifyWebhook` in the SDK does all of this.

### Topics

| Topic                  | Scope needed              | `data`                                              |
| ---------------------- | ------------------------- | --------------------------------------------------- |
| `document.sent`        | `documents:read`          | `{ documentId, kind, direction, from, to, at }`     |
| `document.delivered`   | `documents:read`          | `{ documentId, kind, direction, from, to, at }`     |
| `document.failed`      | `documents:read`          | `{ documentId, kind, direction, from, to, at }`     |
| `document.received`    | `documents:received:read` | `{ documentId, kind, direction, from, to, at }`     |
| `payment.proposed`     | `payments:read`           | `{ documentId, eventId, event, direction, at }`     |
| `payment.answered`     | `payments:read`           | `{ documentId, eventId, event, direction, at }`     |
| `payment.updated`      | `payments:read`           | `{ documentId, direction, status, previousStatus }` |
| `app.installed`        | none                      | `{}`                                                |
| `app.uninstalled`      | none                      | `{}`                                                |
| `app.settings.updated` | none                      | `{ values }`                                        |

`kind` is the document type, for example `invoice`. `direction` is `outgoing` or `incoming`. `at` is when the thing happened.

Payment events are thin on purpose: what an event says (an amount, an answer's decision) can be sealed, so a webhook says only which event it
was. `event` is `paid`, `partially_paid`, `disputed`, `refund_requested`, `refund` or `response`; `payment.proposed` is a new proposal and
`payment.answered` is an answer to one. Read the payment, with its status and events, at `GET /v1/documents/{documentId}/payment`.

`payment.updated` says a payment's status changed: `status` and `previousStatus` are `unpaid`, `partly_paid`, `paid`, `disputed` or `refunded`. It
is as thin as the other payment topics: no amount, no address, no word of the document. It is sent when the invoice's payment is worked out
again and the status is not what it was, so one change is one delivery. It is not sent for an invoice whose address holds its own key: eBill
cannot read its payment, and its owner's browser works it out. Read the payment, at `GET /v1/documents/{documentId}/payment`, for the rest.

An app hears only the topics listed in `[webhooks] topics`, and only while it holds each one's scope. A delivery that is not answered 2xx is
tried again, with backoff, for about a day. An app whose deliveries have all failed for 24 hours is suspended: its deliveries are dropped until
you re-enable it in the developer portal.

After `app.uninstalled`, you must delete the data you synced for that organisation within 30 days.

## Scopes

Ask for the fewest you need. The user sees these labels when approving the install.

| Scope                     | Label                                            |
| ------------------------- | ------------------------------------------------ |
| `drafts:write`            | Create and change drafts                         |
| `documents:send`          | Send documents in your name                      |
| `documents:read`          | See documents you send and what happened to them |
| `documents:received:read` | See documents you receive                        |
| `files:read`              | Download the files on your documents             |
| `contacts:read`           | See your contacts                                |
| `payments:read`           | See payments on your invoices                    |
| `payments:write`          | Record payments and answer them in your name     |

## App files

`ebill app init` writes both files with comments; `ebill app validate` checks them.

### `ebill.app.toml`

| Key                                | Rule                                                                                                      |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `[app] client_id`                  | `app_` and 24 lowercase letters or digits, issued at registration                                         |
| `[app] handle`                     | `^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$`                                                                       |
| `[app] kind`                       | `integration` or `template`                                                                               |
| `[app] version`                    | `x.y.z`, no leading zeros, no pre-release part                                                            |
| `[auth] redirect_urls`             | 1 to 5 https URLs, no `#fragment`, no repeats                                                             |
| `[access] scopes`                  | known scopes only, no repeats                                                                             |
| `[webhooks]` (optional)            | `api_version` (`2026-12`), `url` (https), `topics` (known, no repeats, each with its scope in `[access]`) |
| `[[settings.sections]]` (optional) | `key`, `title` (1 to 60 characters), `description` (optional) and `components`: see below                 |
| `[sync]` (optional)                | `browser`, true or false, and `public_key` when true: see the SDK's README, "Browser sync"                |
| `[pricing] model`                  | `free`, `one_time` (bought once) or `subscription` (integrations only): prices set in the portal, A$5+    |

Settings are blocks: eBill draws every one in its own design, never any HTML, and everything in them is plain text. Each section has
`key` (`^[a-z][a-z0-9_]{0,39}$`, unique among sections), `title` (1 to 60 characters), optionally `description` (up to 200), and
`components` (1 to 25). At most 10 sections and 80 components in all. Each component names a `type`; a type eBill does not draw is
refused (`settings-component-type`) with the types it does, so later types are additions.

- **Inputs** hold a value by `key` (`^[a-z][a-z0-9_]{0,39}$`, unique across all sections) and have `label` (1 to 60), optionally
  `help` (up to 200), `required` (not on a switch) and `default` (valid for its own input). Types: `text` (`max_length` 1 to 200,
  default 200; `placeholder` up to 60; one line), `textarea` (`max_length` 1 to 2000, default 2000; `rows` 3 to 8, default 4),
  `number` (`min`, `max`, `step` above 0; whole numbers unless `step` has decimals), `switch` (true or false), `checkbox` (true or
  false; required means it must be ticked), `select` (`options`: 2 to 50 `{ value, label }`, each value once), `date` (`min`, `max`
  and a default written `"YYYY-MM-DD"`), `email`, `url` (https).
- **`button`** stores nothing and has no key: `label` (1 to 40), `url` (https, on the host of one of `[auth] redirect_urls`:
  `settings-button-host`), optionally `style` (`primary` or `secondary`, the default). eBill adds nothing to the URL. It shows the
  URL's host under the button, and opens it in a new tab only after a "You're leaving eBill" step.
- A section's `fields` is refused (`settings-renamed`: rename it to `components`); so is the type `boolean` (now `switch`).

The values saved are keyed by input key; each is checked again by eBill when it is saved.

Unknown keys are refused, so a typo does not pass silently.

### `listing.toml`

| Key                                              | Rule                                                                           |
| ------------------------------------------------ | ------------------------------------------------------------------------------ |
| `name`                                           | 1 to 40 characters                                                             |
| `tagline`                                        | 1 to 80 characters                                                             |
| `category`                                       | billing, accounting, payments, documents, productivity, communication or other |
| `keywords` (optional)                            | up to 10, each 1 to 30 characters                                              |
| `description`                                    | 1 to 4000 characters of markdown, no HTML, no images                           |
| `release_notes` (optional)                       | up to 2000 characters                                                          |
| `icon_url`, `cover_url`                          | https                                                                          |
| `screenshot_urls` (optional)                     | up to 8, https                                                                 |
| `support_url`, `privacy_policy_url`, `terms_url` | https                                                                          |
| `developer_name`                                 | 1 to 80 characters                                                             |

### `template.json` (template apps)

#### The template format

A template is made in **the template format** (EBA-595): designed in plain HTML and CSS on the developer's computer, with the kit's
sample documents and no eBill markers, and compiled by `ebill app compile` into `template.json`. Only `template.json` is pushed; eBill
never receives, stores, parses or runs HTML or CSS. Its JSON has `format` (`1`), `theme` (colours by role, each editable by a business
or not; font faces by role, each a font the template carries; type styles), `words` (every piece of fixed text, checked in one place),
`layouts` (a tree per kind it covers of `frame`, `shape`, `text`, `field` and `repeat` nodes, with `slot`s for the logo, the signature
and a letter's body), `page` (size, margin, background, header and footer regions, art) and `fonts` (each face as BoundView glyph data,
at most 8; eBill never receives a font file). A `field` names a fact; eBill writes its value. A `repeat` over a list is styled by the
template; its columns are eBill's. A node pinned with `place` holds no fact. Unknown keys are refused. A kind with no layout is not
covered. The rules and checks: [Building a template](docs/docs/build/template-format.md).

The kit checks, compiles and draws this format with eBill's own code (`@ebilladdress/templates`, generated from eBill's template engine, its code unchanged: its
schema and static checks, fact catalogue, samples, engine and font tool), so what passes locally passes at push.

#### The early formats 1 and 2

Removed before launch, kept here until then. `ebill app init --template --format 1|2` still writes one.

How a document looks, never what it says. eBill draws every document from it on the reader's device. No key can change an amount, a date,
who a document is from or to, payment details or the verified badge; no key hides a signed field, names anything to fetch, or runs.
Unknown keys are refused.

| Key                                          | Rule                                                                         |
| -------------------------------------------- | ---------------------------------------------------------------------------- |
| `format`                                     | `1` or `2` (BTPS 1.2: format 2 adds payslips and letters, below)             |
| `kinds`                                      | `invoice` and or `receipt` (a payslip's and a letter's are below)            |
| `page.font`                                  | `geist`, `source-serif-4`, `atkinson-hyperlegible-next` or `geist-mono`      |
| `page.size`, `page.density`                  | `small`, `normal` or `large`; `compact` or `comfortable`                     |
| `page.background`, `text`, `muted`, `accent` | `#rrggbb`; text and muted contrast at least 4.5:1, the accent at least 3:1   |
| `logo.position`, `logo.size`                 | `top-left`, `top-center`, `top-right` or `none`; `small`, `medium`, `large`  |
| `sections`                                   | their order; each once; all but `terms` and `footer` required                |
| `labels`                                     | your words for the labels below: 1 to 40 characters of plain text            |
| `lines.style`, `lines.header`                | `plain`, `striped` or `boxed`; `plain` or `accent`                           |
| `totals.style`                               | `plain`, `boxed` or `accent`                                                 |
| `text.terms`, `text.footer` (optional)       | plain text, up to 2000 and 300 characters; required when `sections` has them |

Sections: `header`, `parties`, `details`, `lines`, `totals`, `payment`, `notes`, `terms`, `footer`. Labels: `title`, `from`, `to`,
`number`, `issued`, `due`, `description`, `quantity`, `unitPrice`, `tax`, `lineTotal`, `subtotal`, `taxTotal`, `total`, `amountDue`,
`paid`, `notes`, `payment`. The logo is always the sender's own. At most 16 KB; `ebill app init --template` writes one that passes.

Your labels and text are printed on every document a sender draws with your template, so they may never say where to pay
or whom to contact: no number of four or more digits, no web, email or BTPS address, and no hidden or direction-changing
characters. Payment details are always the sender's own.

#### Format 2: payslips and letters

Format 2 (BTPS 1.2) is format 1 for invoices and receipts, word for word but for its number (`"format": 2`), and adds two more
kinds. Which a template is for is its `kinds`: `["payslip"]`, `["letter"]`, `["agreement"]` or `["letter", "agreement"]`; a template
is for one of the three families and never mixes them. Every rule above still holds: words only, nothing hidden, fetched or run,
contrast, and at most 16 KB.

- **A payslip's template** has an invoice's keys (`page`, `logo`, `sections`, `labels`, `lines`, `totals`, `text`) with the payslip's own
  sections and labels. Sections: `header`, `parties`, `period`, `earnings`, `deductions`, `contributions`, `leave`, `totals`, `terms`,
  `footer`; every one but `terms` and `footer` is required, each once. Labels: `title`, `employer`, `employee`, `employeeId`,
  `payPeriod`, `payDate`, `payRate`, `earnings`, `deductions`, `contributions`, `leave`, `description`, `rate`, `quantity`, `amount`,
  `balance`, `gross`, `taxWithheld`, `net`, `yearToDate`.
- **A letter's template** (which also draws an agreement) has `page`, `logo`, a `letterhead` and an optional `footer`, and never a body,
  which is the sender's own text: no `sections`, no `labels`. `letterhead.fields` lists `name`, `address`, `email`, `phone` and
  `identifiers`, each once and all five, in the order to place them; `letterhead.align` is `start`, `center` or `end`. `footer.signOff`
  is plain text up to 300 characters; `footer.signature.slots` lists at least one of `signature.drawn`, `signature.typed`,
  `signature.name` and `signature.title`, each once, and `footer.signature.align` places them.

`ebill app init --template --format 1` writes format 1's invoice starter; `--format 2` writes the same as format 2, and `--kind payslip` or
`--kind letter` writes that kind's starter (both format 2). Examples: [`examples/format-2-templates`](examples/format-2-templates).

### What the CLI cannot check

Whether links open, whether images can be fetched, and image sizes need the network. eBill checks them when you deploy; `ebill app validate` says
it skipped them.

## Developer API

What the CLI calls to sign in and to ship an app. It acts for an organisation, not for an installation. Refusals have the same
`{ error, message, reference }` body as the rest of the API.

### Signing in: OAuth 2.0 device authorization (RFC 8628)

```http
POST /developer/device/code
```

```json
{
  "device_code": "ebdc_...",
  "user_code": "BCDF-GHJK",
  "verification_uri": "https://app.ebilladdress.com/developer/device",
  "verification_uri_complete": "https://app.ebilladdress.com/developer/device?code=BCDF-GHJK",
  "expires_in": 600,
  "interval": 5
}
```

The person opens the page, signed in to eBill, and approves or refuses the code. Only the organisation's owners and admins may. Meanwhile, poll
every `interval` seconds:

```http
POST /developer/device/token
Content-Type: application/x-www-form-urlencoded

grant_type=urn:ietf:params:oauth:grant-type:device_code&device_code=ebdc_...&label=...
```

`label` (optional, up to 80 characters) names the token in eBill's list of developer tokens. Until approved, the answer is 400 with `error`:

- `authorization_pending`: keep polling.
- `slow_down`: add 5 seconds to the interval.
- `access_denied`: the code was refused.
- `expired_token`: the code expired; start again.

Once approved:

```json
{ "access_token": "ebdt_...", "token_type": "Bearer", "expires_in": 7776000 }
```

A device code is traded for a token once. The token lasts 90 days and can be revoked in eBill. It acts only while the person who approved it is
still an owner or admin of the organisation: after that it is refused with 403 `forbidden`.

### Shipping an app

Each call sends `Authorization: Bearer ebdt_...`. A missing, expired or revoked token is 401 `unauthorized`.

| Call                                      | Body                    | Answer                                                                     |
| ----------------------------------------- | ----------------------- | -------------------------------------------------------------------------- |
| `GET /developer/v1/apps`                  |                         | `{ data: [{ id, handle, kind, clientId, delistedAt, versions }] }`         |
| `POST /developer/v1/apps/:id/versions`    | `{ manifest, listing }` | `{ state: "rejected" \| "review_pending", failures, version? }`            |
| `POST /developer/v1/versions/:id/release` | `{}`                    | `{ version, moved, waiting }`                                              |
| `POST /developer/v1/apps/:id/dev`         | `{ manifest, listing }` | `{ state: "rejected" \| "dev", failures, version, sandbox, installation }` |

- **versions:** each is `{ id, appId, version, state, submittedAt, reviewNote }`, newest first. `state` is one of `review_pending`,
  `changes_requested`, `approved`, `released`, `superseded`, `retired`, or `dev` (the app's one dev version, in the developer account only).
- **dev:** the files go through every check but the version going up, as the app's one dev version (replaced each time, its number
  free), installed in the organisation's developer account (which replaced the sandbox) in place of the one before. The answer's
  `sandbox` names that developer account; the field keeps its old name. `installation.redirectUrl` is the app's redirect URL with a
  `code` the app's server trades at `/oauth/token`, for tokens that act in the developer account alone. Without a developer account it
  is 409 `no_sandbox`.
- **push:** `manifest` and `listing` are `ebill.app.toml` and `listing.toml` parsed to JSON. eBill runs the same checks as the CLI, plus the
  ones that need the network, and a version must be higher than the app's last. `failures` has the `{ check, path, reason }` shape that
  `ebill app validate --json` prints. A rejected push stores nothing.
- **release:** works on an `approved` version, or on a `superseded` one to roll back. Any other state is refused with 409 `not_releasable`.
  `moved` counts the installations now on the version. `waiting` counts those left where they are because the version asks for scopes their
  organisation has not granted.

## CLI exit codes

| Code | Meaning                                              |
| ---- | ---------------------------------------------------- |
| 0    | done                                                 |
| 1    | something to fix, or a mistake in the command        |
| 2    | the command needs something eBill does not offer yet |
