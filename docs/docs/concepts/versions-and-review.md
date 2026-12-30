---
title: Versions and review
---

# Versions and review

Each change to your app, its manifest or its listing, is a new **version**, `x.y.z`, higher than the last. A version goes through
eBillAddress's checks, then a person at eBillAddress reviews it, then you release it.

## 1. Submit: the automatic checks

A version reaches review in one of two ways, and both run the same checks:

- **`ebill app deploy`** checks the files on your computer first, then pushes them.
- **Submit for review**, in the developer portal, submits your app's **dev version**: the files `ebill app dev` last pushed and
  installed in your [developer account](./sandbox.md). Open it from the dev version's row in the app's **Versions** tab.

eBillAddress runs the same checks as `ebill app validate`, the version going up included, and the ones that need the network:

- your support, privacy and terms links open;
- each listing image can be fetched, up to 5 MB, and is a PNG, JPEG or WebP by its own bytes;
- the icon is 512 × 512, the cover 1600 × 400, and each screenshot between 640 × 400 and 3840 × 2400.

eBillAddress keeps its own copy of each image and shows only that, never your link. A push that fails a check is refused, stores
nothing, and says what failed in the same `{ check, path, reason }` shape `ebill app validate --json` prints.

### A template's checks run in the background

A template app's push answers at once. eBillAddress runs the quick checks while you wait (your files, the manifest and listing,
the template's own rules, and the links and images above), and keeps the version as **`checking`**. Then it compiles every design,
kind, sample and font set and checks each as a receiver does, in the background: the same stress checks `ebill app validate`
runs on your computer. `ebill app deploy` and `ebill app dev` say so:

```text
Submitted harbour 1.2.0: checking. eBill checks its template in the background; "ebill app status" shows the result.
```

What comes of it is the version's state:

- passed: it waits for review (`review_pending`), with any [length warnings](../build/template-format.md); a dev push becomes your
  dev version and is installed in your developer account;
- failed: `check_failed`, with each failure. Fix them and push the **same version** again: a failed version is no version the next
  must go above. If eBillAddress could not run the checks at all, the one failure says so (`checks-not-run`): push it again.

`ebill app status` shows what is being checked, what waits for review with its warnings, and the checks that failed with each
failure; the developer portal's **Versions** tab shows the same, as it happens. When the checks of a version pushed for review
fail, your organisation's owners and admins also get an email. To wait in the terminal (in CI, say), add `--wait`:
`ebill app deploy --wait` asks every few seconds, for at most 5 minutes, prints the result, and exits non-zero if the checks
failed (or were still running at the end). One dev push of an app is checked at a time.

### The Submit for review page

The portal's page shows four checks before its button:

| Check                                   | Met when                                                                                        |
| --------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Installed in your developer account** | the dev version is installed there (`ebill app dev`)                                            |
| **Used with a test partner**            | the developer account has sent a document to one of its test partners, or received one from one |
| **Checks pass**                         | `ebill.app.toml` (and a template's `template.json`) passes the checks that need no network      |
| **Listing complete**                    | `listing.toml` passes its rules                                                                 |

The button waits until all four are met. eBillAddress itself enforces only the checks above, the ones a deploy runs:
`ebill app deploy` can submit a version without the first two. Even so, review expects the app to work, so try it with a test
partner first.

With no dev version yet, the page says so and shows the `ebill app dev` command to run.

## 2. Review

A version that passes waits for review (`review_pending`); it is usually decided within 5 business days. Submitting the dev
version leaves it installed in your developer account as before. A person at eBillAddress looks at what it changes against the version
live now, and checks that:

- each permission is needed for something the listing says the app does;
- the name, description and screenshots don't suggest eBillAddress made, verifies or endorses the app, or imitate a trust label;
- the content is appropriate and the category right;
- the privacy policy says the app deletes an organisation's synced data within 30 days of being removed;
- the app works: installed in a test organisation, used once, removed, its access then gone.

They approve it (`approved`), or ask for changes with a reason you read with `ebill app versions` (`changes_requested`).

## 3. Release

`ebill app release x.y.z` releases an approved version. The version before is `superseded`, and installations move to the new one
(see [Organisations and installations](./installations.md#updates)). `ebill app rollback x.y.z` releases again a version that was
released before.

A template version can also be `retired` by eBillAddress: documents drawn with it then fall back to the standard view.

## A version's states

| State               | Meaning                                                                |
| ------------------- | ---------------------------------------------------------------------- |
| `checking`          | a template's push, its checks running in the background                |
| `check_failed`      | a template's checks failed: fix them and push the same version again   |
| `review_pending`    | passed the checks, waiting for review                                  |
| `changes_requested` | review sent it back, with a reason                                     |
| `approved`          | ready to release                                                       |
| `released`          | the version organisations install                                      |
| `superseded`        | released before; can be rolled back to                                 |
| `retired`           | a template version eBillAddress withdrew                               |
| `dev`               | your one dev version, in your developer account only (`ebill app dev`) |
