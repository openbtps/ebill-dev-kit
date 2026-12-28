// The template format's static checks, against the starter's compiled template.json: each rule of the spec's section 8.1
// refused by its check name, at its path. And the parts they stand on: the samples, and how values are written.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { REQUIRED_FACTS, KINDS } from "./facts.ts";
import { samplesOf } from "./samples.ts";
import type { Template } from "./schema.ts";
import { validateTemplateFormat, wordsProblem } from "./validate.ts";
import { written, writings } from "./writing.ts";
import { describeSample } from "./describe.ts";

async function starter(): Promise<Template> {
  return JSON.parse(await readFile(new URL("../../templates/template-format/template.json", import.meta.url), "utf8")) as Template;
}
const said = (template: unknown): string[] => validateTemplateFormat(template).map((failure) => `${failure.check} ${failure.path}`);

test("the starter's compiled template passes every static check", async () => {
  assert.deepEqual(said(await starter()), []);
});

const CASES: [string, (template: Template) => void, string[]][] = [
  ["an unknown key", (t) => Object.assign(t, { script: "x" }), ["template-schema template.json"]],
  ["a format eBill does not know", (t) => Object.assign(t, { format: 3 }), ["template-schema template.json:format"]],
  ["a status word", (t) => (t.words.total = "Paid in full"), ["template-words template.json:words.total"]],
  ["an amount", (t) => (t.words.total = "Total $40"), ["template-words template.json:words.total"]],
  ["a date", (t) => (t.words.total = "Due 3 March"), ["template-words template.json:words.total"]],
  ["an account number", (t) => (t.words.total = "BSB 062 000"), ["template-words template.json:words.total"]],
  ["a web address", (t) => (t.words.total = "Pay at www.pay.example"), ["template-words template.json:words.total"]],
  ["a placeholder eBill does not fill", (t) => (t.words.total = "{amount}"), ["template-words template.json:words.total"]],
  ["a face not in the catalogue", (t) => (t.theme.faces["geist-400"] = "comic-sans/400"), ["template-fonts template.json:theme.faces.geist-400"]],
  [
    "more than 7 faces",
    (t) => Object.assign(t.theme.faces, { a: "geist/100", b: "geist/200", c: "geist/300", d: "geist/800" }),
    ["template-fonts template.json:theme.faces"],
  ],
  [
    "a required fact hidden under a condition",
    (t) => {
      const layout = t.layouts.invoice;
      if (layout?.type === "frame") layout.children = layout.children.map((child) => ({ ...child, when: ["page:first"] }));
    },
    ["invoice.number", "invoice.total", "invoice.tax", "invoice.notes", "invoice.due", "lines.description", "lines.amount"].map(
      () => "template-required-facts template.json:layouts.invoice",
    ),
  ],
  [
    "a fact inside a placed node",
    (t) => {
      const layout = t.layouts.invoice;
      if (layout?.type === "frame") layout.children.push({ type: "field", fact: "invoice.number", style: "text-1", place: { to: "page", top: 0 } });
    },
    ["template-placed-facts template.json:layouts.invoice.children[23]"],
  ],
  [
    "a gradient of 9 stops",
    (t) => (t.page.fill = { linear: { angle: 0, stops: Array.from({ length: 9 }, () => ({ colour: "#ffffff" })) } }),
    ["template-limits template.json:page.fill"],
  ],
];

for (const [name, change, expected] of CASES) {
  test(`refused: ${name}`, async () => {
    const template = await starter();
    change(template);
    const got = said(template);
    // The placed fact's index is wherever the starter's layout ends: compare its check and the path's start.
    assert.deepEqual(
      got.map((one) => one.replace(/children\[\d+\]$/, "children[n]")),
      expected.map((one) => one.replace(/children\[\d+\]$/, "children[n]")),
    );
  });
}

test("words: plain words pass, whole words only, so Signature is not signed", () => {
  for (const ok of ["Tax invoice", "Signature", "Thank you for your business.", "Page {page} of {pages}", "Bill to", "Copywriting"])
    assert.equal(wordsProblem(ok), undefined, ok);
  for (const bad of ["COPY", "Verified sender", "Sent via BTPS", "pay$example", "a@b.example", "<b>x</b>", "Total 1,200.00", "2026-12-17"])
    assert.ok(wordsProblem(bad), bad);
});

test("values are written as BTPS writes them: money's groupings, every date pattern", () => {
  assert.equal(written({ money: 388658, currency: "AUD" }, { money: { group: " ", decimal: ",", suffix: " AUD" } }), "3 886,58 AUD");
  assert.equal(written({ money: -1950, currency: "AUD" }, { money: { group: ",", decimal: ".", prefix: "$" } }), "-$19.50");
  assert.equal(written({ money: 5000, currency: "JPY" }), "5,000");
  assert.deepEqual(
    writings({ date: "2026-12-17" }).map((one) => one.text),
    ["17 December 2026", "December 17, 2026", "17 Dec 2026", "Dec 17, 2026", "17/12/2026", "12/17/2026", "17.12.2026", "17-12-2026", "2026-12-17"],
  );
});

test("every kind has a full sample, its variants and stress documents; each full sample holds every required fact", () => {
  for (const kind of KINDS) {
    const samples = samplesOf(kind);
    assert.deepEqual([...new Set(samples.map((one) => one.group))], ["full", "variant", "stress"], kind);
    const [full] = samples;
    assert.ok(full);
    for (const fact of REQUIRED_FACTS[kind]) {
      const [list = "", key = ""] = fact.split(".");
      const has = fact.startsWith("slot:")
        ? full.document.slots[fact.slice(5) as "body"] !== undefined
        : list in full.document.lists
          ? (full.document.lists[list as "lines"] ?? []).every((item) => key in item)
          : fact in full.document.facts;
      assert.ok(has, `${kind}: ${fact}`);
    }
    assert.match(describeSample(kind), /Type these values/);
  }
});

test("a sample's totals add up from its lines, in whole minor units", () => {
  const [full] = samplesOf("invoice");
  const facts = full?.document.facts ?? {};
  const money = (name: string): number => (facts[name] as { money: number }).money;
  const lines = (full?.document.lists.lines ?? []).reduce((sum, line) => sum + (line.amount as { money: number }).money, 0);
  assert.equal(money("invoice.subtotal"), lines);
  assert.equal(money("invoice.total"), money("invoice.subtotal") - money("invoice.discount") + money("invoice.tax"));
});
