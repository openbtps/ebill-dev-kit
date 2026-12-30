// The copy of eBill's code carries no reference to eBill's internals (scripts/internal.ts, the one list), and cleaning it
// again changes nothing: scripts/clean.ts is deterministic, and the copy is its output.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { cleanSource, cleanText } from "../scripts/clean.ts";
import { INTERNAL } from "../scripts/internal.ts";

const root = new URL("../src/", import.meta.url).pathname;
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? files(join(dir, name)) : [join(dir, name)]));

test("no file of the copy names eBill's internals", () => {
  const found: string[] = [];
  for (const file of files(root)) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, index) => {
        if (INTERNAL.some((pattern) => pattern.test(line))) found.push(`${relative(root, file)}:${String(index + 1)}: ${line.trim()}`);
      });
  }
  assert.deepEqual(found, []);
});

test("cleaning the copy again changes nothing", () => {
  for (const file of files(root).filter((name) => name.endsWith(".ts"))) {
    const source = readFileSync(file, "utf8");
    assert.equal(cleanSource(source), source, relative(root, file));
  }
});

test("a reference is taken out of a comment and the rest of it kept; code is never touched", () => {
  assert.equal(cleanText("The checks (Confluence 123, section 8.1): what runs."), "The checks: what runs.");
  assert.equal(cleanText("Limits (founder, 2026-12-29: at most 2 MB) hold."), "Limits (at most 2 MB) hold.");
  assert.equal(cleanText("Glyphs (slice 2; founder, 2026-12-29), cut."), "Glyphs, cut.");
  assert.equal(cleanText("Its JSON (eBill's: founder, 2026-12-29, at most 2 MB) holds."), "Its JSON (eBill's: at most 2 MB) holds.");
  assert.equal(cleanText("Its bytes are eBill's (section 10: a logo is shown small), stricter."), "Its bytes are eBill's (a logo is shown small), stricter.");
  assert.equal(cleanText("EBA-222: an invoice's money (devices C3; moved from web/src/x.ts, which re-exports it)."), "An invoice's money.");
  assert.equal(cleanText('EBA-1 slice 8 (section 8.2: "every choice it offers"): each one, compiled.'), "Every choice it offers: each one, compiled.");
  assert.equal(cleanText("Exported as `@ebill-sass/domain-templates/customise`."), "Exported as `@ebilladdress/templates/customise`.");
  assert.equal(cleanSource("// Reads well (Confluence 123, section\n// 9.1). Never refused.\n"), "// Reads well. Never refused.\n");
  const code = 'const url = "see Confluence 123"; // (EBA-595, Confluence 123)\n';
  assert.equal(cleanSource(code), 'const url = "see Confluence 123";\n');
});
