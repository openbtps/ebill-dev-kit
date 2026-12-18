---
title: Secrets
---

# Secrets

An integration has two kinds of secret:

- **client secrets**, which your server sends with its client id to trade a code or a refresh token;
- **webhook signing secrets**, which sign every delivery.

A template has none: it never calls the API.

## Where they come from

Registering an integration in the developer portal shows its client id, its first client secret and its first webhook signing
secret. The client id is public. Each secret is shown once, then never again: copy it to your server's secret store at once.

After that, secrets are made and revoked in the portal only, on the app's **Credentials** tab, by an owner or admin of your
organisation. The CLI never makes one. A secret needs no review.

## Names, expiry and limits

- **Each secret has a name**, 1 to 60 characters, so you can tell them apart. The first is called "Live server".
- **Each secret expires.** You choose when: 90 days, 6 months, 1 year (the default) or 2 years, the most. The first expires in a
  year.
- **Up to 3 of each kind are in force at once.** Revoke one to make a fourth.

The Credentials tab lists each secret's name, its first and last characters, when it was made, when it expires and when it was last
used.

An expired secret is refused like a revoked one: your server can no longer trade with it, and deliveries are no longer signed with
it. Your organisation's owners and admins are emailed 30, 7 and 1 days before a secret expires, and whenever one is made or revoked.

## Rotating

Rotate a secret before it expires, or at once if it may have leaked. Nothing stops working while you change over:

1. On the app's **Credentials** tab, make a new secret of that kind, with a name and an expiry. Copy it: it is shown once. The old
   one still works.
2. Put the new one in your server.
   - For a webhook signing secret, accept both while you change over: each delivery is signed with every secret in force.

     ```ts
     verifyWebhook({ rawBody, signatureHeader, deliveryHeader, secret: [current, next] });
     ```

3. Once every instance of your server has the new one, **Revoke** the old one. Anything still using it stops working at once.

Keep secrets out of your code and your repository: read them from your server's environment or secret store.
