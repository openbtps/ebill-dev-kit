// src/ is eBill's code, copied by scripts/sync.sh: this holds it to what was copied, so that it is never changed here by
// hand and what passes in the dev kit is what eBill runs at push.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { treeHash } from "../scripts/tree-hash.ts";

const root = new URL("..", import.meta.url).pathname;

test("src/ is exactly what sync.sh copied from eBill", () => {
  const upstream = JSON.parse(readFileSync(new URL("../UPSTREAM.json", import.meta.url), "utf8")) as { commit: string; tree: string };
  assert.match(upstream.commit, /^[0-9a-f]{40}$/);
  assert.equal(treeHash(root), upstream.tree, "src/ was changed by hand: run scripts/sync.sh instead");
});
