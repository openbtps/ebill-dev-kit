---
title: Releases until npm
---

# Releases until npm

The packages are not on npm yet. Until they are, each release is a GitHub release with the two packages as tarballs and a
`SHA256SUMS` file, so a project can pin them by URL and check them.

## Cutting a release

Set both packages (`packages/app-sdk` and `packages/cli`) to the same new version, merge, and tag the commit on `main`:

```sh
git tag v0.2.0
git push origin v0.2.0
```

The `Release` workflow checks the repository (`pnpm check`), packs both packages with `pnpm pack`, refuses unless both are at the tag's
version, installs the two tarballs together into an empty project and runs `ebill --version`, `ebill app init` and `ebill app validate`
there, and only then creates the release with `ebilladdress-app-sdk-<version>.tgz`, `ebilladdress-cli-<version>.tgz` and `SHA256SUMS`.
Run the same steps yourself with `scripts/release-pack.sh --version 0.2.0`.

## Using one

Install the SDK tarball together with the CLI's (the CLI depends on the SDK, which is not on npm):

```sh
base=https://github.com/openbtps/ebill-dev-kit/releases/download/v0.2.0
curl -fsSLO $base/ebilladdress-app-sdk-0.2.0.tgz
curl -fsSLO $base/ebilladdress-cli-0.2.0.tgz
curl -fsSLO $base/SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
npm install ./ebilladdress-app-sdk-0.2.0.tgz ./ebilladdress-cli-0.2.0.tgz
```

The leading `./` matters: npm reads a bare `file.tgz` as a git address. A project that must be reproducible keeps the tarballs and their
hashes in its repository, as `ebill-apps` does in `vendor/`. When the packages reach npm, install them by version and delete the tarballs.
