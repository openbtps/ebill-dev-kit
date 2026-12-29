// The SHA-256 of src/ and font-pins.json as sync.sh copied them: each file's path and bytes, in path order. UPSTREAM.json
// records it, and test/upstream.test.ts holds src/ to it, so the copy of eBill's code is never changed by hand.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? files(join(dir, name)) : [join(dir, name)]));

/** The hash of the package at `root`. */
export function treeHash(root: string): string {
  const hash = createHash("sha256");
  const paths = [...files(join(root, "src")), join(root, "font-pins.json")].map((file) => relative(root, file).split(sep).join("/")).sort();
  for (const path of paths)
    hash
      .update(`${path}\0`)
      .update(readFileSync(join(root, path)))
      .update("\0");
  return hash.digest("hex");
}

if (import.meta.url === `file://${process.argv[1] ?? ""}`) console.log(treeHash(process.argv[2] ?? "."));
