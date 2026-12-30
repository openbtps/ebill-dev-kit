// BoundView's numbers are read from the BTPS SDK (`BTPS_FIELD_LIMITS.boundView`), never copied (src/limits.ts). eBill
// holds its own copy of the engine to that with a test that is not copied here; this is the same guard on the copy: it
// fails when one of BoundView's numbers is written out in src/, as a number in code or in the words of a message ("at
// most 5,000 pieces of text"), where it would go stale the next time BTPS changes it. Comments are not read.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { BTPS_FIELD_LIMITS } from "@btps/sdk/boundview";
import ts from "typescript";
import { COMPILED, LIMITS } from "../src/limits.ts";
import { LONG_LINES } from "../src/stress.ts";

const SOURCE = fileURLToPath(new URL("../src/", import.meta.url));
const BOUND_VIEW = BTPS_FIELD_LIMITS.boundView;

/**
 * The BoundView limits the guard looks for. The others (fonts, images and stops, 8; and the like) are numbers too
 * ordinary to tell from any other; they are imported all the same.
 */
const GUARDED = [
  "json",
  "pageWidth",
  "pageHeight",
  "elements",
  "textElements",
  "position",
  "path",
  "paths",
  "glyphs",
  "glyphPath",
  "kerning",
  "imageSide",
  "imagePixels",
  "imageData",
] as const;

/** Where a guarded number is written and is not BoundView's, each with why. */
const NOT_BOUND_VIEW: readonly { file: string; value: number; why: string }[] = [
  { file: "limits.ts", value: 1024, why: "bytes in a KiB: the template's 2 MB and the logo's 64 KiB, eBill's own" },
  { file: "path-data.ts", value: 100_000, why: "the largest number a path's data may write before it is scaled, not BoundView's path characters" },
  { file: "limits.ts", value: 2000, why: "terms: characters of words, eBill's, not BoundView's page width" },
  { file: "samples/lines.ts", value: 10_000, why: "basis points in a whole: a discount's share of an amount" },
  { file: "samples/payslips.ts", value: 10_000, why: "a sample's amount, A$100.00 in cents" },
  { file: "samples/parties.ts", value: 2000, why: "a sample's postcode (Harbourside NSW 2000)" },
  { file: "samples/marks.ts", value: 4096, why: "bytes turned to text at a time when the sample logo is made, not kerning pairs" },
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.name.endsWith(".ts") ? [full] : [];
  });
}

/** Every number written in `text`'s code and in its strings' words, comments left out. */
function numbersIn(file: string, text = readFileSync(file, "utf8")): number[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
  const found: number[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isNumericLiteral(node)) found.push(Number(node.text));
    else if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node))
      for (const written of node.text.match(/\d[\d,_]*/g) ?? []) found.push(Number(written.replace(/[,_]/g, "")));
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

test("no BoundView number is written out in src/: each is read from BTPS_FIELD_LIMITS", () => {
  const guarded = new Map(GUARDED.map((key) => [BOUND_VIEW[key], key]));
  const written = sourceFiles(SOURCE).flatMap((file) => {
    const name = path.relative(SOURCE, file).split(path.sep).join("/");
    return numbersIn(file)
      .filter((value) => guarded.has(value) && !NOT_BOUND_VIEW.some((one) => one.file === name && one.value === value))
      .map((value) => `${name}: ${String(value)} (BoundView's ${guarded.get(value) ?? ""})`);
  });
  assert.deepEqual(written, []);
});

test("the guard sees a number in code and in a message's words", () => {
  const source = `const a = 5_000; const b = "at most 10,000 elements"; const c = \`\${a} and 40000\`; // 262,144 in a comment\n`;
  assert.deepEqual(numbersIn("example.ts", source), [5000, 10_000, 40_000]);
});

test("the limits about what a BoundView carries are BoundView's own, and the long bill follows its pieces of text", () => {
  assert.equal(LIMITS.faces, BOUND_VIEW.fonts);
  assert.equal(LIMITS.glyphsPerFace, BOUND_VIEW.glyphs);
  assert.equal(LIMITS.kerning, BOUND_VIEW.kerning);
  assert.equal(LIMITS.glyphPath, BOUND_VIEW.glyphPath);
  assert.equal(LIMITS.images, BOUND_VIEW.images);
  assert.equal(LIMITS.imagePixels, BOUND_VIEW.imagePixels);
  assert.equal(LIMITS.path, BOUND_VIEW.path);
  assert.equal(LIMITS.stops, BOUND_VIEW.stops);
  assert.equal(LIMITS.length, BOUND_VIEW.position);
  assert.deepEqual(
    [COMPILED.pageHeight, COMPILED.elements, COMPILED.textElements, COMPILED.pathCharacters, COMPILED.logoPixels, COMPILED.bytes],
    [BOUND_VIEW.pageHeight, BOUND_VIEW.elements, BOUND_VIEW.textElements, BOUND_VIEW.paths, BOUND_VIEW.imagePixels, BOUND_VIEW.json],
  );
  assert.equal(LONG_LINES, BOUND_VIEW.textElements);
});
