// The template checks that need a browser, for `ebill app validate` and `deploy` on a template app in the template
// format: that template.json is what the design compiles to (only template.json is pushed, so it must be the design's),
// and the stress checks. Without a browser they are skipped and said to be; the static checks still run.
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Failure } from "../manifest.ts";
import { TEMPLATE_FILE } from "../template-parts.ts";
import { NoBrowserError, openBrowser } from "./browser.ts";
import { DESIGN_DIR, compileProject } from "./project.ts";
import type { Template } from "./schema.ts";
import { drawAll, stressFailures } from "./stress.ts";
import { isTemplateFormat, validateTemplateFormat } from "./validate.ts";

export const STRESS_NOTE =
  "The stress checks draw each kind with every sample and stress document in the kit's interim renderer; eBill's push checks use its own engine when that is published.";

/**
 * Whether two templates are the same: as JSON, each number to a tenth of a pixel, so that a rounding difference between
 * two machines' floating point never reads as a changed design. The compiler takes nothing from measured text.
 */
export function sameTemplate(a: unknown, b: unknown): boolean {
  const canonical = (value: unknown): string => JSON.stringify(value, (_, inner: unknown) => (typeof inner === "number" ? Math.round(inner * 10) / 10 : inner));
  return canonical(a) === canonical(b);
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** The checks on a template app's design and template.json that need a browser; none for any other app. */
export async function browserChecks(dir: string, env?: Record<string, string | undefined>): Promise<{ failures: Failure[]; notes: string[] }> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(join(dir, TEMPLATE_FILE), "utf8"));
  } catch {
    return { failures: [], notes: [] };
  }
  if (!isTemplateFormat(raw) || validateTemplateFormat(raw).length > 0) return { failures: [], notes: [] };
  let browser;
  try {
    browser = await openBrowser(env);
  } catch (error) {
    if (error instanceof NoBrowserError)
      return { failures: [], notes: [`Not checked here: the design and the stress checks need a browser. ${error.message}`] };
    throw error;
  }
  try {
    const failures: Failure[] = [];
    if (await exists(join(dir, DESIGN_DIR))) {
      const compiled = await compileProject(dir, { browser });
      for (const problem of compiled.problems)
        failures.push({
          check: "template-design",
          path: `${DESIGN_DIR}/${problem.kind}.html`,
          reason: `${problem.selector}${problem.property ? ` (${problem.property}${problem.rule ? `, set by ${problem.rule}` : ""})` : ""}: ${problem.reason}`,
        });
      if (compiled.problems.length === 0 && !sameTemplate(compiled.template, raw))
        failures.push({
          check: "template-compiled",
          path: TEMPLATE_FILE,
          reason: `is not what ${DESIGN_DIR}/ compiles to: run "ebill app compile" so the template you push is your design`,
        });
    }
    failures.push(...stressFailures(await drawAll(raw as Template, browser)));
    return { failures, notes: [STRESS_NOTE] };
  } finally {
    await browser.close();
  }
}
