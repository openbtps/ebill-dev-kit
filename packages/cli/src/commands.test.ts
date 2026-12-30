// The commands that talk to eBill, against a stand-in for its developer API (CONTRACT.md, "Developer API"): sign in
// with the device grant, then deploy, list, release, roll back and show the app in a folder.
import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { EXIT, run } from "./cli.ts";
import { isControl } from "./commands.ts";
import { initApp } from "./init.ts";

const CLIENT_ID = "app_abcdefghijklmnopqrstuvwx";
const TOKEN = `ebdt_${"t".repeat(43)}`;
let root: string;

interface Problem {
  check: string;
  path: string;
  reason: string;
}

interface Version {
  id: string;
  version: string;
  state: string;
  submittedAt: string;
  reviewNote: string | null;
  warnings?: Problem[];
  failures?: Problem[];
  checkedFor?: string | null;
}

/** The stand-in: one login that is approved after `polls` polls (or refused), and one app. */
class FakeEbill {
  polls = 0;
  approveAfter = 2;
  refuse = false;
  rejectPush = false;
  sandbox = true;
  /** What eBill's checks only say on a push it keeps. */
  warnings: { check: string; path: string; reason: string }[] = [];
  seen: string[] = [];
  versions: Version[] = [];
  /** A template app's push: kept as checking, and decided after `checkAfter` more reads of the apps. */
  checks: "pass" | "fail" | undefined;
  checkAfter = 2;
  failures: Problem[] = [{ check: "template-compile", path: "template.json:layouts.invoice", reason: "does not compile with the long invoice" }];

  /** A version being checked, decided once its reads have run out: as eBill's worker writes it. */
  private decide(): void {
    for (const one of this.versions.filter((version) => version.state === "checking")) {
      if (this.checkAfter-- > 0) continue;
      if (this.checks === "fail") Object.assign(one, { state: "check_failed", failures: this.failures });
      else Object.assign(one, { state: one.checkedFor === "dev" ? "dev" : "review_pending", warnings: this.warnings });
    }
  }

  private checking(sent: string, checkedFor: "review" | "dev"): Version {
    const version = (JSON.parse(sent) as { manifest: { app: { version: string } } }).manifest.app.version;
    const made = { id: `v-${version}-${checkedFor}`, version, state: "checking", submittedAt: "2027-01-01T00:00:00Z", reviewNote: null, checkedFor };
    this.versions.unshift(made);
    return made;
  }

  readonly fetch = (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => Promise.resolve(this.answer(input, init));

  private answer(input: string | URL | Request, init: RequestInit): Response {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const headers = init.headers as Record<string, string> | undefined;
    const sent = typeof init.body === "string" ? init.body : "";
    this.seen.push(`${init.method ?? "GET"} ${url.pathname}`);
    const json = (status: number, value: unknown): Response => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
    if (url.pathname === "/developer/device/code")
      return json(200, {
        device_code: `ebdc_${"d".repeat(43)}`,
        user_code: "BCDF-GHJK",
        verification_uri: "https://app.test/developer/device",
        verification_uri_complete: "https://app.test/developer/device?code=BCDF-GHJK",
        expires_in: 600,
        interval: 5,
      });
    if (url.pathname === "/developer/device/token") {
      // As eBill's token endpoint: a form, never JSON.
      const form = headers?.["content-type"] === "application/x-www-form-urlencoded" ? new URLSearchParams(sent) : undefined;
      if (form?.get("grant_type") !== "urn:ietf:params:oauth:grant-type:device_code" || !form.get("device_code")?.startsWith("ebdc_"))
        return json(400, { error: "invalid_request" });
      this.polls += 1;
      if (this.refuse) return json(400, { error: "access_denied" });
      return this.polls < this.approveAfter
        ? json(400, { error: "authorization_pending" })
        : json(200, { access_token: TOKEN, token_type: "Bearer", expires_in: 7776000 });
    }
    if (headers?.authorization !== `Bearer ${TOKEN}`)
      return json(401, { error: "unauthorized", message: "The developer token is missing.", reference: "AB12-CD34" });
    if (url.pathname === "/developer/v1/apps") {
      this.decide();
      return json(200, {
        data: [{ id: "app-1", handle: "acme-subscriptions", kind: "integration", clientId: CLIENT_ID, delistedAt: null, versions: this.versions }],
      });
    }
    if (url.pathname === "/developer/v1/apps/app-1/versions") {
      if (this.rejectPush)
        return json(200, { state: "rejected", failures: [{ check: "image-size", path: "listing.toml:icon_url", reason: "is 100×100; must be 512×512" }] });
      if (this.checks) return json(200, { state: "checking", failures: [], warnings: [], version: this.checking(sent, "review") });
      const version = (JSON.parse(sent) as { manifest: { app: { version: string } } }).manifest.app.version;
      const made = { id: `v-${version}`, version, state: "review_pending", submittedAt: "2027-01-01T00:00:00Z", reviewNote: null };
      this.versions.unshift(made);
      return json(200, { state: "review_pending", failures: [], warnings: this.warnings, version: made });
    }
    if (url.pathname === "/developer/v1/apps/app-1/dev") {
      if (!this.sandbox) return json(409, { error: "no_sandbox", message: "Make your sandbox in eBill's developer portal, then run `ebill app dev` again." });
      if (this.checks)
        return json(200, {
          state: "checking",
          failures: [],
          warnings: [],
          version: this.checking(sent, "dev"),
          sandbox: { organisationId: "sandbox-1", name: "developer.acme$ebilladdress.com" },
        });
      const version = (JSON.parse(sent) as { manifest: { app: { version: string } } }).manifest.app.version;
      return json(200, {
        state: "dev",
        failures: [],
        warnings: this.warnings,
        version: { id: "v-dev", version, state: "dev", submittedAt: "2027-01-01T00:00:00Z", reviewNote: null },
        sandbox: { organisationId: "sandbox-1", name: "developer.acme$ebilladdress.com" },
        installation: { installationId: "inst-1", redirectUrl: "https://acme.example/cb?code=abc&state=xyz" },
      });
    }
    const released = /^\/developer\/v1\/versions\/(.+)\/release$/.exec(url.pathname)?.[1];
    const target = this.versions.find((one) => one.id === released);
    if (target) {
      for (const one of this.versions) if (one.state === "released") one.state = "superseded";
      target.state = "released";
      return json(200, { version: target, moved: 3, waiting: 1 });
    }
    return json(404, { error: "not_found", message: "Not found." });
  }
}

let ebillServer: FakeEbill;

before(async () => {
  root = await mkdtemp(join(tmpdir(), "ebill-commands-"));
  await initApp(join(root, "acme"));
  const manifest = await readFile(join(root, "acme", "ebill.app.toml"), "utf8");
  await writeFile(join(root, "acme", "ebill.app.toml"), manifest.replace(/client_id = "[^"]*"/, `client_id = "${CLIENT_ID}"`));
});

after(async () => {
  await rm(root, { recursive: true, force: true });
});

beforeEach(() => {
  ebillServer = new FakeEbill();
});

async function ebill(env: Record<string, string>, ...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const code = await run(argv, {
    stdout: (text) => (out += text),
    stderr: (text) => (err += text),
    cwd: root,
    env: { EBILL_API_URL: "https://api.test", ...env },
    configDir: join(root, ".config"),
    fetch: ebillServer.fetch,
    sleep: () => Promise.resolve(),
  });
  return { code, out, err };
}

describe("ebill login", () => {
  test("shows the page and the code, waits while it is pending, and keeps the token readable by this user alone", async () => {
    const result = await ebill({}, "login");
    assert.equal(result.code, EXIT.ok, result.err);
    assert.match(result.out, /https:\/\/app\.test\/developer\/device\?code=BCDF-GHJK/);
    assert.match(result.out, /BCDF-GHJK/);
    assert.equal(ebillServer.polls, 2);
    const file = join(root, ".config", "credentials.json");
    const saved = JSON.parse(await readFile(file, "utf8")) as { apiUrl: string; token: string };
    assert.deepEqual([saved.apiUrl, saved.token], ["https://api.test", TOKEN]);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
  });

  test("a sign-in saved over a file others could read leaves it readable by this user alone", async () => {
    const file = join(root, ".config", "credentials.json");
    await writeFile(file, "{}", { mode: 0o644 });
    await chmod(file, 0o644);
    await chmod(join(root, ".config"), 0o755);
    assert.equal((await ebill({}, "login")).code, EXIT.ok);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.equal((await stat(join(root, ".config"))).mode & 0o777, 0o700);
  });

  test("a token is never sent in the clear: http is refused but for this computer", async () => {
    const refused = await ebill({ EBILL_API_URL: "http://api.example.com" }, "login");
    assert.equal(refused.code, EXIT.failed);
    assert.match(refused.err, /must be https/);
    assert.deepEqual(ebillServer.seen, [], "nothing was sent");
    assert.match((await ebill({ EBILL_API_URL: "http://api.example.com", EBILL_TOKEN: TOKEN }, "app", "versions", "--dir", "acme")).err, /must be https/);
    assert.deepEqual(ebillServer.seen, []);
    assert.equal((await ebill({ EBILL_API_URL: "http://localhost:4000" }, "login")).code, EXIT.ok);
    const withPassword = await ebill({ EBILL_API_URL: "http://pat:hunter2@api.example.com" }, "login");
    assert.match(withPassword.err, /must not carry a user name or password/);
    assert.doesNotMatch(withPassword.err, /hunter2/, "a password is never echoed");
  });

  test("status prints what eBill said about the live version without control characters too", async () => {
    ebillServer.versions = [{ id: "v-1", version: "1.0.0\u001b[2J", state: "released", submittedAt: "2027-01-01T00:00:00Z", reviewNote: null }];
    const shown = await ebill({ EBILL_TOKEN: TOKEN }, "app", "status", "--dir", "acme");
    assert.ok(!Array.from(shown.out).some((character) => character !== "\n" && isControl(character)));
  });

  test("a refused sign-in is said, and nothing is kept; logout forgets it", async () => {
    await ebill({}, "logout");
    ebillServer.refuse = true;
    const refused = await ebill({}, "login");
    assert.equal(refused.code, EXIT.failed);
    assert.match(refused.err, /refused in eBill/);
    assert.match((await ebill({}, "logout")).out, /Not signed in/);
  });
});

describe("the app's versions", () => {
  test("deploy pushes the folder's app, which then waits for review; versions and status show it", async () => {
    const deployed = await ebill({ EBILL_TOKEN: TOKEN }, "app", "deploy", "--dir", "acme");
    assert.equal(deployed.code, EXIT.ok, deployed.err);
    assert.match(deployed.out, /Deployed acme-subscriptions 1\.0\.0\. It waits for eBill's review/);
    assert.ok(ebillServer.seen.includes("POST /developer/v1/apps/app-1/versions"));
    assert.match((await ebill({ EBILL_TOKEN: TOKEN }, "app", "versions", "--dir", "acme")).out, /1\.0\.0\s+waiting for review/);
    const shown = await ebill({ EBILL_TOKEN: TOKEN }, "app", "status", "--dir", "acme");
    assert.match(shown.out, /Live: no version released yet/);
    assert.match(shown.out, /Waiting:/);
  });

  test("a push eBill's checks refuse is told every failure; a --version that is not the file's is refused before anything is sent", async () => {
    ebillServer.rejectPush = true;
    const refused = await ebill({ EBILL_TOKEN: TOKEN }, "app", "deploy", "--dir", "acme");
    assert.equal(refused.code, EXIT.failed);
    assert.match(refused.err, /listing\.toml:icon_url {2}\(image-size\)/);
    const mismatched = await ebill({ EBILL_TOKEN: TOKEN }, "app", "deploy", "--dir", "acme", "--version", "9.9.9");
    assert.equal(mismatched.code, EXIT.failed);
    assert.match(mismatched.err, /is not the version in ebill\.app\.toml/);
  });

  test("a push eBill keeps with warnings says each, as a warning: deploy and dev still succeed", async () => {
    ebillServer.warnings = [
      {
        check: "too-long",
        path: "template.json:layouts.invoice",
        reason: "An invoice stops fitting this design at about 150 line items: a BoundView holds at most 1,000 pieces of text.",
      },
    ];
    for (const argv of [
      ["app", "deploy", "--dir", "acme"],
      ["app", "dev", "--dir", "acme"],
    ]) {
      const result = await ebill({ EBILL_TOKEN: TOKEN }, ...argv);
      assert.equal(result.code, EXIT.ok, result.err);
      assert.equal(result.err, "");
      assert.match(
        result.out,
        /1 warning from eBill's checks \(the push is kept\):\n\n {2}template\.json:layouts\.invoice {2}\(too-long\)\n {4}An invoice stops fitting this design at about 150 line items/,
      );
    }
    ebillServer.warnings = [];
  });

  test("release moves installations; rollback only to a version released before; an unknown version is said", async () => {
    ebillServer.versions = [
      { id: "v-1.1.0", version: "1.1.0", state: "approved", submittedAt: "2027-01-02T00:00:00Z", reviewNote: null },
      { id: "v-1.0.0", version: "1.0.0", state: "released", submittedAt: "2027-01-01T00:00:00Z", reviewNote: null },
    ];
    const released = await ebill({ EBILL_TOKEN: TOKEN }, "app", "release", "1.1.0", "--dir", "acme");
    assert.equal(released.code, EXIT.ok, released.err);
    assert.match(released.out, /Released acme-subscriptions 1\.1\.0: 3 installations moved to it\. 1 wait/);
    const back = await ebill({ EBILL_TOKEN: TOKEN }, "app", "rollback", "1.0.0", "--dir", "acme");
    assert.equal(back.code, EXIT.ok, back.err);
    assert.equal((await ebill({ EBILL_TOKEN: TOKEN }, "app", "rollback", "1.0.0", "--dir", "acme")).code, EXIT.failed);
    const unknown = await ebill({ EBILL_TOKEN: TOKEN }, "app", "release", "7.0.0", "--dir", "acme");
    assert.match(unknown.err, /has no version 7\.0\.0/);
  });

  test("what eBill says is printed without control characters: an answer cannot drive the terminal", async () => {
    ebillServer.versions = [
      { id: "v-1.0.0", version: "1.0.0", state: "changes_requested", submittedAt: "2027-01-01T00:00:00Z", reviewNote: "fix\u001b]0;owned\u0007 this" },
    ];
    const shown = await ebill({ EBILL_TOKEN: TOKEN }, "app", "versions", "--dir", "acme");
    assert.ok(!Array.from(shown.out).some((character) => character !== "\n" && isControl(character)));
    assert.ok(shown.out.includes("fix ]0;owned  this"));
  });

  test("app dev installs the folder's app in the developer account and gives the link its server signs in with; no developer account is said", async () => {
    const installed = await ebill({ EBILL_TOKEN: TOKEN }, "app", "dev", "--dir", "acme", "--port", "4000");
    assert.equal(installed.code, EXIT.ok, installed.err);
    assert.match(
      installed.out,
      /Installed acme-subscriptions 1\.0\.0 in developer\.acme\$ebilladdress\.com, your developer account: it reaches only the test partners who agreed to it\./,
    );
    assert.match(installed.out, /https:\/\/acme\.example\/cb\?code=abc&state=xyz/);
    assert.match(installed.out, /point a tunnel at port 4000/);
    assert.ok(ebillServer.seen.includes("POST /developer/v1/apps/app-1/dev"));
    ebillServer.sandbox = false;
    const none = await ebill({ EBILL_TOKEN: TOKEN }, "app", "dev", "--dir", "acme");
    assert.equal(none.code, EXIT.failed);
    assert.match(none.err, /Make your sandbox in eBill's developer portal/);
  });

  test("a token eBill does not take is told, with its reference, and how to sign in again", async () => {
    const result = await ebill({ EBILL_TOKEN: `ebdt_${"x".repeat(43)}` }, "app", "versions", "--dir", "acme");
    assert.equal(result.code, EXIT.failed);
    assert.match(result.err, /unauthorized, reference AB12-CD34/);
    assert.match(result.err, /Run "ebill login" to sign in again/);
  });
});

describe("a template's push, checked by eBill in the background", () => {
  test("deploy says it was submitted and is being checked, and asks nothing more without --wait", async () => {
    ebillServer.checks = "pass";
    const deployed = await ebill({ EBILL_TOKEN: TOKEN }, "app", "deploy", "--dir", "acme");
    assert.equal(deployed.code, EXIT.ok, deployed.err);
    assert.match(
      deployed.out,
      /Submitted acme-subscriptions 1\.0\.0: checking\. eBill checks its template in the background; "ebill app status" shows the result\./,
    );
    assert.deepEqual(
      ebillServer.seen.filter((one) => one === "GET /developer/v1/apps"),
      ["GET /developer/v1/apps"],
      "only the read that found the app",
    );
  });

  test("deploy --wait waits for the result: passed, it waits for review with its warnings", async () => {
    ebillServer.checks = "pass";
    ebillServer.warnings = [{ check: "too-long", path: "template.json:layouts.invoice", reason: "An invoice stops fitting at about 40 line items." }];
    const deployed = await ebill({ EBILL_TOKEN: TOKEN }, "app", "deploy", "--dir", "acme", "--wait");
    assert.equal(deployed.code, EXIT.ok, deployed.err);
    assert.match(deployed.out, /Waiting for eBill's checks\.\.\./);
    assert.match(deployed.out, /1 warning from eBill's checks \(the push is kept\):\n\n {2}template\.json:layouts\.invoice {2}\(too-long\)/);
    assert.match(deployed.out, /acme-subscriptions 1\.0\.0 passed eBill's checks\. It waits for eBill's review/);
  });

  test("deploy --wait exits non-zero when the checks fail, with each failure", async () => {
    ebillServer.checks = "fail";
    const deployed = await ebill({ EBILL_TOKEN: TOKEN }, "app", "deploy", "--dir", "acme", "--wait");
    assert.equal(deployed.code, EXIT.failed);
    assert.match(
      deployed.err,
      /eBill's checks refused acme-subscriptions 1\.0\.0:\n\n {2}template\.json:layouts\.invoice {2}\(template-compile\)\n {4}does not compile/,
    );
  });

  test("dev says where it installs once it passes; with --wait, it is the dev version", async () => {
    ebillServer.checks = "pass";
    const pushed = await ebill({ EBILL_TOKEN: TOKEN }, "app", "dev", "--dir", "acme");
    assert.equal(pushed.code, EXIT.ok, pushed.err);
    assert.match(
      pushed.out,
      /Submitted acme-subscriptions 1\.0\.0: checking\. eBill checks its template in the background, then installs it in developer\.acme\$ebilladdress\.com/,
    );
    ebillServer.versions = [];
    const waited = await ebill({ EBILL_TOKEN: TOKEN }, "app", "dev", "--dir", "acme", "--wait");
    assert.equal(waited.code, EXIT.ok, waited.err);
    assert.match(waited.out, /passed eBill's checks: it is your dev version, installed in your developer account\./);
  });

  test("--wait gives up after 5 minutes of checking, non-zero, and says how to see the result", async () => {
    ebillServer.checks = "pass";
    ebillServer.checkAfter = Number.POSITIVE_INFINITY;
    const deployed = await ebill({ EBILL_TOKEN: TOKEN }, "app", "deploy", "--dir", "acme", "--wait");
    assert.equal(deployed.code, EXIT.failed);
    assert.match(deployed.err, /still checking acme-subscriptions after 5 minutes/);
    assert.equal(ebillServer.seen.filter((one) => one === "GET /developer/v1/apps").length, 101, "one read to find the app, then one every 3 seconds");
  });

  test("status shows what is being checked, what waits for review with its warnings, and checks that failed with each failure", async () => {
    const warned = [{ check: "too-long", path: "template.json:layouts.receipt", reason: "A receipt stops fitting at about 60 line items." }];
    const failed = [{ check: "template-compile", path: "template.json:layouts.invoice", reason: "does not compile" }];
    ebillServer.versions = [
      { id: "v4", version: "1.3.0", state: "checking", submittedAt: "2027-01-04T00:00:00Z", reviewNote: null, checkedFor: "review" },
      { id: "v3", version: "1.2.0", state: "check_failed", submittedAt: "2027-01-03T00:00:00Z", reviewNote: null, failures: failed, checkedFor: "review" },
      { id: "v2", version: "1.1.0", state: "review_pending", submittedAt: "2027-01-02T00:00:00Z", reviewNote: null, warnings: warned, checkedFor: "review" },
      { id: "v1", version: "1.1.0", state: "check_failed", submittedAt: "2027-01-01T00:00:00Z", reviewNote: null, failures: failed, checkedFor: "review" },
    ];
    const shown = await ebill({ EBILL_TOKEN: TOKEN }, "app", "status", "--dir", "acme");
    assert.equal(shown.code, EXIT.ok, shown.err);
    assert.match(
      shown.out,
      /Waiting:\n {2}1\.3\.0 +checking +2027-01-04\n {2}1\.1\.0 +waiting for review +2027-01-02\n {4}warnings:\n {4}template\.json:layouts\.receipt/,
    );
    assert.match(
      shown.out,
      /Checks failed \(fix these and push again\):\n {2}1\.2\.0 +checks failed +2027-01-03\n {4}template\.json:layouts\.invoice {2}\(template-compile\)\n {6}does not compile/,
    );
    assert.equal(/checks failed +2027-01-01/.exec(shown.out), null, "a failure pushed again since is not shown");
  });
});
