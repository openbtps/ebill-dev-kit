---
title: Releases until npm
---

# Releases until npm

The packages are not on npm yet. Until they are, each release is a GitHub release with the two packages as tarballs and a
`SHA256SUMS` file, so a project can pin them by URL and check them.

## Cutting a release

Set the three packages (`packages/app-sdk`, `packages/templates` and `packages/cli`) to the same new version, merge, and tag the commit on `main`:

```sh
git tag v0.2.0
git push origin v0.2.0
```

The `Release` workflow checks the repository (`pnpm check`), packs the three with `pnpm pack`, refuses unless each is at the tag's
version, installs the three tarballs together into an empty project and runs `ebill --version`, `ebill app init` and `ebill app validate`
(an integration's and a template's) there, and only then creates the release with `ebilladdress-app-sdk-<version>.tgz`, `ebilladdress-templates-<version>.tgz`, `ebilladdress-cli-<version>.tgz` and `SHA256SUMS`.
Run the same steps yourself with `scripts/release-pack.sh --version 0.2.0`.

## Using one

Install the SDK's and the template format's tarballs together with the CLI's (the CLI depends on both, which are not on npm):

```sh
base=https://github.com/openbtps/ebill-dev-kit/releases/download/v0.2.0
curl -fsSLO $base/ebilladdress-app-sdk-0.2.0.tgz
curl -fsSLO $base/ebilladdress-templates-0.2.0.tgz
curl -fsSLO $base/ebilladdress-cli-0.2.0.tgz
curl -fsSLO $base/SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
npm install ./ebilladdress-app-sdk-0.2.0.tgz ./ebilladdress-templates-0.2.0.tgz ./ebilladdress-cli-0.2.0.tgz
```

The leading `./` matters: npm reads a bare `file.tgz` as a git address. A project that must be reproducible keeps the tarballs and their
hashes in its repository, as `ebill-apps` does in `vendor/`. When the packages reach npm, install them by version and delete the tarballs.
