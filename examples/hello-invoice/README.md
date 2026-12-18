# hello-invoice

An example eBillAddress Marketplace app: when your organisation receives an invoice, it hears so by webhook, reads the invoice
through the eBillAddress API, and says hello to it. It is the finished code of the "first app" tutorial, and it runs end to end
in your developer account, where the invoices that arrive come from your test partners.

| File             | What it is                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------- |
| `ebill.app.toml` | How it installs and runs: the one scope it asks for, its webhook topics.                      |
| `listing.toml`   | Its page in the Marketplace.                                                                  |
| `hello.ts`       | What it does with the API: read the document a webhook names.                                 |
| `server.ts`      | The install callback and the webhook.                                                         |
| `hello.test.ts`  | Its checks, as `ebill app validate` makes them, and its reading against a stand-in for eBill. |

## Run it in your developer account

1. In eBillAddress's developer portal (**Developer**, as an owner or admin of your organisation), make your developer account,
   register the app as an integration, and add a test partner: an address you can sign in to, which allows the account's request. Put the client id it gives you in `ebill.app.toml`. Then sign the CLI in:

   ```sh
   ebill login
   ```

2. Give your computer an https address (a tunnel, such as cloudflared, to `localhost:3000`) and put it in `ebill.app.toml`:
   `[auth] redirect_urls` as `https://<tunnel>/auth/callback`, and `[webhooks] url` as `https://<tunnel>/webhooks`.

3. Start the server, with the secrets the portal showed you once:

   ```sh
   export EBILL_CLIENT_ID=app_...
   export EBILL_CLIENT_SECRET=...
   export EBILL_WEBHOOK_SECRET=...
   export EBILL_REDIRECT_URL=https://<tunnel>/auth/callback
   node server.ts
   ```

4. In another terminal, install it in your developer account, and open the link it prints:

   ```sh
   ebill app dev
   ```

5. As the test partner, ask the developer account for permission to send it invoices; allow it from inside the developer account;
   then send it an invoice. The server's log says hello to it.

## Before you build on it

- **Tokens are kept in memory.** A real app keeps them in a database, encrypted, by installation, and refreshes them.
- **Handled event ids are kept in memory.** A real app keeps them in a database with a unique constraint.
- **On `app.uninstalled`,** delete what you kept for that organisation within 30 days.
- **A developer account reaches only its test partners**, at most 10, each of whom agreed. Anything it sends is marked as testing.
