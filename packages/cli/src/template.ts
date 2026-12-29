// A template app's template.json: how a document looks, never what it says. It is in the template format, compiled from a
// design by `ebill app compile`, and checked with eBill's own static checks (template-format/validate.ts), so what passes
// here passes at push. The early formats 1 and 2 are gone: a template.json in one is told so, and how to make it again.
import type { Failure } from "./manifest.ts";
import { validateTemplateFormat } from "./template-format/validate.ts";

export const TEMPLATE_FILE = "template.json";

/** Whether `raw` is in one of the early formats 1 and 2, which eBill no longer takes: it lists `kinds` and has no theme. */
const isEarlyFormat = (raw: unknown): boolean =>
  typeof raw === "object" && raw !== null && !Array.isArray(raw) && Object.hasOwn(raw, "kinds") && !Object.hasOwn(raw, "theme");

/** What is wrong with `raw` as a template.json; none when eBill's static checks pass it at push. */
export function validateTemplate(raw: unknown): Failure[] {
  if (isEarlyFormat(raw))
    return [
      {
        check: "template-early-format",
        path: TEMPLATE_FILE,
        reason:
          'is in an early template format (1 or 2), which eBill no longer takes. Make it in the template format: "ebill app init --template" in a new folder starts a design (design/, plain HTML and CSS), and "ebill app compile" writes its template.json.',
      },
    ];
  return validateTemplateFormat(raw);
}
