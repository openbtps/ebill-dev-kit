// An app's settings as blocks (settings.ts): every component type and its options, the refusals that tell a developer
// what to write now (`fields`, `boolean`, an unknown type), a button only to the app's own domain, and the limits. eBill's
// own cases (openbtps/ebill-sass, packages/domain/marketplace/src/settings-components.unit.test.ts) are these.
import assert from "node:assert/strict";
import test from "node:test";
import { validateAppManifest, type Failure } from "./manifest.ts";

type Doc = Record<string, unknown>;

const S = "ebill.app.toml:settings.sections[0]";
const C = `${S}.components[0]`;

/** An app whose one section holds `components`. */
function appWith(components: Doc[], section: Doc = {}): Doc {
  return {
    app: { client_id: "app_000000000000000000000000", handle: "acme-subscriptions", kind: "integration", version: "1.0.0" },
    auth: { redirect_urls: ["https://apps.acme.example/auth/callback", "https://acme.example/cb"] },
    access: { scopes: [] },
    settings: { sections: [{ key: "invoicing", title: "Invoicing", components, ...section }] },
    pricing: { model: "free" },
  };
}

const said = (failures: Failure[]): string[] => failures.map((failure) => `${failure.check} ${failure.path}`);
const one = (component: Doc): string[] => said(validateAppManifest(appWith([component])));

const EVERY_TYPE: Doc[] = [
  { type: "text", key: "account", label: "Account", help: "As your ledger names it", required: true, default: "ap", max_length: 40, placeholder: "e.g. 200" },
  { type: "textarea", key: "footer", label: "Footer", max_length: 500, rows: 6, default: "Thank you.\nPay on time." },
  { type: "number", key: "terms_days", label: "Terms", min: 0, max: 120, default: 14 },
  { type: "number", key: "rate", label: "Rate", step: 0.25, default: 1.25 },
  { type: "switch", key: "receipts", label: "Send receipts", default: true },
  { type: "checkbox", key: "agree", label: "I agree", required: true },
  {
    type: "select",
    key: "bill_account",
    label: "Bills go to",
    default: "ap",
    options: [
      { value: "ap", label: "Accounts payable" },
      { value: "exp", label: "Expenses" },
    ],
  },
  { type: "date", key: "starts", label: "Starts", min: "2026-01-01", max: "2027-12-31", default: "2027-02-28" },
  { type: "email", key: "reply_to", label: "Reply to", default: "billing@acme.example" },
  { type: "url", key: "site", label: "Your site", default: "https://acme.example" },
  { type: "button", label: "Open setup", url: "https://apps.acme.example/setup", style: "primary" },
  { type: "button", label: "Help", url: "https://acme.example/help" },
];

test("every component type with every option it takes passes, and a section may say what it is for", () => {
  assert.deepEqual(validateAppManifest(appWith(EVERY_TYPE, { description: "Where your bills are posted." })), []);
});

const CASES: [string, Doc, string][] = [
  ["unknown type", { type: "colour", key: "x", label: "X" }, `settings-component-type ${C}.type`],
  ["boolean is now switch", { type: "boolean", key: "x", label: "X" }, `settings-component-type ${C}.type`],
  ["no type", { key: "x", label: "X" }, `settings-component-type ${C}.type`],
  ["text too long a max_length", { type: "text", key: "x", label: "X", max_length: 201 }, `settings-options ${C}.max_length`],
  ["text default longer than max_length", { type: "text", key: "x", label: "X", max_length: 3, default: "abcd" }, `settings-default ${C}.default`],
  ["text default on two lines", { type: "text", key: "x", label: "X", default: "a\nb" }, `settings-default ${C}.default`],
  ["text placeholder too long", { type: "text", key: "x", label: "X", placeholder: "x".repeat(61) }, `length ${C}.placeholder`],
  ["textarea max_length", { type: "textarea", key: "x", label: "X", max_length: 2001 }, `settings-options ${C}.max_length`],
  ["textarea rows", { type: "textarea", key: "x", label: "X", rows: 9 }, `settings-options ${C}.rows`],
  ["textarea placeholder", { type: "textarea", key: "x", label: "X", placeholder: "Say" }, `unknown-key ${C}`],
  ["number default not whole", { type: "number", key: "x", label: "X", default: 1.5 }, `settings-default ${C}.default`],
  ["number default past step's places", { type: "number", key: "x", label: "X", step: 0.1, default: 1.25 }, `settings-default ${C}.default`],
  ["number step zero", { type: "number", key: "x", label: "X", step: 0 }, `settings-options ${C}.step`],
  ["number min above max", { type: "number", key: "x", label: "X", min: 5, max: 1 }, `settings-options ${C}.min`],
  ["switch required", { type: "switch", key: "x", label: "X", required: true }, `unknown-key ${C}`],
  ["switch default not on or off", { type: "switch", key: "x", label: "X", default: "yes" }, `settings-default ${C}.default`],
  ["checkbox default", { type: "checkbox", key: "x", label: "X", default: 1 }, `settings-default ${C}.default`],
  ["select one option", { type: "select", key: "x", label: "X", options: [{ value: "a", label: "A" }] }, `count ${C}.options`],
  ["date min not a date", { type: "date", key: "x", label: "X", min: "2027-02-30" }, `settings-options ${C}.min`],
  ["date default before min", { type: "date", key: "x", label: "X", min: "2027-01-01", default: "2026-12-31" }, `settings-default ${C}.default`],
  ["date min after max", { type: "date", key: "x", label: "X", min: "2027-01-02", max: "2027-01-01" }, `settings-options ${C}.min`],
  ["url default http", { type: "url", key: "x", label: "X", default: "http://acme.example" }, `settings-default ${C}.default`],
  ["email options", { type: "email", key: "x", label: "X", max_length: 3 }, `unknown-key ${C}`],
  ["button with a key", { type: "button", key: "x", label: "Go", url: "https://acme.example/go" }, `unknown-key ${C}`],
  ["button label too long", { type: "button", label: "x".repeat(41), url: "https://acme.example/go" }, `length ${C}.label`],
  ["button not https", { type: "button", label: "Go", url: "http://acme.example/go" }, `https-url ${C}.url`],
  ["button style", { type: "button", label: "Go", url: "https://acme.example/go", style: "danger" }, `allowed-value ${C}.style`],
  ["button to another domain", { type: "button", label: "Go", url: "https://evil.example/go" }, `settings-button-host ${C}.url`],
  ["button to a sub-domain not named", { type: "button", label: "Go", url: "https://www.acme.example/go" }, `settings-button-host ${C}.url`],
];

test("each wrong component fails with its rule at its path", () => {
  for (const [name, component, expected] of CASES) {
    const failures = one(component);
    assert.ok(failures.includes(expected), `${name}: expected ${expected}, got ${JSON.stringify(failures)}`);
  }
});

test("a refused type says what to write: boolean was renamed to switch; an unknown one lists the types", () => {
  const [renamed] = validateAppManifest(appWith([{ type: "boolean", key: "x", label: "X" }]));
  assert.equal(renamed?.reason, '"boolean" was renamed to "switch"');
  const [unknown] = validateAppManifest(appWith([{ type: "radio", key: "x", label: "X" }]));
  assert.equal(unknown?.reason, '"radio" is not a component type. Known types: text, textarea, number, switch, checkbox, select, date, email, url, button');
  const button = validateAppManifest(appWith([{ type: "button", label: "Go", url: "https://evil.example/go" }]));
  assert.match(button[0]?.reason ?? "", /own domain.*apps\.acme\.example, acme\.example/);
});

test("a section's fields is refused, saying to rename it to components; a section needs a key and a title", () => {
  const doc = appWith([]);
  (doc.settings as { sections: Doc[] }).sections = [{ key: "invoicing", title: "Invoicing", fields: [{ key: "x", type: "text", label: "X" }] }];
  const failures = validateAppManifest(doc);
  assert.ok(said(failures).includes(`settings-renamed ${S}.fields`), JSON.stringify(failures));
  assert.equal(failures.find((failure) => failure.check === "settings-renamed")?.reason, 'was renamed to "components": rename it');
  assert.ok(said(failures).includes(`required ${S}.components`));
  const bare = appWith([{ type: "text", key: "x", label: "X" }]);
  (bare.settings as { sections: Doc[] }).sections = [{ components: [{ type: "text", key: "x", label: "X" }] }];
  assert.deepEqual(said(validateAppManifest(bare)), [`required ${S}.key`, `required ${S}.title`]);
  assert.ok(one({ type: "text", key: "x", label: "X" }).length === 0);
  assert.ok(said(validateAppManifest(appWith([{ type: "text", key: "x", label: "X" }], { key: "Invoicing" }))).includes(`settings-key-format ${S}.key`));
  assert.ok(said(validateAppManifest(appWith([{ type: "text", key: "x", label: "X" }], { description: "x".repeat(201) }))).includes(`length ${S}.description`));
});

test("keys: each input's once in the whole app, each section's once; a button has none to repeat", () => {
  const doc = appWith([
    { type: "text", key: "account", label: "Account" },
    { type: "button", label: "A", url: "https://acme.example/a" },
    { type: "button", label: "B", url: "https://acme.example/b" },
  ]);
  const sections = (doc.settings as { sections: Doc[] }).sections;
  sections.push({ key: "invoicing", title: "Again", components: [{ type: "switch", key: "account", label: "Again" }] });
  assert.deepEqual(said(validateAppManifest(doc)), [
    "settings-key-unique ebill.app.toml:settings.sections[1].key",
    "settings-key-unique ebill.app.toml:settings.sections[1].components[0].key",
  ]);
  assert.match(validateAppManifest(doc)[0]?.reason ?? "", /"invoicing" is already used at settings\.sections\[0\]\.key/);
});

test("limits: at most 10 sections, 25 components in each and 80 in all; a section has at least one", () => {
  const inputs = (from: number, n: number): Doc[] => Array.from({ length: n }, (_, i) => ({ type: "switch", key: `k${String(from + i)}`, label: "On" }));
  const sectionsOf = (count: number, each: number): Doc => {
    const doc = appWith([]);
    (doc.settings as { sections: Doc[] }).sections = Array.from({ length: count }, (_, s) => ({
      key: `s${String(s)}`,
      title: "S",
      components: inputs(s * 100, each),
    }));
    return doc;
  };
  assert.deepEqual(validateAppManifest(sectionsOf(10, 8)), [], "ten sections, eighty in all");
  assert.deepEqual(said(validateAppManifest(sectionsOf(11, 1))), ["count ebill.app.toml:settings.sections"]);
  assert.deepEqual(said(validateAppManifest(sectionsOf(1, 26))), [`count ${S}.components`]);
  assert.deepEqual(said(validateAppManifest(sectionsOf(4, 21))), ["count ebill.app.toml:settings.sections"]);
  assert.equal(validateAppManifest(sectionsOf(4, 21))[0]?.reason, "must have at most 80 components in all");
  assert.deepEqual(said(validateAppManifest(sectionsOf(1, 0))), [`count ${S}.components`]);
});
