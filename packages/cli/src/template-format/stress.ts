// The stress checks (Confluence 24248323, section 8.2): every kind the template covers compiled with every sample and
// stress document, by eBill's own engine (@ebilladdress/templates), and checked by the receiver's checks and eBill's
// own, as eBill's push job does. No browser: the engine runs in Node.
//
// A document too long for a BoundView is never a refusal: eBill sends it without its picture and says why, and its
// receiver shows its own view of the facts. The kit warns, saying at about how many line items the design stops fitting.
import { compileTemplate, compileView, KINDS, type CompileFailure, type CompileResult, type Kind, type Template } from "@ebilladdress/templates";
import type { AnySample } from "@ebilladdress/templates/samples";
import type { Failure } from "../manifest.ts";
import { inputOf, samplesFor } from "./sample-data.ts";

export interface Stressed {
  sample: AnySample;
  result: CompileResult;
}

/** Every kind `template` covers, compiled with each of its samples, in eBill's order. */
export function stressAll(template: Template): Stressed[] {
  const out: Stressed[] = [];
  for (const kind of KINDS) {
    if (!template.layouts?.[kind]) continue;
    for (const sample of samplesFor(kind)) out.push({ sample, result: compileTemplate(template, inputOf(sample)) });
  }
  return out;
}

const failuresOf = (result: CompileResult): CompileFailure[] => (result.ok ? [] : result.failures);
const tooLong = (failure: CompileFailure) => failure.check === "too-long";

/** The stress findings as validate's failures: one for each, naming every sample it is found with. */
export function stressFailures(stressed: readonly Stressed[]): Failure[] {
  const found = new Map<string, { failure: CompileFailure; samples: string[] }>();
  for (const { sample, result } of stressed) {
    for (const failure of failuresOf(result).filter((one) => !tooLong(one))) {
      const key = JSON.stringify([failure.node, failure.check, failure.reason]);
      const entry = found.get(key) ?? { failure, samples: [] };
      if (!entry.samples.includes(sample.id)) entry.samples.push(sample.id);
      found.set(key, entry);
    }
  }
  return [...found.values()].map(({ failure, samples }) => ({
    check: "template-stress",
    path: failure.node,
    reason: `${failure.reason} (${failure.check}; with ${samples.map((id) => `"${id}"`).join(", ")})`,
  }));
}

interface Lines {
  columns: string[];
  roles?: Record<string, string>;
  rows: Record<string, unknown>[];
}

/** The most line items `sample` can have and still fit a BoundView in `template`: found by compiling it cut shorter. */
export function linesThatFit(template: Template, sample: AnySample): number | undefined {
  const lines = (sample.document as { lineItems?: Lines }).lineItems;
  if (!lines) return undefined;
  const fits = (count: number) => {
    const document = { ...sample.document, lineItems: { ...lines, rows: lines.rows.slice(0, count) } };
    return !compileView(template, { ...inputOf(sample), document }).failures.some(tooLong);
  };
  let [low, high] = [0, lines.rows.length];
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(middle)) low = middle;
    else high = middle - 1;
  }
  return low;
}

const ARTICLE: Record<Kind, string> = { invoice: "an invoice", receipt: "a receipt", payslip: "a payslip", letter: "a letter", agreement: "an agreement" };

/**
 * Warnings, never refusals: each kind whose long sample is too long for a BoundView in this design, and at about how
 * many line items it stops fitting.
 */
export function lengthWarnings(template: Template, stressed: readonly Stressed[]): string[] {
  const warnings: string[] = [];
  const warned = new Set<Kind>();
  for (const { sample, result } of stressed) {
    const failure = failuresOf(result).find(tooLong);
    if (!failure || warned.has(sample.kind)) continue;
    warned.add(sample.kind);
    const fit = linesThatFit(template, sample);
    const where = fit === undefined ? "" : ` It stops fitting at about ${String(fit + 1)} line items.`;
    warnings.push(
      `Warning: with the sample "${sample.id}", ${ARTICLE[sample.kind]} in this design is too long for a BoundView: ${failure.reason}.${where} Such a document is sent without its picture, and its receiver shows its own view of the facts.`,
    );
  }
  return warnings;
}
