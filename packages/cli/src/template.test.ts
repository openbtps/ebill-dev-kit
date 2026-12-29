// A template app's template.json, as `ebill app validate` reads it: the template format, checked by eBill's own static
// checks; an early format (1 or 2) told it is one, and how to make it again; and a template app's manifest, which asks for
// nothing.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { EXIT, run } from "./cli.ts";
import { initApp } from "./init.ts";
import { validateApp, validateAppManifest } from "./manifest.ts";
import { TEMPLATE_FILE, validateTemplate } from "./template.ts";

// A template.json in the early format 1, as `ebill app init --template` once wrote it.
const EARLY = {
  format: 1,
  kinds: ["invoice", "receipt"],
  page: { font: "geist", size: "normal", density: "comfortable", background: "#ffffff", text: "#1f2933", muted: "#52606d", accent: "#0b6e4f" },
  logo: { position: "top-left", size: "medium" },
  sections: ["header", "parties", "details", "lines", "totals", "payment", "notes"],
  labels: { title: "Tax invoice" },
  lines: { style: "striped", header: "accent" },
  totals: { style: "boxed" },
};

const starter = async (): Promise<unknown> => JSON.parse(await readFile(new URL("../templates/template-format/template.json", import.meta.url), "utf8"));
const said = (raw: unknown): string[] => validateTemplate(raw).map((failure) => `${failure.check} ${failure.path}`);

test("the template format is checked by eBill's own static checks: the starter is clean, an unknown key is refused", async () => {
  const raw = (await starter()) as Record<string, unknown>;
  assert.deepEqual(said(raw), []);
  assert.deepEqual(said({ ...raw, script: "alert(1)" }), ["template-schema (the template)"]);
});

test("an early format, 1 or 2, of any kind, is told it is one and how to make it again, and nothing else", () => {
  for (const raw of [EARLY, { ...EARLY, format: 2 }, { ...EARLY, format: 2, kinds: ["payslip"] }, { format: 2, kinds: ["letter", "agreement"] }]) {
    const failures = validateTemplate(raw);
    assert.deepEqual(
      failures.map((failure) => `${failure.check} ${failure.path}`),
      ["template-early-format template.json"],
    );
    assert.match(failures[0]?.reason ?? "", /early template format \(1 or 2\).*"ebill app init --template".*"ebill app compile"/);
  }
});

test("init --template makes a template app that validates; an early format's template.json is told at validate; one beside an integration is told", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ebill-template-"));
  try {
    const made = await initApp(join(dir, "kauri"), { template: true });
    assert.deepEqual(await validateApp(made.dir), []);
    await writeFile(join(made.dir, TEMPLATE_FILE), JSON.stringify(EARLY));
    let out = "";
    let err = "";
    const code = await run(["app", "validate", "kauri"], {
      stdout: (text) => (out += text),
      stderr: (text) => (err += text),
      cwd: dir,
      env: {},
      configDir: join(dir, ".config"),
    });
    assert.equal(code, EXIT.failed, out);
    assert.match(err, /1 problem in kauri:\n\n {2}template\.json {2}\(template-early-format\)\n {4}is in an early template format \(1 or 2\)/);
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

test("an integration may be sold by subscription; a template may not, as eBill refuses it", () => {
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
