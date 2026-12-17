#!/usr/bin/env bash
# Packs @ebilladdress/app-sdk and @ebilladdress/cli into <out> (default: release/) as tarballs, writes SHA256SUMS beside them, and
# proves they work: both are installed together into an empty project, the `ebill` command runs, and `ebill app init` + `validate`
# make a clean app. Until the packages are on npm, a GitHub release attaches these (docs/docs/publish/releases.md).
#
#   scripts/release-pack.sh [--version x.y.z] [out]
#
# --version: refuse unless both packages are at exactly that version (the release workflow passes the tag's).
set -euo pipefail
cd "$(dirname "$0")/.."

want=""
if [ "${1:-}" = "--version" ]; then want="${2:?--version needs x.y.z}"; shift 2; fi
out="$(mkdir -p "${1:-release}" && cd "${1:-release}" && pwd)"
rm -f "$out"/*.tgz "$out"/SHA256SUMS

version_of() { node -p "require('./packages/$1/package.json').version"; }
for package in app-sdk cli; do
  have="$(version_of "$package")"
  if [ -n "$want" ] && [ "$have" != "$want" ]; then
    echo "release-pack: packages/$package is at $have, not $want: change it, or tag again." >&2
    exit 1
  fi
done

# `pnpm pack` builds (prepack) and turns `workspace:^` into the real version, which `npm pack` would not.
for package in app-sdk cli; do (cd "packages/$package" && pnpm pack --pack-destination "$out" >/dev/null); done
(cd "$out" && if command -v sha256sum >/dev/null; then sha256sum ./*.tgz; else shasum -a 256 ./*.tgz; fi | sed 's# \./# #' > SHA256SUMS)
echo "release-pack: made"; cat "$out/SHA256SUMS"

# A clean project: the two tarballs together (the CLI needs the SDK beside it until the SDK is on npm).
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
(
  cd "$work"
  npm init -y >/dev/null
  npm install --no-audit --no-fund --ignore-scripts "$out"/ebilladdress-app-sdk-*.tgz "$out"/ebilladdress-cli-*.tgz >/dev/null
  ./node_modules/.bin/ebill --version
  ./node_modules/.bin/ebill app init smoke >/dev/null
  ./node_modules/.bin/ebill app validate smoke >/dev/null
  node --input-type=module -e 'import("@ebilladdress/app-sdk").then((m) => { if (typeof m.verifyWebhook !== "function") process.exit(1); })'
)
echo "release-pack: both tarballs install and run in a clean project"
