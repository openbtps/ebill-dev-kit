#!/usr/bin/env bash
# Copies eBill's template format (ebill-sass packages/domain/templates, EBA-595) into this package, unchanged, so that the
# CLI checks, compiles and draws a template with eBill's own code: what passes here passes at push.
#
#   packages/templates/scripts/sync.sh <ebill-sass checkout> [git ref, default feature/slice-eba-595]
#
# What it copies, from the ref (never the checkout's working tree):
# - packages/domain/templates/src, less its tests (*.test.ts), its test fixtures (testing/) and eBill's built-in "As sent"
#   template (builtin/), which the dev kit does not use;
# - scripts/font-pins.json, the SHA-256 of every catalogue font file at the pinned google/fonts commit;
# - from packages/domain/documents/src, the four files the engine imports (typed-money, typed-tax, currency, money), into
#   src/documents/, with the engine's imports of them pointed there. Nothing else is changed.
# It records the commit, and the hash of the cleaned copy, in UPSTREAM.json. Review the diff as you would eBill's: it is
# eBill's code.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
repo="${1:?usage: sync.sh <ebill-sass checkout> [git ref]}"
ref="${2:-feature/slice-eba-595}"
commit="$(git -C "$repo" rev-parse --verify "$ref^{commit}")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

git -C "$repo" archive "$commit" packages/domain/templates/src packages/domain/templates/scripts/font-pins.json \
  packages/domain/documents/src/typed-money.ts packages/domain/documents/src/typed-tax.ts \
  packages/domain/documents/src/currency.ts packages/domain/documents/src/money.ts | tar -x -C "$work"

rm -rf "$here/src"
cp -R "$work/packages/domain/templates/src" "$here/src"
find "$here/src" -name '*.test.ts' -delete
rm -rf "$here/src/testing" "$here/src/builtin"
mkdir -p "$here/src/documents"
cp "$work"/packages/domain/documents/src/{typed-money,typed-tax,currency,money}.ts "$here/src/documents/"
cp "$work/packages/domain/templates/scripts/font-pins.json" "$here/font-pins.json"

# The engine's imports of eBill's documents package, pointed at the copies beside it.
node --input-type=module - "$here/src" <<'JS'
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
const root = process.argv[2];
const files = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? files(join(dir, name)) : [join(dir, name)]));
for (const file of files(root).filter((file) => file.endsWith(".ts"))) {
  const text = readFileSync(file, "utf8");
  const next = text.replace(/"@ebill-sass\/domain-documents\/(typed-money|typed-tax)"/g, (_, name) => {
    const path = relative(dirname(file), join(root, "documents", `${name}.ts`));
    return JSON.stringify(path.startsWith(".") ? path : `./${path}`);
  });
  if (/(from|import\()\s*"@ebill-sass\//.test(next)) throw new Error(`${relative(root, file)} imports another eBill package: copy it too, or stop`);
  if (next !== text) writeFileSync(file, next);
}
JS

# References to eBill's internals taken out of the comments (scripts/clean.ts); code is never touched.
node "$here/scripts/clean.ts" "$here/src"

cat > "$here/UPSTREAM.json" <<JSON
{
  "_source": "Copied by scripts/sync.sh from openbtps/ebill-sass; never edit src/ by hand.",
  "repository": "openbtps/ebill-sass",
  "commit": "$commit",
  "tree": "$(node "$here/scripts/tree-hash.ts" "$here")"
}
JSON
echo "sync: packages/templates is ebill-sass $commit ($ref)"
