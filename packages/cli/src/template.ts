// A template app's template.json: how a document looks, never what it says. Formats 1 and 2. eBill checks every push with the
// same rules, names, paths and words, and its renderer draws documents from it on the receiver's device.
//
// A template may choose: the order of the sections, colours and a font from eBill's list, where the sender's logo goes,
// labels, how lines and totals are styled, and static terms and footer text. There is no field that could change an
// amount, a date, who it is from or to, payment details or the verified badge; none that hides a section carrying a
// signed field; none that names anything to fetch; and nothing that is run. Unknown keys are refused, so a later
// format adds fields by a new number, never by a key an older renderer would ignore.
//
// Format 2 (BTPS 1.2) is format 1 for invoices and receipts, word for word but for its number, and adds a payslip template
// and a letter template (template-kinds.ts). A template is for one of the three: which, by its kinds.
import { z } from "zod";
import type { Failure } from "./manifest.ts";
import { isTemplateFormat, validateTemplateFormat } from "./template-format/validate.ts";
import { letterCrossChecks, letterTemplateSchema, payslipCrossChecks, payslipTemplateSchema } from "./template-kinds.ts";
import {
  TEMPLATE_FILE,
  contrastFailures,
  formatPath,
  linesSchema,
  logoSchema,
  pageSchema,
  sectionFailures,
  textSchema,
  totalsSchema,
  words,
} from "./template-parts.ts";

export { LETTERHEAD_FIELDS, PAYSLIP_LABELS, PAYSLIP_SECTIONS, SIGNATURE_SLOTS } from "./template-kinds.ts";
export { TEMPLATE_FILE, TEMPLATE_FONTS, contrast } from "./template-parts.ts";

/** The formats eBill draws: 1, and 2 since BTPS 1.2. `ebill app init --template` writes the first unless asked. */
export const TEMPLATE_FORMATS = [1, 2] as const;
export const TEMPLATE_FORMAT = 1;
/** The kinds an invoice template draws, in format 1 or 2. */
export const TEMPLATE_KINDS = ["invoice", "receipt"] as const;
/** Every kind a template draws, format 2's payslips and letters included. */
export const TEMPLATED_KINDS = ["invoice", "receipt", "payslip", "letter", "agreement"] as const;
export const TEMPLATE_SECTIONS = ["header", "parties", "details", "lines", "totals", "payment", "notes", "terms", "footer"] as const;
/** The sections that carry signed fields: every template shows each of them. */
export const REQUIRED_SECTIONS = ["header", "parties", "details", "lines", "totals", "payment", "notes"] as const;
export const TEMPLATE_LABELS = [
  "title",
  "from",
  "to",
  "number",
  "issued",
  "due",
  "description",
  "quantity",
  "unitPrice",
  "tax",
  "lineTotal",
  "subtotal",
  "taxTotal",
  "total",
  "amountDue",
  "paid",
  "notes",
  "payment",
] as const;
/** The most a template.json may be, as JSON. */
export const MAX_TEMPLATE_BYTES = 16 * 1024;

const templateSchema = z.strictObject({
  format: z.literal([1, 2]),
  kinds: z.array(z.enum(TEMPLATE_KINDS)).min(1).max(TEMPLATE_KINDS.length),
  page: pageSchema,
  logo: logoSchema,
  // At most one of each; which must be there is said by sectionFailures, naming them.
  sections: z.array(z.enum(TEMPLATE_SECTIONS)).max(TEMPLATE_SECTIONS.length * 2),
  labels: z.partialRecord(z.enum(TEMPLATE_LABELS), words(1, 40)),
  lines: linesSchema,
  totals: totalsSchema,
  text: textSchema,
});

function fromZod(error: z.ZodError): Failure[] {
  return error.issues.map((issue) => {
    const path = formatPath(issue.path);
    switch (issue.code) {
      case "invalid_type":
        return issue.input === undefined
          ? { check: "required", path, reason: "is required" }
          : { check: "type", path, reason: `must be ${issue.expected === "array" ? "a list" : `a ${issue.expected}`}` };
      case "unrecognized_keys":
        return { check: "unknown-key", path, reason: `unknown key${issue.keys.length > 1 ? "s" : ""}: ${issue.keys.join(", ")}` };
      case "invalid_value":
        return { check: "allowed-value", path, reason: `must be one of: ${issue.values.map(String).join(", ")}` };
      case "invalid_key":
        return { check: "unknown-key", path, reason: "is not a label this kind of template has" };
      default:
        return { check: "template-value", path, reason: issue.message };
    }
  });
}

/** Which of the three `raw` means to be, by its kinds: an invoice's unless it names a payslip, a letter or an agreement. */
function familyOf(raw: unknown): "invoice" | "payslip" | "letter" {
  const kinds = typeof raw === "object" && raw !== null && "kinds" in raw && Array.isArray(raw.kinds) ? (raw.kinds as unknown[]) : [];
  if (kinds.includes("payslip")) return "payslip";
  return kinds.includes("letter") || kinds.includes("agreement") ? "letter" : "invoice";
}

function checked(raw: unknown): Failure[] {
  const family = familyOf(raw);
  if (family === "payslip") {
    const result = payslipTemplateSchema.safeParse(raw, { reportInput: true });
    return result.success ? payslipCrossChecks(result.data) : fromZod(result.error);
  }
  if (family === "letter") {
    const result = letterTemplateSchema.safeParse(raw, { reportInput: true });
    return result.success ? letterCrossChecks(result.data) : fromZod(result.error);
  }
  const result = templateSchema.safeParse(raw, { reportInput: true });
  if (!result.success) return fromZod(result.error);
  const { data } = result;
  return [...sectionFailures(data.sections, REQUIRED_SECTIONS, data.text), ...contrastFailures(data.page)];
}

/** What is wrong with `raw` as a template.json, in the template format or an early format; none when it is one eBill draws. */
export function validateTemplate(raw: unknown): Failure[] {
  // The template format (EBA-595), compiled from a design by `ebill app compile`: its own checks. The early formats 1
  // and 2 below are removed before launch.
  if (isTemplateFormat(raw)) return validateTemplateFormat(raw);
  if (new TextEncoder().encode(JSON.stringify(raw ?? null)).length > MAX_TEMPLATE_BYTES) {
    return [{ check: "template-size", path: TEMPLATE_FILE, reason: `must be at most ${String(MAX_TEMPLATE_BYTES)} bytes as JSON` }];
  }
  return checked(raw);
}
