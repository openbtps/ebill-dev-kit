// A template app's push is kept at once as `checking`, and eBill checks its template in the background: every design,
// kind, sample and font set compiled and checked as a receiver checks it. What the CLI says of that check, and `--wait`,
// which asks eBill every few seconds, for at most 5 minutes, until the version is no longer being checked.
import type { AppVersion, DeveloperApi } from "./developer-api.ts";
import { formatCheckFailures, plain } from "./printable.ts";

/** How often `--wait` asks, and for how long at most. */
export const CHECK_POLL_MS = 3_000;
export const CHECK_WAIT_MS = 5 * 60_000;

/** What a wait needs from where it runs. */
export interface Waiting {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  sleep: (ms: number) => Promise<void>;
  fail: () => void;
}

/** What came of a check: the version as eBill now says it, or none when it was still being checked at the end of the wait. */
export type CheckOutcome = { version: AppVersion } | { stillChecking: true };

/**
 * Asks eBill for the app's versions until the one kept as `id` is no longer `checking`. A dev push that passed is the app's dev
 * version: either that same version, or (when the app had one) the dev version it replaced, the check's own version gone.
 */
export async function waitForCheck(context: Waiting, api: DeveloperApi, pushed: { appId: string; id: string; dev: boolean }): Promise<CheckOutcome> {
  context.stdout("Waiting for eBill's checks...\n");
  for (let waited = 0; waited < CHECK_WAIT_MS; waited += CHECK_POLL_MS) {
    await context.sleep(CHECK_POLL_MS);
    const app = (await api.apps()).find((one) => one.id === pushed.appId);
    const versions = app?.versions ?? [];
    const kept = versions.find((one) => one.id === pushed.id);
    if (kept?.state === "checking") continue;
    const found = kept ?? (pushed.dev ? versions.find((one) => one.state === "dev") : undefined);
    if (found) return { version: { ...found, version: plain(found.version), state: plain(found.state) } };
  }
  return { stillChecking: true };
}

const count = (n: number, one: string): string => `${String(n)} ${one}${n === 1 ? "" : "s"}`;

/** What came of a waited-for check, said; a failed check (or one still running at the end of the wait) exits non-zero. */
export function sayOutcome(context: Waiting, handle: string, outcome: CheckOutcome): void {
  if ("stillChecking" in outcome) {
    context.stderr(`eBill was still checking ${handle} after 5 minutes. "ebill app status" shows the result when it is done.\n`);
    context.fail();
    return;
  }
  const { version } = outcome;
  const warnings = version.warnings ?? [];
  if (warnings.length > 0) context.stdout(`${count(warnings.length, "warning")} from eBill's checks (the push is kept):\n\n${formatCheckFailures(warnings)}\n`);
  if (version.state === "check_failed") {
    const failures = version.failures ?? [];
    context.stderr(`eBill's checks refused ${handle} ${version.version}:\n\n${formatCheckFailures(failures)}\nFix these and push again.\n`);
    context.fail();
    return;
  }
  if (version.state === "dev") {
    context.stdout(`${handle} ${version.version} passed eBill's checks: it is your dev version, installed in your developer account.\n`);
    return;
  }
  context.stdout(`${handle} ${version.version} passed eBill's checks. It waits for eBill's review; "ebill app status" shows where it is.\n`);
}

/** The versions whose checks failed and that no later push of the same number and kind has followed: what is still to fix. */
export function failedChecks(versions: readonly AppVersion[]): AppVersion[] {
  return versions.filter(
    (one, at) =>
      one.state === "check_failed" &&
      !versions.slice(0, at).some((newer) => newer.version === one.version && (newer.checkedFor ?? "review") === (one.checkedFor ?? "review")),
  );
}
