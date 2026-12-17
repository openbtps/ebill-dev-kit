// BTPS 1.2: template format 2's own kinds, a payslip's and a letter's (the BTPS specification's Templates
// page, "Format 2: payslips and letters", and its schema, btps-template.schema.json). Every rule format 1 has holds:
// words only, nothing hidden, fetched or run, contrast, and 16 KiB.
//
//   - A payslip template has an invoice's fields, with the payslip's own sections and labels; every section that
//     carries signed fields is shown.
//   - A letter template sets the page, a letterhead placing the sender's own fields, and a footer with a sign-off and
//     signature slots. Never the body, which is the sender's own text: no sections and no labels. It may also draw an
//     agreement (kinds `letter`, `agreement`).
import { z } from "zod";
import {
  alignSchema,
  contrastFailures,
  linesSchema,
  logoSchema,
  onceFailures,
  pageSchema,
  sectionFailures,
  textSchema,
  totalsSchema,
  words,
  type TemplateFailure,
} from "./template-parts.ts";

export const PAYSLIP_SECTIONS = ["header", "parties", "period", "earnings", "deductions", "contributions", "leave", "totals", "terms", "footer"] as const;
/** The payslip sections that carry signed fields: every payslip template shows each of them. */
export const PAYSLIP_REQUIRED_SECTIONS = ["header", "parties", "period", "earnings", "deductions", "contributions", "leave", "totals"] as const;
export const PAYSLIP_LABELS = [
  "title",
  "employer",
  "employee",
  "employeeId",
  "payPeriod",
  "payDate",
  "payRate",
  "earnings",
  "deductions",
  "contributions",
  "leave",
  "description",
  "rate",
  "quantity",
  "amount",
  "balance",
  "gross",
  "taxWithheld",
  "net",
  "yearToDate",
] as const;

export const LETTERHEAD_FIELDS = ["name", "address", "email", "phone", "identifiers"] as const;
export const SIGNATURE_SLOTS = ["signature.drawn", "signature.typed", "signature.name", "signature.title"] as const;

export const payslipTemplateSchema = z.strictObject({
  format: z.literal(2),
  kinds: z.tuple([z.literal("payslip")]),
  page: pageSchema,
  logo: logoSchema,
  sections: z.array(z.enum(PAYSLIP_SECTIONS)).max(PAYSLIP_SECTIONS.length * 2),
  labels: z.partialRecord(z.enum(PAYSLIP_LABELS), words(1, 40)),
  lines: linesSchema,
  totals: totalsSchema,
  text: textSchema,
});

export const letterTemplateSchema = z.strictObject({
  format: z.literal(2),
  kinds: z
    .array(z.enum(["letter", "agreement"]))
    .min(1)
    .max(2),
  page: pageSchema,
  logo: logoSchema,
  letterhead: z.strictObject({ fields: z.array(z.enum(LETTERHEAD_FIELDS)).length(LETTERHEAD_FIELDS.length), align: alignSchema }),
  footer: z
    .strictObject({
      signOff: words(1, 300).optional(),
      signature: z
        .strictObject({
          slots: z
            .array(z.enum(SIGNATURE_SLOTS))
            .min(1)
            .max(SIGNATURE_SLOTS.length * 2),
          align: alignSchema,
        })
        .optional(),
    })
    .optional(),
});

export type PayslipTemplate = z.infer<typeof payslipTemplateSchema>;
export type LetterTemplate = z.infer<typeof letterTemplateSchema>;

export const payslipCrossChecks = (template: PayslipTemplate): TemplateFailure[] => [
  ...sectionFailures(template.sections, PAYSLIP_REQUIRED_SECTIONS, template.text),
  ...contrastFailures(template.page),
];

export const letterCrossChecks = (template: LetterTemplate): TemplateFailure[] => [
  ...onceFailures(template.kinds, "kinds"),
  ...onceFailures(template.letterhead.fields, "letterhead.fields"),
  ...onceFailures(template.footer?.signature?.slots ?? [], "footer.signature.slots"),
  ...contrastFailures(template.page),
];
