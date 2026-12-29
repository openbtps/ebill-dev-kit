// validate's template checks are eBill's own (@ebilladdress/templates), in eBill's words: the static checks, and the stress
// checks by eBill's engine with eBill's samples. A design too long for a BoundView is a warning, never a refusal.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { checkTemplate, type Template } from "@ebilladdress/templates";
import { lengthWarnings, linesThatFit, stressAll, stressFailures } from "./stress.ts";
import { fullSample, samplesFor } from "./sample-data.ts";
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

test("the starter passes eBill's static checks and its engine with every invoice sample and stress document", async () => {
  const template = await starter();
  assert.deepEqual(checkTemplate(template), []);
  const stressed = stressAll(template);
  assert.deepEqual(
    stressed.map(({ sample }) => sample.id),
    samplesFor("invoice").map((sample) => sample.id),
    "only the kinds it covers",
  );
  assert.deepEqual(stressFailures(stressed), []);
  assert.deepEqual(lengthWarnings(template, stressed), []);
});

test("a fact eBill's engine finds unreadable is a stress failure, at its node, with every sample it is found with", async () => {
  const template = await starter();
  template.theme.colours.ink = "#f4f6f9";
  const failures = stressFailures(stressAll(template));
  assert.ok(failures.length > 0);
  const contrast = failures.find((failure) => failure.reason.includes("contrast") && failure.reason.includes("(not-hidden;"));
  assert.ok(contrast, JSON.stringify(failures.slice(0, 3)));
  assert.match(contrast.path, /^layouts\.invoice/);
  assert.match(contrast.reason, /"invoice\/full", "invoice\/line-discounts"/);
});

test("too long for a BoundView is a warning, never a failure, saying at about how many line items it stops fitting", async () => {
  const template = await starter();
  const lines = JSON.stringify(template.layouts?.invoice).replace('"padding":8', '"padding":[150,8,150,8]');
  template.layouts = { invoice: JSON.parse(lines) as NonNullable<Template["layouts"]>["invoice"] };
  const stressed = stressAll(template);
  assert.deepEqual(
    stressFailures(stressed).filter((failure) => failure.reason.includes("too-long")),
    [],
  );
  const fit = linesThatFit(template, samplesFor("invoice").find((sample) => sample.id === "invoice/sixty-lines") ?? fullSample("invoice"));
  assert.ok(fit !== undefined && fit > 10 && fit < 60, String(fit));
  const [warning] = lengthWarnings(template, stressed);
  assert.match(
    warning ?? "",
    /^Warning: with the sample "invoice\/sixty-lines", an invoice in this design is too long for a BoundView: .* It stops fitting at about \d+ line items\. Such a document is sent without its picture/,
  );
  assert.match(warning ?? "", new RegExp(`about ${String(fit + 1)} line items`));
});
