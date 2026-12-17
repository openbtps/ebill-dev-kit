// The two format 2 templates here, checked as `ebill app validate` checks them: each one's manifest, listing and template.json.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { validateApp } from "@ebilladdress/cli";

const folder = (name: string): string => fileURLToPath(new URL(`./${name}/`, import.meta.url));

for (const [name, kinds] of [
  ["payslip", ["payslip"]],
  ["letter", ["letter", "agreement"]],
] as const) {
  test(`${name}: format 2, drawing ${kinds.join(" and ")}, and it passes every check \`ebill app validate\` makes`, async () => {
    const template = JSON.parse(await readFile(new URL(`./${name}/template.json`, import.meta.url), "utf8")) as { format: number; kinds: string[] };
    assert.equal(template.format, 2);
    assert.deepEqual(template.kinds, kinds);
    assert.deepEqual(await validateApp(folder(name)), []);
  });
}
