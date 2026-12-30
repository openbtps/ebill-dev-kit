// The commands that talk to eBill: signing in (the OAuth 2.0 device grant, RFC 8628), and pushing, listing and
// releasing the app in a folder, found in the organisation's apps by the client id in its ebill.app.toml.
import { hostname } from "node:os";
import { ApiUrlError, apiUrlOf, forgetCredentials, isLocalApi, readCredentials, saveCredentials, credentialsFile, type Place } from "./credentials.ts";
import { DeveloperApi, DeveloperApiError, type AppFiles, type AppVersion, type CheckFailure, type DeveloperApp } from "./developer-api.ts";
import { failedChecks, sayOutcome, waitForCheck } from "./checking.ts";
import { APP_FILE, loadAppFiles } from "./manifest.ts";
import { formatCheckFailures, plain } from "./printable.ts";

export { formatCheckFailures, isControl, plain } from "./printable.ts";

/** What a command needs from where it runs; everything but the network and the clock is the CLI's own. */
export interface Context {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  place: Place;
  fetch: typeof globalThis.fetch;
  sleep: (ms: number) => Promise<void>;
  /** 0 done, 1 something to fix. */
  fail: () => void;
}

/** eBill's warnings on a push it kept: said, never failed on. */
function sayWarnings(context: Context, warnings: readonly CheckFailure[] | undefined): void {
  if (!warnings || warnings.length === 0) return;
  context.stdout(
    `${String(warnings.length)} warning${warnings.length === 1 ? "" : "s"} from eBill's checks (the push is kept):\n\n${formatCheckFailures(warnings)}\n`,
  );
}

function told(context: Context, error: unknown): void {
  if (error instanceof ApiUrlError) {
    context.stderr(`${error.message}\n`);
    context.fail();
    return;
  }
  if (!(error instanceof DeveloperApiError)) throw error;
  const reference = error.reference ? `, reference ${plain(error.reference)}` : "";
  context.stderr(`${plain(error.message)} (${plain(error.error)}${reference})\n`);
  if (error.status === 401) context.stderr('Run "ebill login" to sign in again.\n');
  context.fail();
}

/** Runs `work`, telling the developer what eBill refused. */
async function talking(context: Context, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    told(context, error);
  }
}

async function signedIn(context: Context): Promise<DeveloperApi | undefined> {
  let credentials: Awaited<ReturnType<typeof readCredentials>>;
  try {
    credentials = await readCredentials(context.place);
  } catch (error) {
    told(context, error);
    return undefined;
  }
  if (!credentials) {
    context.stderr('Not signed in to eBill. Run "ebill login" (or set EBILL_TOKEN for CI).\n');
    context.fail();
    return undefined;
  }
  return new DeveloperApi(credentials.apiUrl, context.fetch, credentials.token);
}

export async function login(context: Context): Promise<void> {
  await talking(context, async () => {
    const api = new DeveloperApi(apiUrlOf(context.place), context.fetch);
    const started = await api.startLogin();
    context.stdout(
      `To sign in, open this page in a browser where you're signed in to eBill:\n\n  ${plain(started.verificationUriComplete)}\n\n` +
        `Check it shows this code, then approve it: ${plain(started.userCode)}\n\nWaiting for you to approve it...\n`,
    );
    let interval = started.interval;
    const ends = Date.now() + started.expiresIn * 1000;
    while (Date.now() < ends) {
      await context.sleep(interval * 1000);
      const polled = await api.poll(started.deviceCode, `ebill CLI on ${hostname()}`);
      if ("token" in polled) {
        let file: string;
        try {
          file = await saveCredentials(context.place, { apiUrl: apiUrlOf(context.place), token: polled.token });
        } catch (error) {
          const code = (error as { code?: unknown }).code;
          const why = typeof code === "string" ? ` (${code})` : "";
          context.stderr(
            `eBill signed the CLI in, but the sign-in could not be saved in ${credentialsFile(context.place)}${why}. ` +
              'Fix that folder\'s permissions and run "ebill login" again; revoke the unsaved token under Developer tokens in eBill.\n',
          );
          context.fail();
          return;
        }
        context.stdout(`Signed in. Your sign-in is saved in ${file}, readable by you alone.\n`);
        return;
      }
      if (polled.error === "slow_down") interval += 5;
      else if (polled.error !== "authorization_pending") {
        const why: Record<string, string> = {
          access_denied: "The sign-in was refused in eBill.",
          expired_token: 'The code expired before it was approved. Run "ebill login" again.',
        };
        context.stderr(`${why[polled.error] ?? `eBill did not sign the CLI in (${plain(polled.error)}).`}\n`);
        context.fail();
        return;
      }
    }
    context.stderr('The code expired before it was approved. Run "ebill login" again.\n');
    context.fail();
  });
}

export async function logout(context: Context): Promise<void> {
  const forgotten = await forgetCredentials(context.place);
  context.stdout(forgotten ? `Signed out: removed ${credentialsFile(context.place)}.\n` : "Not signed in: nothing to remove.\n");
}

/** The app the folder's ebill.app.toml is, in the organisation's apps; told and undefined when it is not one. */
async function appIn(context: Context, api: DeveloperApi, dir: string): Promise<({ app: DeveloperApp } & AppFiles) | undefined> {
  const files = await loadAppFiles(dir, { localHttp: isLocalApi(context.place) });
  if ("failures" in files) {
    context.stderr(`${String(files.failures.length)} problem${files.failures.length === 1 ? "" : "s"} to fix first:\n\n${formatCheckFailures(files.failures)}`);
    context.fail();
    return undefined;
  }
  const said = (files.manifest as { app: { client_id: string } }).app;
  const app = (await api.apps()).find((one) => one.clientId === said.client_id);
  if (!app) {
    context.stderr(`No app with client id ${said.client_id} is your organisation's. Register it in eBill, then put its client id in ${APP_FILE}.\n`);
    context.fail();
    return undefined;
  }
  // Everything eBill said about the app, printable, once: no command prints a field raw.
  const versions = app.versions.map((one) => ({
    ...one,
    version: plain(one.version),
    state: plain(one.state),
    submittedAt: plain(one.submittedAt),
    reviewNote: one.reviewNote === null ? null : plain(one.reviewNote),
  }));
  return { app: { ...app, handle: plain(app.handle), kind: plain(app.kind), versions }, ...files };
}

/**
 * A template app's push, kept while eBill checks its template in the background: said, and with `wait`, waited for. `dev` is a dev
 * push's developer account, where it is installed once it passes.
 */
async function checking(context: Context, api: DeveloperApi, pushed: { appId: string; handle: string; version: AppVersion; wait: boolean; dev?: string }) {
  const label = `${pushed.handle} ${plain(pushed.version.version)}`;
  const then = pushed.dev === undefined ? "" : `, then installs it in ${plain(pushed.dev)}, your developer account`;
  context.stdout(`Submitted ${label}: checking. eBill checks its template in the background${then}; "ebill app status" shows the result.\n`);
  if (!pushed.wait) return;
  const outcome = await waitForCheck(context, api, { appId: pushed.appId, id: pushed.version.id, dev: pushed.dev !== undefined });
  sayOutcome(context, pushed.handle, outcome);
}

export async function deploy(context: Context, dir: string, version: string | undefined, wait = false): Promise<void> {
  const api = await signedIn(context);
  if (!api) return;
  await talking(context, async () => {
    const found = await appIn(context, api, dir);
    if (!found) return;
    const inFile = (found.manifest as { app: { version: string } }).app.version;
    if (version !== undefined && version !== inFile) {
      context.stderr(`--version ${version} is not the version in ${APP_FILE} (${inFile}). Change one so they agree.\n`);
      context.fail();
      return;
    }
    const pushed = await api.push(found.app.id, found);
    if (pushed.state === "rejected") {
      context.stderr(`eBill's checks refused ${found.app.handle} ${inFile}:\n\n${formatCheckFailures(pushed.failures)}\nFix these and deploy again.\n`);
      context.fail();
      return;
    }
    if (pushed.state === "checking" && pushed.version) {
      await checking(context, api, { appId: found.app.id, handle: found.app.handle, version: pushed.version, wait });
      return;
    }
    sayWarnings(context, pushed.warnings);
    context.stdout(`Deployed ${found.app.handle} ${inFile}. It waits for eBill's review; "ebill app status" shows where it is.\n`);
  });
}

/**
 * `ebill app dev`: the folder's files, through eBill's checks (all but the version going up), as the app's one dev
 * version, installed in the organisation's developer account (the api's `sandbox`) in place of the one before. eBill reaches the app's server at the
 * https URLs in ebill.app.toml, so on a laptop those are a tunnel's (cloudflared, for one) to `port`.
 */
export async function dev(context: Context, dir: string, port: number, wait = false): Promise<void> {
  const api = await signedIn(context);
  if (!api) return;
  await talking(context, async () => {
    const found = await appIn(context, api, dir);
    if (!found) return;
    const installed = await api.dev(found.app.id, found);
    if (installed.state === "rejected") {
      context.stderr(`eBill's checks refused ${found.app.handle}:\n\n${formatCheckFailures(installed.failures)}\nFix these and run "ebill app dev" again.\n`);
      context.fail();
      return;
    }
    if (installed.state === "checking") {
      await checking(context, api, { appId: found.app.id, handle: found.app.handle, version: installed.version, wait, dev: installed.sandbox.name });
      return;
    }
    sayWarnings(context, installed.warnings);
    context.stdout(
      `Installed ${found.app.handle} ${plain(installed.version.version)} in ${plain(installed.sandbox.name)}, your developer account: it reaches only the test partners who agreed to it.\n\n` +
        `Sign your app's server in to it: open this link, which carries a code your server trades at /oauth/token.\n\n  ${plain(installed.installation.redirectUrl)}\n\n` +
        (isLocalApi(context.place)
          ? `The eBill on this computer reaches your server at the URLs in ${APP_FILE}, at the local addresses it lets through.\n`
          : `eBill reaches your server at the URLs in ${APP_FILE}. On this computer, point a tunnel at port ${String(port)} and use its https URL there.\n`) +
        `Changed something? Run "ebill app dev" again: the dev version and its installation are replaced.\n`,
    );
  });
}

const STATES: Record<string, string> = {
  checking: "checking",
  check_failed: "checks failed",
  dev: "dev, in your developer account",
  review_pending: "waiting for review",
  changes_requested: "changes requested",
  approved: "approved, not released",
  released: "released",
  superseded: "released before",
  retired: "retired",
};

const stateOf = (version: AppVersion): string => `${STATES[version.state] ?? version.state}${version.checkedFor === "dev" ? " (dev push)" : ""}`;

const line = (version: AppVersion): string =>
  `  ${plain(version.version).padEnd(12)} ${plain(stateOf(version)).padEnd(24)} ${plain(version.submittedAt.slice(0, 10))}${version.reviewNote ? `\n    ${plain(version.reviewNote)}` : ""}\n`;

/** A version and what eBill's checks said of it, indented under it: its warnings, or why they failed. */
const said = (version: AppVersion): string[] => {
  const problems = version.state === "check_failed" ? (version.failures ?? []) : (version.warnings ?? []);
  const shown = formatCheckFailures(problems)
    .trimEnd()
    .split("\n")
    .filter((text) => text !== "")
    .map((text) => `  ${text}`);
  return [line(version).trimEnd(), ...(version.state === "check_failed" || problems.length === 0 ? shown : ["    warnings:", ...shown])];
};

export async function versions(context: Context, dir: string): Promise<void> {
  const api = await signedIn(context);
  if (!api) return;
  await talking(context, async () => {
    const found = await appIn(context, api, dir);
    if (!found) return;
    if (found.app.versions.length === 0) {
      context.stdout(`${found.app.handle} has no versions yet. Run "ebill app deploy".\n`);
      return;
    }
    context.stdout(`${found.app.handle}, newest first:\n\n${found.app.versions.map(line).join("")}`);
  });
}

/** Releases `version`; `rollback` only one released before. */
export async function release(context: Context, dir: string, version: string, rollback: boolean): Promise<void> {
  const api = await signedIn(context);
  if (!api) return;
  await talking(context, async () => {
    const found = await appIn(context, api, dir);
    if (!found) return;
    const target = found.app.versions.find((one) => one.version === version);
    if (!target) {
      context.stderr(`${found.app.handle} has no version ${version}. "ebill app versions" lists them.\n`);
      context.fail();
      return;
    }
    if (rollback && target.state !== "superseded") {
      context.stderr(`${version} was never released, so there is nothing to roll back to. Use "ebill app release" for a version eBill approved.\n`);
      context.fail();
      return;
    }
    const released = await api.release(target.id);
    const waiting =
      released.waiting > 0 ? ` ${String(released.waiting)} wait on the version they have until their organisation agrees to the new permissions.` : "";
    context.stdout(
      `Released ${found.app.handle} ${version}: ${String(released.moved)} installation${released.moved === 1 ? "" : "s"} moved to it.${waiting}\n`,
    );
  });
}

export async function status(context: Context, dir: string): Promise<void> {
  const api = await signedIn(context);
  if (!api) return;
  await talking(context, async () => {
    const found = await appIn(context, api, dir);
    if (!found) return;
    const live = found.app.versions.find((one) => one.state === "released");
    const open = found.app.versions.filter((one) => ["checking", "review_pending", "changes_requested", "approved"].includes(one.state));
    const failed = failedChecks(found.app.versions);
    const lines = [
      `${found.app.handle} (${found.app.kind})${found.app.delistedAt ? ", delisted" : ""}`,
      `  Live: ${live ? live.version : "no version released yet"}`,
      ...(open.length === 0 ? ["  Nothing waiting."] : ["  Waiting:", ...open.flatMap(said)]),
      ...(failed.length === 0 ? [] : ["  Checks failed (fix these and push again):", ...failed.flatMap(said)]),
    ];
    context.stdout(`${lines.join("\n")}\n`);
  });
}
