// tide-template, checked as `ebill app validate` checks it: its files, then in a real browser, that template.json is
// exactly what design/ compiles to and that every kind it draws passes the stress checks with every sample.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { browserChecks, validateApp } from "@ebilladdress/cli";

const dir = fileURLToPath(new URL(".", import.meta.url));

test("its manifest, listing and template.json pass every static check", async () => {
  assert.deepEqual(await validateApp(dir), []);
});

test("template.json is its design compiled, and passes the stress checks", async () => {
  const { failures } = await browserChecks(dir);
  assert.deepEqual(failures, []);
});
