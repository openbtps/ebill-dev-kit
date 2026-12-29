// The template format's static checks (Confluence 24248323, section 8.1): eBill's own, from @ebilladdress/templates,
// with eBill's words, so that what passes here passes at push. `ebill app validate` prints each as `template-<check>`
// (eBill's "size" as template-json-size: template-size is an early format's).
import { checkTemplate, type TemplateCheck, type TemplateFailure } from "@ebilladdress/templates";
import type { Failure } from "../manifest.ts";

/** eBill's static checks by the names `ebill app validate` prints (checks.ts describes each). */
export const CHECK_NAMES: Record<TemplateCheck, string> = {
  schema: "template-schema",
  size: "template-json-size",
  nodes: "template-nodes",
  words: "template-words",
  fonts: "template-fonts",
  facts: "template-facts",
  "required-facts": "template-required-facts",
  "placed-node": "template-placed-node",
  conditions: "template-conditions",
  limits: "template-limits",
};

/** An eBill check's failure as `ebill app validate` prints it. */
export const asFailure = (failure: TemplateFailure): Failure => ({ check: CHECK_NAMES[failure.check], path: failure.path, reason: failure.reason });

/** What is wrong with `raw` as a template in the template format; none when eBill's static checks pass it at push. */
export function validateTemplateFormat(raw: unknown): Failure[] {
  return checkTemplate(raw).map(asFailure);
}

/** Whether `raw` is meant as the template format rather than an early format: it has a theme. */
export const isTemplateFormat = (raw: unknown): boolean => typeof raw === "object" && raw !== null && "theme" in raw;
