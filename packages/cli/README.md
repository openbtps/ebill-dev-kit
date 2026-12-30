# @ebilladdress/cli

The `ebill` command for building apps and templates for the eBillAddress Marketplace.

```sh
npm install --global @ebilladdress/cli
ebill app init my-app
```

Requires Node.js 22.12 or later. `compile`, `preview` and `validate` of a template read its design in a browser on your computer
(Google Chrome or Microsoft Edge, or the Chromium `npx playwright-core install chromium` fetches once). See
[Building a template](https://github.com/openbtps/ebill-dev-kit/blob/main/docs/docs/build/template-format.md).

## Commands

| Command                                         | What it does                                                                                                                                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ebill app init [dir] [--handle <handle>]`      | Writes `ebill.app.toml`, `listing.toml`, `server.ts` and `README.md`. Never overwrites a file.                                                                                       |
| `ebill app init [dir] --template`               | A template in the template format: a starter design in `design/` (plain HTML and CSS, eBill's fonts) and the `template.json` it compiles to                                          |
| `ebill app samples [kind] [--sample <name>]`    | Lists a sample document's values, to type into a template's design                                                                                                                   |
| `ebill app compile [dir]`                       | Compiles `design/` into `template.json`, the only file of a template that is pushed; says what cannot be carried, at your element and CSS rule                                       |
| `ebill app preview [dir]`                       | Writes `.ebill-preview/index.html`: your design beside the compiled template, for every sample and stress document                                                                   |
| `ebill app validate [dir] [--json]`             | Checks the app's files (and a template app's `template.json`; in the template format, its design and the stress checks, in a browser) and lists every problem                        |
| `ebill login`                                   | Signs in as your organisation: an owner or admin approves the code it shows in eBill                                                                                                 |
| `ebill logout`                                  | Forgets the sign-in kept on this computer                                                                                                                                            |
| `ebill app deploy [--version <x.y.z>] [--wait]` | Checks your files locally, then pushes the version in `ebill.app.toml` through eBill's checks and to review; a template's are checked in the background, and `--wait` waits for them |
| `ebill app versions`                            | Lists the app's versions and where review has them                                                                                                                                   |
| `ebill app release <x.y.z>`                     | Releases a version eBill approved                                                                                                                                                    |
| `ebill app rollback <x.y.z>`                    | Releases again a version that was released before                                                                                                                                    |
| `ebill app status`                              | Shows the live version, what eBill is checking or waits for review (with its warnings), and checks that failed (with each failure)                                                   |
| `ebill app dev [--port <port>] [--wait]`        | Installs the folder's app, checked but not reviewed, in your developer account, and signs its server in; a template's once its checks pass (`--wait` waits)                          |
| `ebill --version`, `ebill help [command]`       |                                                                                                                                                                                      |

The app commands take `--dir <dir>` (default: the current folder) and find the app by the `client_id` in its `ebill.app.toml`, among your
organisation's apps. `deploy --version` is a safety check: it refuses unless the file says the same version.

A release moves every installation to the new version, except those whose organisation has not granted the new version's scopes. They stay
on the version they have until the organisation agrees.

## Developing in your developer account

Your organisation's owners and admins make its developer account in eBill's developer portal: an address of its own,
`developer.<name>$<domain>`, that reaches only the test partners who agreed to it (it replaced the sandbox). `ebill app dev` then puts
the folder's files through eBill's checks (all but the version going up), as your app's one dev version, and installs it in the
developer account in place of the one before. It prints a link with a code: open it and your server trades the code at
`/oauth/token`, as for any install, for tokens that act in the developer account alone.

eBill reaches your server at the https URLs in `ebill.app.toml`. On your own computer, point a tunnel (cloudflared, for one) at the port
your server listens on and use the tunnel's https URL there. Run `ebill app dev` again whenever you change the files. The dev version is
never reviewed, never released and never installed anywhere but your developer account. To send it for review, submit it from
the developer portal, or push the same files with `ebill app deploy`.

## Signing in

`ebill login` prints a link and a code. Open the link where you're signed in to eBill, check the code matches, and approve it. Only your
organisation's owners and admins can approve. The CLI then keeps a developer token for 90 days in `~/.config/ebill/credentials.json` (or
`$XDG_CONFIG_HOME/ebill`), readable by you alone. You can revoke it in eBill at any time.

In CI, set `EBILL_TOKEN` to a developer token instead. It takes the place of the saved sign-in. `EBILL_API_URL` points the CLI at another eBill
(default `https://api.ebilladdress.com`). It must be https, except for `localhost`. A saved sign-in is used only with the API it was made for.
Pointed at an eBill on `http://localhost`, the CLI also takes `http://localhost` addresses in `ebill.app.toml` and `listing.toml`, for
that eBill's own app under test; any other eBill refuses them when you deploy.

## Validation

`ebill app validate` reports each problem with the check that failed, where, and why:

```text
2 problems in my-app:

  ebill.app.toml:app.kind  (allowed-value)
    must be one of: integration, template
  ebill.app.toml:webhooks.topics[0]  (topic-scope)
    "payment.answered" needs the "payments:read" scope in [access] scopes
```

It exits with 1 when there is a problem and 0 when there is none. `--json` prints `{ ok, failures: [{ check, path, reason }], skipped }`.

Checks that need the network (links open, images can be fetched, image sizes) are skipped and listed as skipped; eBill runs them when you deploy.

The full rules are in [CONTRACT.md](https://github.com/openbtps/ebill-dev-kit/blob/main/CONTRACT.md#app-files).

## Exit codes

- `0`: done
- `1`: something to fix, or a mistake in the command
- `2`: needs something eBill does not offer yet (no command does today)

## Licence

[MIT](LICENSE).
