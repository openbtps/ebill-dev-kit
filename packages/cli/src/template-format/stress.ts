// The stress checks: eBill's own push job's suite (@ebilladdress/templates/stress, `stressCheck`), run here as eBill runs
// it at push, in its words: every kind the template covers compiled with each of eBill's sample and stress documents and
// checked as the receiver checks it. Length never refuses: a document too long for a BoundView is a warning, saying at
// about how many line items the design stops fitting. No browser: eBill's engine runs in Node.
//
// `stressAll` compiles each sample on its own, for the preview's drawings.
import { compileTemplate, KINDS, type CompileResult, type Template } from "@ebilladdress/templates";
import type { AnySample } from "@ebilladdress/templates/samples";
import { stressCheck, type StressProblem } from "@ebilladdress/templates/stress";
import { TEMPLATE_FILE } from "../template-parts.ts";
import type { Failure } from "../manifest.ts";
import { inputOf, samplesFor } from "./sample-data.ts";
import { CHECK_NAMES } from "./validate.ts";

export interface Stressed {
  sample: AnySample;
  result: CompileResult;
}

/** Every kind `template` covers, compiled with each of its samples, in eBill's order: what the preview draws. */
export function stressAll(template: Template): Stressed[] {
  const out: Stressed[] = [];
  for (const kind of KINDS) {
    if (!template.layouts?.[kind]) continue;
    for (const sample of samplesFor(kind)) out.push({ sample, result: compileTemplate(template, inputOf(sample)) });
  }
  return out;
}

/** A problem eBill's suite found, said as the push says it: in template.json, where, in eBill's words. */
const NAMES: Readonly<Record<string, string>> = CHECK_NAMES;
/** A failure of eBill's static checks keeps its own name (validate.ts); a compile's is `template-stress`. */
const asFailure = (problem: StressProblem): Failure => ({
  check: "template-stress",
  ...(NAMES[problem.check] === undefined ? {} : { check: NAMES[problem.check] }),
  path: `${TEMPLATE_FILE}:${problem.path}`,
  reason: problem.reason,
});

/** A warning as `validate` says it: the push is kept. */
const asWarning = (problem: StressProblem): string => `Warning: ${TEMPLATE_FILE}:${problem.path}  (${problem.check})\n    ${problem.reason}`;

/** eBill's push job's suite on `raw`: failures refuse the push; warnings are said and it is kept. */
export function templateStress(raw: unknown): { failures: Failure[]; warnings: string[] } {
  const { failures, warnings } = stressCheck(raw);
  return { failures: failures.map(asFailure), warnings: warnings.map(asWarning) };
}
