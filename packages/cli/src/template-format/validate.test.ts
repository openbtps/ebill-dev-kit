// validate's template checks are eBill's own (@ebilladdress/templates), in eBill's words: the static checks, and eBill's
// push job's stress suite with eBill's samples. A design too long for a BoundView is a warning, never a refusal.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { checkTemplate, type Template } from "@ebilladdress/templates";
import { stressCheck } from "@ebilladdress/templates/stress";
import { stressAll, templateStress } from "./stress.ts";
import { samplesFor } from "./sample-data.ts";
import { CHECK_NAMES, validateTemplateFormat } from "./validate.ts";

const starter = async (): Promise<Template> =>
  JSON.parse(await readFile(new URL("../../templates/template-format/template.json", import.meta.url), "utf8")) as Template;

test("the static checks are eBill's, each named template-<check>, in eBill's words", () => {
  const raw = { format: 1, theme: {}, words: { paid: "Paid" }, page: { size: "a4", margin: 0 }, extra: true };
  assert.deepEqual(
    validateTemplateFormat(raw),
    checkTemplate(raw).map((failure) => ({ check: CHECK_NAMES[failure.check], path: failure.path, reason: failure.reason })),
  );
  assert.ok(validateTemplateFormat(raw).some((failure) => failure.check === "template-schema" && failure.reason === "unknown key: extra"));
});

test("the starter passes eBill's push suite with every invoice sample and stress document; its one warning is length", async () => {
  const template = await starter();
  assert.deepEqual(checkTemplate(template), []);
  assert.deepEqual(
    stressAll(template).map(({ sample }) => sample.id),
    samplesFor("invoice").map((sample) => sample.id),
    "only the kinds it covers",
  );
  const { failures, warnings } = templateStress(template);
  assert.deepEqual(failures, []);
  // eBill's suite compiles a deliberately long invoice: any design stops fitting somewhere.
  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? "", /An invoice stops fitting this design at about \d+ line items/);
});

test("a fact eBill's engine finds unreadable is a stress failure, in template.json at its node, in eBill's own words", async () => {
  const template = await starter();
  template.theme.colours.ink = "#f4f6f9";
  const { failures } = templateStress(template);
  assert.ok(failures.length > 0);
  assert.deepEqual(
    failures,
    stressCheck(template).failures.map((problem) => ({ check: "template-stress", path: `template.json:${problem.path}`, reason: problem.reason })),
  );
  assert.ok(failures.every((failure) => failure.path.startsWith("template.json:layouts.invoice")));
  assert.match(failures[0]?.reason ?? "", /\(with the sample "[^"]+", invoice\/\S+\)$/);
});

test("too long for a BoundView is a warning, never a failure, in eBill's words: at about how many line items", async () => {
  const template = await starter();
  const lines = JSON.stringify(template.layouts?.invoice).replace('"padding":8', '"padding":[150,8,150,8]');
  template.layouts = { invoice: JSON.parse(lines) as NonNullable<Template["layouts"]>["invoice"] };
  const { failures, warnings } = templateStress(template);
  assert.deepEqual(failures, []);
  assert.equal(warnings.length, 1);
  assert.match(
    warnings[0] ?? "",
    /^Warning: template\.json:layouts\.invoice {2}\(too-long\)\n {4}An invoice stops fitting this design at about \d+ line items: .*A longer invoice is sent without this design/,
  );
});
