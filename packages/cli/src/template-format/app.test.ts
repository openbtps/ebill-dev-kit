// A template from init to the JSON that is pushed, through the CLI, in a real browser: init writes a design and the
// template.json it compiles to; compile, preview and validate read the design; a design that cannot be carried, or a
// fact that cannot be read, is told.
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { EXIT, run } from "../cli.ts";
import { validateApp } from "../manifest.ts";

let root: string;

before(async () => {
  root = await mkdtemp(join(tmpdir(), "ebill-template-format-"));
});

after(async () => {
  await rm(root, { recursive: true, force: true });
});

async function ebill(cwd: string, ...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const code = await run(argv, {
    stdout: (text) => (out += text),
    stderr: (text) => (err += text),
    cwd,
    env: { ...process.env, EBILL_API_URL: undefined, EBILL_TOKEN: undefined },
    configDir: join(root, ".config"),
  });
  return { code, out, err };
}

test("init --template writes a design and its compiled template.json, which passes every check, the browser's too", async () => {
  const init = await ebill(root, "app", "init", "kauri", "--template");
  assert.equal(init.code, EXIT.ok, init.err);
  const dir = join(root, "kauri");
  assert.deepEqual((await readdir(join(dir, "design"))).sort(), [
    "fonts",
    "invoice.html",
    "sample-logo.png",
    "sample-signature.svg",
    "template.css",
    "template.toml",
  ]);
  assert.deepEqual(await validateApp(dir), []);
  const validate = await ebill(dir, "app", "validate");
  assert.equal(validate.code, EXIT.ok, validate.err);
  // The starter's template.json is exactly what its design compiles to (else: pnpm --filter @ebilladdress/cli starter).
  const before = await readFile(join(dir, "template.json"), "utf8");
  assert.equal((await ebill(dir, "app", "compile")).code, EXIT.ok);
  assert.equal(await readFile(join(dir, "template.json"), "utf8"), before);
  const html = await readFile(join(dir, "design", "invoice.html"), "utf8");
  assert.doesNotMatch(html, /data-|ebill-|\{\{/, "the design carries no eBill attribute or marker");
});

test("preview writes the design beside the compiled template, for every sample and stress document", async () => {
  await ebill(root, "app", "init", "preview", "--template");
  const dir = join(root, "preview");
  const result = await ebill(dir, "app", "preview");
  assert.equal(result.code, EXIT.ok, result.err);
  assert.match(result.out, /^Preview: .*\.ebill-preview\/index\.html\n$/);
  const files = await readdir(join(dir, ".ebill-preview"));
  for (const file of ["index.html", "invoice-design.png", "invoice-full.png", "invoice-no-due-date.png", "invoice-sixty-lines.png", "invoice-long-names.png"])
    assert.ok(files.includes(file), file);
  assert.match(await readFile(join(dir, ".ebill-preview", "index.html"), "utf8"), /drawn by BTPS's viewer/);
});

test("compile refuses a design it cannot carry, names the element, property and rule, and leaves template.json as it was", async () => {
  await ebill(root, "app", "init", "shadow", "--template");
  const dir = join(root, "shadow");
  const css = join(dir, "design", "template.css");
  await writeFile(css, `${await readFile(css, "utf8")}\n.notes { box-shadow: 0 1px 2px #0000001a; }\n`);
  const before = await readFile(join(dir, "template.json"), "utf8");
  const result = await ebill(dir, "app", "compile");
  assert.equal(result.code, EXIT.failed);
  assert.match(result.err, /design\/invoice\.html\n {2}section\.notes {2}\(box-shadow, set by `\.notes` in template\.css\)\n {4}shadows are not carried/);
  assert.match(result.err, /template\.json was not written/);
  assert.equal(await readFile(join(dir, "template.json"), "utf8"), before);
  const validate = await ebill(dir, "app", "validate");
  assert.equal(validate.code, EXIT.failed);
  assert.match(validate.err, /design\/invoice\.html {2}\(template-design\)/);
});

test("validate's stress checks find a fact that cannot be read, and a template.json that is not the design's", async () => {
  await ebill(root, "app", "init", "dark", "--template");
  const dir = join(root, "dark");
  const css = join(dir, "design", "template.css");
  await writeFile(css, `${await readFile(css, "utf8")}\n.band .number { color: #1f5a90; }\n`);
  const stale = await ebill(dir, "app", "validate");
  assert.match(stale.err, /template\.json {2}\(template-compiled\)/);
  assert.equal((await ebill(dir, "app", "compile")).code, EXIT.ok);
  const result = await ebill(dir, "app", "validate");
  assert.equal(result.code, EXIT.failed);
  // eBill's engine and the receiver's checks, as at push: the number on the band cannot be read, with every sample.
  assert.match(
    result.err,
    /layouts\.invoice\.children\[0\]\S* {2}\(template-stress\)\n {4}.*contrast.*\(with the sample "Every field, four lines", invoice\/full\)/,
  );
});

test("samples lists a kind's values; an unknown kind or sample is refused", async () => {
  const listed = await ebill(root, "app", "samples", "payslip");
  assert.equal(listed.code, EXIT.ok);
  assert.match(listed.out, /payslip\.net +A\$2,886\.23 {2}\(or "2,886\.23 AUD" with its currency's code, "2,886\.23" as a plain number\)/);
  assert.equal((await ebill(root, "app", "samples", "memo")).code, EXIT.failed);
  assert.equal((await ebill(root, "app", "samples", "invoice", "--sample", "none")).code, EXIT.failed);
});
