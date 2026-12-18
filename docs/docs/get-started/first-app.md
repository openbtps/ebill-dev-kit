---
title: Your first app
---

# Your first app

You'll build an integration that hears when an invoice arrives, reads it through the API, and says hello to it. It runs in your
**developer account**: an address of its own, `developer.<name>$<domain>`, that reaches only the test partners who agreed to it
([Your developer account](../concepts/sandbox.md)). The invoice it hears comes from one of them. The finished code is
[`examples/hello-invoice`](https://github.com/openbtps/ebill-dev-kit/tree/main/examples/hello-invoice).

You need Node.js 22.18 or later, an eBillAddress organisation you are an owner or admin of, a second address you can sign in to
as a test partner (your organisation's own address will do), and a way to give your computer an https
address that eBillAddress can reach, such as a
[Cloudflare tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) to `localhost:3000`.

:::note[Against an eBillAddress on your own computer]

Until eBillAddress's developer environment opens, the tutorial runs against eBillAddress's local stack, with no tunnel. The
stack is started from the eBillAddress source; its `docs/features/marketplace/try-it-locally.md`, "Your own app on this
machine", shows how. Then, in the steps below:

- Run the CLI and the server with `EBILL_API_URL=http://localhost:4000`, and the server with `PORT=8090` too.
- Until the CLI and SDK are on npm, use them from your ebill-dev-kit checkout: build the CLI with
  `pnpm --filter @ebilladdress/cli build` and run `node <checkout>/packages/cli/dist/bin.js` as `ebill`, and install the SDK
  with `npm install <checkout>/packages/app-sdk`.
- Use `http://localhost:8090` in place of `https://<your-tunnel>`. Plain http to `localhost` is accepted only when the CLI is
  pointed at a local eBillAddress.

:::

## 1. Install the CLI and sign in

```bash
npm install --global @ebilladdress/cli
ebill login
```

`ebill login` prints a link and a code. Open the link where you're signed in to eBillAddress, check the code matches, and approve it.

## 2. Make your developer account, register the app, add a partner

In eBillAddress, open **Developer**, the developer portal:

1. **Developer account.** Give it a name; its address is `developer.<name>$<domain>`. Its people are your organisation's owners
   and admins.
2. **Register an app**, as an integration, with a handle such as `hello-invoice`. You are shown its client id, its first client
   secret (named "Live server", expiring in a year) and its webhook signing secret. The two secrets are shown this once: keep them
   somewhere safe. You can make others later, in the app's **Credentials** ([Secrets](../build/secrets.md)).
3. **Test partners.** Add the address you will test with, for invoices. It is asked to let the developer account send to it: sign
   in as that address and allow the request.

## 3. Write the app

```bash
ebill app init hello-invoice
cd hello-invoice
npm init -y
npm pkg set type=module
npm install @ebilladdress/app-sdk
```

`type=module` lets Node run `server.ts` as the ES module it is.

In `ebill.app.toml`, put your client id, your tunnel's address, and the one scope the app needs:

```toml
[auth]
redirect_urls = ["https://<your-tunnel>/auth/callback"]

[access]
scopes = ["documents:received:read"]

[webhooks]
api_version = "2026-12"
url = "https://<your-tunnel>/webhooks"
topics = ["document.received", "app.uninstalled"]
```

Check the files:

```bash
ebill app validate
```

Replace `server.ts` with the example's [`server.ts`](https://github.com/openbtps/ebill-dev-kit/blob/main/examples/hello-invoice/server.ts),
and add its [`hello.ts`](https://github.com/openbtps/ebill-dev-kit/blob/main/examples/hello-invoice/hello.ts). When a
`document.received` webhook arrives, the server reads the document it names:

```ts
export async function helloTo(client: EbillClient, documentId: string): Promise<string> {
  return helloLine(await client.getDocument(documentId));
}
```

## 4. Run it in your developer account

Start the server with the secrets from step 2:

```bash
export EBILL_CLIENT_ID=app_...
export EBILL_CLIENT_SECRET=...
export EBILL_WEBHOOK_SECRET=...
export EBILL_REDIRECT_URL=https://<your-tunnel>/auth/callback
node server.ts
```

In another terminal:

```bash
ebill app dev
```

`ebill app dev` puts your files through eBillAddress's checks and installs them, as your app's dev version, in your developer
account. It prints a link: open it, and your server completes the install.

## 5. Receive an invoice

Send your developer account an invoice from your test partner:

1. As the partner, ask `developer.<name>$<domain>` for permission to send it invoices.
2. Open the developer account (from the portal's **Developer account**, or your account menu) and allow the request.
3. As the partner, send the developer account an invoice.

Your server's log says hello to it:

```text
Hello, invoice INV-1001 from partner$example.com for A$165.00.
```

The people who get anything your developer account sends see it marked **From a developer account (testing)**.

## 6. Submit it for review

When it works, submit it, in either of two ways:

- In the developer portal, open the app's **Versions** tab and choose **Submit for review** beside the dev version. The page checks
  that the dev version is installed in your developer account, that it has been used with a test partner, that the files pass
  the checks, and that the listing is complete, and holds its button until all four are met.
- Or run `ebill app deploy`, which pushes the files on your computer.

Either way, the version goes through eBillAddress's checks and waits for review. Before you submit, put your real links and images
in `listing.toml`: a dev version never fetches them, but a submit does. See [Versions and review](../concepts/versions-and-review.md).

## What next

- Keep tokens in a database, and start the install from your own app: [Complete the install](../build/install.md).
- Handle the rest of the webhooks: [Webhooks](../build/webhooks.md).
- Charge for it: [Paid apps](../build/paid-apps.md) and [Pricing and payouts](../publish/pricing-and-payouts.md).
