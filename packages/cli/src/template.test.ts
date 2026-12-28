import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { initApp } from "./init.ts";
import { validateApp, validateAppManifest } from "./manifest.ts";
import { TEMPLATE_FILE, contrast, validateTemplate } from "./template.ts";

type Doc = Record<string, unknown>;

async function starter(): Promise<Doc> {
  const source = await readFile(new URL(`../templates/${TEMPLATE_FILE}`, import.meta.url), "utf8");
  return JSON.parse(source.replaceAll("{{name}}", "Kauri Studio")) as Doc;
}

const said = (raw: unknown): string[] => validateTemplate(raw).map((failure) => `${failure.check} ${failure.path}`);
const at = (doc: Doc, key: string): Doc => doc[key] as Doc;

test("the init template is clean", async () => {
  assert.deepEqual(said(await starter()), []);
});

// The same cases as eBill's own checks, at the same paths, so a push is told what validate said.
const CASES: [string, (doc: Doc) => void, string[]][] = [
  ["a later format", (d) => (d.format = 3), ["allowed-value template.json:format"]],
  ["an unknown key", (d) => (d.script = "alert(1)"), ["unknown-key template.json"]],
  ["a font not on eBill's list", (d) => (at(d, "page").font = "Comic Sans"), ["allowed-value template.json:page.font"]],
  ["a colour that is a url", (d) => (at(d, "page").background = "url(https://x.test/a.png)"), ["template-value template.json:page.background"]],
  ["a kind that is not one", (d) => (d.kinds = ["statement"]), ["allowed-value template.json:kinds[0]"]],
  [
    "a section with signed fields left out",
    (d) => (d.sections = ["header", "parties", "details", "lines", "totals", "notes"]),
    ["section-required template.json:sections"],
  ],
  ["terms shown with none given", (d) => delete at(d, "text").terms, ["section-text template.json:text.terms"]],
  ["a label that is markup", (d) => (at(d, "labels").title = "<b>Invoice</b>"), ["template-value template.json:labels.title"]],
  ["a label for a field that is not one", (d) => (at(d, "labels").amount = "999"), ["unknown-key template.json:labels"]],
  ["text that cannot be read", (d) => (at(d, "page").text = "#eeeeee"), ["contrast template.json:page.text"]],
  ["a logo of the developer's", (d) => (at(d, "logo").url = "https://dev.test/logo.png"), ["unknown-key template.json:logo"]],
  ["text that reads backwards", (d) => (at(d, "text").footer = "Kauri ‮oiduts"), ["template-value template.json:text.footer"]],
  ["bank details in the terms", (d) => (at(d, "text").terms = "Pay to BSB 062-000 account 1234 5678"), ["template-value template.json:text.terms"]],
  ["a web address in the footer", (d) => (at(d, "text").footer = "Pay at www.pay.test"), ["template-value template.json:text.footer"]],
  ["a BTPS address in the terms", (d) => (at(d, "text").terms = "Send to pay$kauri.test"), ["template-value template.json:text.terms"]],
];

for (const [name, change, expected] of CASES) {
  test(`refused: ${name}`, async () => {
    const doc = await starter();
    change(doc);
    assert.deepEqual(said(doc), expected);
  });
}

test("contrast is WCAG's", () => {
  assert.equal(contrast("#000000", "#ffffff").toFixed(0), "21");
});

test("init --template makes a template app that validates, and a template.json beside an integration is told", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ebill-template-"));
  try {
    const made = await initApp(join(dir, "kauri"), { template: true, format: 1 });
    assert.deepEqual(made.files, ["ebill.app.toml", "listing.toml", "template.json", "README.md"]);
    assert.deepEqual(await validateApp(made.dir), []);
    await rm(join(made.dir, TEMPLATE_FILE));
    assert.deepEqual(
      (await validateApp(made.dir)).map((failure) => `${failure.check} ${failure.path}`),
      ["file-missing template.json"],
    );
    const integration = await initApp(join(dir, "acme"));
    await writeFile(join(integration.dir, TEMPLATE_FILE), JSON.stringify(await starter()));
    assert.deepEqual(
      (await validateApp(integration.dir)).map((failure) => failure.check),
      ["template-kind"],
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a template asks for nothing: scopes, webhooks or browser sync are refused, as eBill refuses them", () => {
  const manifest = {
    app: { client_id: "app_000000000000000000000000", handle: "kauri", kind: "template", version: "1.0.0" },
    auth: { redirect_urls: ["https://example.com/auth/callback"] },
    access: { scopes: ["documents:read"] },
    webhooks: { api_version: "2026-12", url: "https://example.com/webhooks", topics: ["app.uninstalled"] },
    pricing: { model: "free" },
  };
  assert.deepEqual(
    validateAppManifest(manifest).map((failure) => `${failure.check} ${failure.path}`),
    ["template-access ebill.app.toml:access.scopes", "template-access ebill.app.toml:webhooks.url", "template-access ebill.app.toml:webhooks.topics"],
  );
  assert.deepEqual(validateAppManifest({ ...manifest, access: { scopes: [] }, webhooks: undefined }), []);
});

test("EBA-614: an integration may be sold by subscription; a template may not, as eBill refuses it", () => {
  const manifest = {
    app: { client_id: "app_000000000000000000000000", handle: "kauri", kind: "template", version: "1.0.0" },
    auth: { redirect_urls: ["https://example.com/auth/callback"] },
    access: { scopes: [] },
    pricing: { model: "subscription" },
  };
  assert.deepEqual(
    validateAppManifest(manifest).map((failure) => `${failure.check} ${failure.path}`),
    ["template-pricing ebill.app.toml:pricing.model"],
  );
  assert.deepEqual(validateAppManifest({ ...manifest, app: { ...manifest.app, kind: "integration" } }), []);
  assert.deepEqual(validateAppManifest({ ...manifest, pricing: { model: "one_time" } }), []);
});

// Format 2 (BTPS 1.2), as eBill's own checks have it: the same cases, at the same paths, with the same reasons.
const PAGE = { font: "geist", size: "normal", density: "comfortable", background: "#ffffff", text: "#1f2933", muted: "#52606d", accent: "#0b6e4f" };
const PAYSLIP: Doc = {
  format: 2,
  kinds: ["payslip"],
  page: PAGE,
  logo: { position: "top-left", size: "small" },
  sections: ["header", "parties", "period", "earnings", "deductions", "contributions", "leave", "totals", "footer"],
  labels: { title: "Pay advice", net: "Take-home pay" },
  lines: { style: "plain", header: "accent" },
  totals: { style: "boxed" },
  text: { footer: "Kauri Studio" },
};
const LETTER: Doc = {
  format: 2,
  kinds: ["letter", "agreement"],
  page: PAGE,
  logo: { position: "top-right", size: "medium" },
  letterhead: { fields: ["name", "address", "email", "phone", "identifiers"], align: "start" },
  footer: { signOff: "Yours sincerely,", signature: { slots: ["signature.drawn", "signature.name", "signature.title"], align: "start" } },
};

test("format 2: an invoice's is format 1's but for its number; a payslip's and a letter's are clean", async () => {
  assert.deepEqual(said({ ...(await starter()), format: 2 }), []);
  assert.deepEqual(said(PAYSLIP), []);
  assert.deepEqual(said(LETTER), []);
  assert.deepEqual(said({ ...LETTER, kinds: ["agreement"] }), []);
});

const FORMAT_2_CASES: [string, Doc, string[]][] = [
  ["a payslip's in format 1", { ...PAYSLIP, format: 1 }, ["allowed-value template.json:format"]],
  [
    "a payslip's with a section of signed fields left out",
    { ...PAYSLIP, sections: ["header", "parties", "period", "earnings", "totals"] },
    ["section-required template.json:sections"],
  ],
  ["a payslip's label that is an invoice's", { ...PAYSLIP, labels: { amountDue: "Due" } }, ["unknown-key template.json:labels"]],
  ["a payslip and an invoice in one", { ...PAYSLIP, kinds: ["payslip", "invoice"] }, ["template-value template.json:kinds"]],
  ["a letter's that styles the body", { ...LETTER, sections: ["body"] }, ["unknown-key template.json"]],
  [
    "a letter's letterhead leaving a field out",
    { ...LETTER, letterhead: { fields: ["name", "address"], align: "start" } },
    ["template-value template.json:letterhead.fields"],
  ],
  [
    "a letter's letterhead naming a field twice",
    { ...LETTER, letterhead: { fields: ["name", "name", "email", "phone", "identifiers"], align: "start" } },
    ["item-once template.json:letterhead.fields[1]"],
  ],
  ["a letter's sign-off with a phone number", { ...LETTER, footer: { signOff: "Call 02 9999 0000" } }, ["template-value template.json:footer.signOff"]],
  [
    "a signature slot that is not one",
    { ...LETTER, footer: { signature: { slots: ["signature.stamp"], align: "start" } } },
    ["allowed-value template.json:footer.signature.slots[0]"],
  ],
  ["a letter's whose text cannot be read", { ...LETTER, page: { ...PAGE, text: "#eeeeee" } }, ["contrast template.json:page.text"]],
];

for (const [name, doc, expected] of FORMAT_2_CASES) {
  test(`format 2, refused: ${name}`, () => {
    assert.deepEqual(said(doc), expected);
  });
}

test("init --template --format 2 and --kind start a template of that kind that validates; what cannot be is refused, and nothing written", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ebill-template-"));
  try {
    const kinds: [Parameters<typeof initApp>[1], string, string[]][] = [
      [{ template: true, format: 2 }, "invoice", ["invoice", "receipt"]],
      [{ template: true, kind: "payslip" }, "payslip", ["payslip"]],
      [{ template: true, kind: "letter", format: 2 }, "letter", ["letter", "agreement"]],
    ];
    for (const [options, name, drawn] of kinds) {
      const made = await initApp(join(dir, name), options);
      const written = JSON.parse(await readFile(join(made.dir, TEMPLATE_FILE), "utf8")) as Doc;
      assert.equal(written.format, 2, name);
      assert.deepEqual(written.kinds, drawn);
      assert.deepEqual(await validateApp(made.dir), [], name);
    }
    const first = await initApp(join(dir, "plain"), { template: true, kind: "invoice" });
    assert.deepEqual(
      (JSON.parse(await readFile(join(first.dir, TEMPLATE_FILE), "utf8")) as Doc).kinds,
      ["invoice", "receipt"],
      "format 1 is an early invoice's default",
    );
    for (const options of [
      { template: true, kind: "payslip", format: 1 },
      { template: true, format: 3 },
      { template: true, kind: "memo" },
      { format: 2 },
      { kind: "letter" },
    ]) {
      await assert.rejects(initApp(join(dir, "refused"), options), TypeError);
    }
    await assert.rejects(readFile(join(dir, "refused", TEMPLATE_FILE)), { code: "ENOENT" });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
