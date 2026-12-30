// The push job's stress suite: what eBill runs on a template pushed with `ebill app deploy` or `ebill app dev`, and
// what the dev kit's `validate` runs, in the same words. The static checks first; then every kind the template has a
// layout for, compiled with each of its sample and stress documents and checked as the receiver checks it. Any failure
// refuses the push.
//
// Length never does. A document too long for a BoundView (past its pieces of text, elements, height or size: COMPILED,
// BoundView's own numbers) is sent without its design and its sender told why, so the push is kept with a warning
// instead: for an invoice or a receipt, about how many line items the design holds, found by compiling ever longer
// bills (to LONG_LINES lines) until one does not fit, then halving; for another kind, which sample was too long.
import { checkTemplate, parseTemplate } from "./checks.ts";
import { withEachFontSet } from "./customise.ts";
import { compileTemplate, compileView, jsonBytes, type Compiled } from "./engine/compile.ts";
import type { CompileFailure } from "./engine/failures.ts";
import { KINDS, type Kind } from "./facts.ts";
import { COMPILED } from "./limits.ts";
import { fullSampleOf, longBill, SAMPLES, type AnySample } from "./samples/index.ts";
import { A4_PAGES, type Template } from "./schema.ts";

/** What the suite says of a template: where (`layouts.invoice…`), which check, and why, in the developer's words. */
export interface StressProblem {
  check: string;
  path: string;
  reason: string;
}

/** Failures refuse the push; warnings are said and the push is kept. */
export interface StressResult {
  failures: StressProblem[];
  warnings: StressProblem[];
}

/**
 * The deliberately long invoice and receipt: past BoundView's limits in any design that draws a line as one row, as a
 * row draws at least one piece of text and the bill draws more besides. Read from BoundView's number, so it follows it.
 */
export const LONG_LINES = COMPILED.textElements;

const number = (value: number): string => value.toLocaleString("en-AU");

const article = (kind: Kind): string => (kind === "invoice" || kind === "agreement" ? "An" : "A");

/** Which of BoundView's limits a compile too long for one ran past, in words; undefined when it was not too long. */
export function limitPassed(compiled: Pick<Compiled, "view" | "failures">): string | undefined {
  if (!compiled.failures.some((failure) => failure.check === "too-long")) return undefined;
  const { view } = compiled;
  // Paged past the height before any element was written.
  if (!view) return `a BoundView is at most ${number(COMPILED.pageHeight)} px tall, ${A4_PAGES}`;
  const texts = view.elements.filter((element) => element.type === "text" || element.type === "label").length;
  if (texts > COMPILED.textElements) return `a BoundView holds at most ${number(COMPILED.textElements)} pieces of text`;
  if (view.elements.length > COMPILED.elements) return `a BoundView holds at most ${number(COMPILED.elements)} elements`;
  if (jsonBytes(view) > COMPILED.bytes) return `a BoundView is at most ${number(COMPILED.bytes)} bytes as JSON`;
  return `a BoundView holds at most ${number(COMPILED.pathCharacters)} characters of shapes`;
}

/** About `lines`: a round number once it is past a couple of dozen, as the count holds for lines like the sample's. */
const about = (lines: number): string => number(lines >= 20 ? Math.floor(lines / 10) * 10 : lines);

const SENT_WITHOUT = "is sent without this design, in the receiver's own view of its details, and its sender is told why.";

/** The first length tried: a long bill's compile costs by its lines, so the search climbs to the limit from below. */
const FIRST_TRY = 50;

/**
 * The most lines of the long bill that fit `template`, and the limit one more passes; undefined when all LONG_LINES fit.
 * Doubling from FIRST_TRY until a bill does not fit, then a binary search between the last two, over compiles without
 * the receiver's checks, which length does not need: no compile is much longer than the design holds.
 */
export function linesThatFit(template: Template, kind: "invoice" | "receipt"): { fits: number; limit: string } | undefined {
  const passed = (lines: number): string | undefined => limitPassed(compileView(template, longBill(kind, lines)));
  let [fits, over] = [0, Math.min(FIRST_TRY, LONG_LINES)];
  let limit = passed(over);
  while (limit === undefined) {
    if (over >= LONG_LINES) return undefined;
    [fits, over] = [over, Math.min(over * 2, LONG_LINES)];
    limit = passed(over);
  }
  while (over - fits > 1) {
    const middle = Math.floor((fits + over) / 2);
    const at = passed(middle);
    if (at === undefined) fits = middle;
    else [over, limit] = [middle, at];
  }
  return { fits, limit };
}

/** The warning for a bill: about how many line items the design holds. */
function billWarning(template: Template, kind: "invoice" | "receipt"): StressProblem | undefined {
  const found = linesThatFit(template, kind);
  if (!found) return undefined;
  const path = `layouts.${kind}`;
  if (found.fits === 0)
    return { check: "too-long", path, reason: `${article(kind)} ${kind} doesn't fit this design at any length: ${found.limit}. Every ${kind} ${SENT_WITHOUT}` };
  const reason = `${article(kind)} ${kind} stops fitting this design at about ${about(found.fits)} line items: ${found.limit}. A longer ${kind} ${SENT_WITHOUT}`;
  return { check: "too-long", path, reason };
}

/** The warning for a kind one of whose samples was too long, by that sample. */
function sampleWarning(template: Template, sample: AnySample): StressProblem {
  const limit = limitPassed(compileView(template, sample)) ?? "it is too long for a BoundView";
  const { kind } = sample;
  return {
    check: "too-long",
    path: `layouts.${kind}`,
    reason: `${article(kind)} ${kind} as long as the sample "${sample.title}" (${sample.id}) doesn't fit this design: ${limit}. One that long ${SENT_WITHOUT}`,
  };
}

/** A compile's failure as the suite says it, naming the sample that showed it. */
const problemOf = (sample: AnySample, failure: CompileFailure): StressProblem => ({
  check: failure.check,
  path: failure.node,
  reason: `${failure.reason} (with the sample "${sample.title}", ${sample.id})`,
});

/** Each failure once: the same node failing the same way with several samples is said with the first. */
function once(found: readonly { failure: CompileFailure; problem: StressProblem }[]): StressProblem[] {
  const seen = new Map<string, StressProblem>();
  for (const { failure, problem } of found) {
    const key = JSON.stringify([failure.check, failure.node, failure.reason]);
    if (!seen.has(key)) seen.set(key, problem);
  }
  return [...seen.values()];
}

/** Every kind `template` covers, compiled with each of its samples: what failed, and each kind's first sample too long. */
function compileSamples(template: Template, kinds: readonly Kind[]): { failures: StressProblem[]; tooLong: Map<Kind, AnySample> } {
  const found: { failure: CompileFailure; problem: StressProblem }[] = [];
  const tooLong = new Map<Kind, AnySample>();
  for (const sample of SAMPLES.filter((one) => kinds.includes(one.kind))) {
    const result = compileTemplate(template, sample);
    if (result.ok) continue;
    for (const failure of result.failures) {
      if (failure.check !== "too-long") found.push({ failure, problem: problemOf(sample, failure) });
      else if (!tooLong.has(sample.kind)) tooLong.set(sample.kind, sample);
    }
  }
  return { failures: once(found), tooLong };
}

/**
 * Every font choice the template offers: each of the designer's font sets, compiled with each kind's full sample, as a
 * business that chose it would send it. A business's colours are its own, used exactly as picked and checked at Send on
 * the real document: there is nothing of them to compile at push.
 */
function fontSetFailures(template: Template, kinds: readonly Kind[]): StressProblem[] {
  const found: { failure: CompileFailure; problem: StressProblem }[] = [];
  for (const [name, set] of withEachFontSet(template)) {
    for (const kind of kinds) {
      const sample = fullSampleOf(kind) as AnySample;
      const result = compileTemplate(set, sample);
      if (result.ok) continue;
      for (const failure of result.failures) {
        if (failure.check === "too-long") continue;
        const problem = problemOf(sample, failure);
        found.push({
          failure: { ...failure, node: `theme.fontSets.${name}` },
          problem: { ...problem, reason: `${problem.reason}, with the font set "${name}"` },
        });
      }
    }
  }
  return once(found);
}

/** The suite on `raw`, a template's JSON as pushed. */
export function stressCheck(raw: unknown): StressResult {
  const failures = checkTemplate(raw);
  const { template } = parseTemplate(raw);
  if (failures.length > 0 || !template) return { failures, warnings: [] };
  const kinds = KINDS.filter((kind) => template.layouts?.[kind] !== undefined);
  const compiled = compileSamples(template, kinds);
  if (compiled.failures.length > 0) return { failures: compiled.failures, warnings: [] };
  const sets = fontSetFailures(template, kinds);
  if (sets.length > 0) return { failures: sets, warnings: [] };
  const warnings = kinds.flatMap((kind) => {
    const bill = kind === "invoice" || kind === "receipt" ? billWarning(template, kind) : undefined;
    const sample = compiled.tooLong.get(kind);
    if (bill) return [bill];
    return sample ? [sampleWarning(template, sample)] : [];
  });
  return { failures: [], warnings };
}
