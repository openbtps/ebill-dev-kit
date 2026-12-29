// The self-check (Confluence 24248323, section 5, step 7): the compiled BoundView is checked with the receiver's own
// checks, and nothing else. BoundView is the rule and eBill adds no limits of its own (founder, 2026-12-29): it must be
// well formed (@btps/sdk's BtpBoundViewSchema: sizes, counts, fonts, images, paths) and `checkBoundView` must show it
// (every key fact shown in full, nothing drawn over a fact, 3:1 contrast). Every failure names the template node it
// comes from, so the developer (or the sender, at Send) sees which part of the template to change.
import { BtpBoundViewSchema, checkBoundView, type BTPBoundView } from "@btps/sdk/boundview";
import { FACTS } from "../facts.ts";
import type { Emitted } from "./emit.ts";
import type { CompileCheck, CompileFailure } from "./failures.ts";

const CHECKS: Readonly<Record<string, CompileCheck>> = {
  wellFormed: "well-formed",
  keyFacts: "key-facts",
  shownInFull: "shown-in-full",
  notHidden: "not-hidden",
};

/** The catalogue's name for a BTPS field, for a key fact no element shows. */
function factOfField(field: string): string {
  if (field.startsWith("lineItems.rows.")) return `the lines (${field})`;
  const name = Object.entries(FACTS).find(([, def]) => def.bind === field)?.[0];
  return name ?? field;
}

/** Where a schema issue is: the node an element comes from, an image or font by its name, or the BoundView as a whole. */
function placeOf(path: readonly PropertyKey[], emitted: readonly Emitted[]): string {
  if (path[0] === "elements") return emitted[Number(path[1])]?.origin ?? "(the BoundView)";
  if (path[0] === "images" || path[0] === "fonts") return `${path[0]}.${String(path[1])}`;
  return "(the BoundView)";
}

export function selfCheck(document: object, view: BTPBoundView, emitted: readonly Emitted[]): CompileFailure[] {
  const parsed = BtpBoundViewSchema.safeParse(view);
  if (!parsed.success) {
    return parsed.error.issues.map((issue) => ({
      check: "well-formed",
      node: placeOf(issue.path, emitted),
      reason: `${issue.path.join(".")}: ${issue.message}`,
    }));
  }
  const result = checkBoundView(document as Record<string, unknown>, view);
  if (result.show) return [];
  return result.problems.map((problem) => {
    const origin = problem.element === undefined ? undefined : emitted[problem.element]?.origin;
    const node = origin ?? (problem.field === undefined ? "(the document)" : factOfField(problem.field));
    return { check: CHECKS[problem.check] ?? "well-formed", node, reason: problem.message };
  });
}

/** The BoundView's size as JSON, in bytes, without its images: what its fonts and elements cost. */
export function bytesWithoutImages(view: BTPBoundView): number {
  return new TextEncoder().encode(JSON.stringify({ ...view, images: undefined })).length;
}
