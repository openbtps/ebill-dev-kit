// The template format's kinds, facts and lists: what a template may show, by name, and which facts each kind must show.
//
// INTERIM (EBA-595). eBill fixes its fact catalogue in ebill-sass slice 1 and shares it as a package. Until that is
// published this module is the kit's reading of the spec (Confluence ES 24248323, sections 4.1 and 7), and the required
// facts mirror the key facts BTPS's own check demands (`keyFacts` in @btps/sdk). When the shared package lands, this
// file is replaced by its export and nothing else in the kit changes: everything reads the catalogue through here.

/** Every kind of document a template draws. */
export const KINDS = ["invoice", "receipt", "payslip", "letter", "agreement"] as const;
export type Kind = (typeof KINDS)[number];

/** How a fact's value is written: as it is (text), or in one of the ways eBill writes money, dates and percentages. */
export type FactType = "text" | "money" | "date" | "percent";

/** A value in a sample document. Money is whole minor units, never a float. */
export interface Money {
  money: number;
  currency: string;
}
export interface DateValue {
  date: string;
}
export interface Percent {
  percent: number;
}
export type Value = string | Money | DateValue | Percent;

export const isMoney = (value: unknown): value is Money => typeof value === "object" && value !== null && "money" in value;
export const isDate = (value: unknown): value is DateValue => typeof value === "object" && value !== null && "date" in value;
export const isPercent = (value: unknown): value is Percent => typeof value === "object" && value !== null && "percent" in value;

export const typeOf = (value: Value): FactType => (isMoney(value) ? "money" : isDate(value) ? "date" : isPercent(value) ? "percent" : "text");

/**
 * The lists a document carries, and for each the item fact that finds a row: the one most likely written once, whole,
 * in its row (a line's description). The compiler finds each row by it, then the row's other facts inside the row.
 */
export const LISTS = {
  lines: "description",
  earnings: "description",
  deductions: "description",
  contributions: "description",
  leave: "description",
  ytd: "description",
  identifiers: "value",
} as const;
export type ListName = keyof typeof LISTS;
export const isList = (name: string): name is ListName => Object.hasOwn(LISTS, name);

/** What eBill fills that is not plain text: the sender's logo, a drawn or typed signature, a letter's formatted body. */
export const SLOTS = ["logo", "signature", "body"] as const;
export type SlotName = (typeof SLOTS)[number];

/**
 * The facts each kind must show, in full and under no condition that could hide them, as BTPS's `keyFacts` demands of a
 * BoundView. A list fact (`lines.description`) is shown by a repeat over its list. A slot (`slot:body`) is shown by a slot.
 */
export const REQUIRED_FACTS: Record<Kind, readonly string[]> = {
  invoice: ["invoice.number", "invoice.total", "invoice.tax", "invoice.notes", "invoice.due", "lines.description", "lines.amount"],
  receipt: ["invoice.number", "invoice.total", "invoice.tax", "invoice.notes", "lines.description", "lines.amount", "payment.amount", "payment.paidAt"],
  payslip: [
    "payslip.number",
    "employee.name",
    "period.start",
    "period.end",
    "payslip.payDate",
    "payslip.gross",
    "payslip.tax",
    "payslip.net",
    "earnings.description",
    "earnings.amount",
    "deductions.description",
    "deductions.amount",
    "contributions.description",
    "contributions.amount",
  ],
  letter: ["letter.date", "slot:body", "signatory.name", "signatory.title"],
  agreement: ["letter.date", "slot:body", "signatory.name", "signatory.title", "acceptance.by"],
};

/**
 * Facts a document may leave out. A part of a design that shows one is shown only when the document has it
 * (`has:<fact>`), or, for discounts, when anything is discounted (`lines:discounted`, `invoice:discounted`).
 */
export const OPTIONAL_FACTS = new Set([
  "invoice.due",
  "invoice.purchaseOrder",
  "invoice.notes",
  "invoice.terms",
  "invoice.tax",
  "invoice.discount",
  "invoice.subtotal",
  "lines.discount",
  "lines.taxRate",
  "sender.email",
  "sender.phone",
  "sender.address",
  "recipient.email",
  "recipient.address",
  "recipient.ebillAddress",
  "letter.subject",
  "signatory.title",
  "employee.id",
]);

/** The conditions a node may be shown under: eBill's fixed list (spec 4.3). A template writes no logic of its own. */
export const FIXED_CONDITIONS = [
  "lines:discounted",
  "invoice:discounted",
  "document:email-recipient",
  "page:first",
  "page:last",
  "page:rest",
  ...KINDS.map((kind) => `kind:${kind}`),
] as const;

/** Whether `condition` is one eBill has: a fixed one, or `has:` a fact. */
export const isCondition = (condition: string): boolean =>
  (FIXED_CONDITIONS as readonly string[]).includes(condition) || /^has:[a-z][A-Za-z]*(\.[a-z][A-Za-z]*)+$/.test(condition);
