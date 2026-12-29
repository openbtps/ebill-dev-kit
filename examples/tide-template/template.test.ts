// tide-template, checked as `ebill app validate` checks it: its files and eBill's static checks; eBill's engine compiling
// every kind it draws with every sample and stress document, checked as at push; and, in a real browser, that
// template.json is exactly what design/ compiles to.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { templateChecks, validateApp } from "@ebilladdress/cli";

const dir = fileURLToPath(new URL(".", import.meta.url));

test("its manifest, listing and template.json pass every static check", async () => {
  assert.deepEqual(await validateApp(dir), []);
});

test("template.json is its design compiled, and every kind passes the stress checks with no warning", async () => {
  assert.deepEqual(await templateChecks(dir), { failures: [], notes: [] });
});
