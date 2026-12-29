// eBill's fact catalogue (Confluence 24248323, sections 4.1 and 7): every fact a template may place, per kind, and the
// BTPS 1.2 field its BoundView binds. A template places and styles a fact; eBill writes its value. The required facts
// of each kind are those BTPS's `keyFacts` demands (@btps/sdk, boundViewChecks.ts), so a template that binds them all,
// unconditionally, gives receivers a BoundView they show. Facts whose `bind` is null are eBill's own words on the page
// (the Ebill addresses, a recipient's email): drawn, never bound, as BTPS names no field for them.

export const KINDS = ["invoice", "receipt", "payslip", "letter", "agreement"] as const;
export type Kind = (typeof KINDS)[number];

/** How a fact's value is written: text as it is, money from minor units, a date, a percentage from basis points. */
export type FactValue = "text" | "money" | "date" | "percent";

export interface FactDef {
  value: FactValue;
  /** The BTPS field a BoundView binds, or null for eBill's own words. */
  bind: string | null;
  kinds: readonly Kind[];
  /** The kinds whose receivers demand it. */
  requiredIn: readonly Kind[];
}

const ALL = KINDS;
const BILLS = ["invoice", "receipt"] as const;
const LETTERS = ["letter", "agreement"] as const;
const ADDRESSED = ["invoice", "receipt", "letter", "agreement"] as const;
const NONE: readonly Kind[] = [];

const fact = (value: FactValue, bind: string | null, kinds: readonly Kind[], requiredIn: readonly Kind[] = NONE): FactDef => ({
  value,
  bind,
  kinds,
  requiredIn,
});

export const FACTS = {
  "document.number": fact("text", "id", ALL, ["invoice", "receipt", "payslip"]),
  "document.title": fact("text", "title", ALL),
  "document.issued": fact("date", "issuedAt", ALL, LETTERS),
  "document.notes": fact("text", "description", BILLS, BILLS),
  "sender.name": fact("text", "issuer.name", ALL),
  "sender.email": fact("text", "issuer.email", ALL),
  "sender.phone": fact("text", "issuer.phone", ALL),
  "sender.address": fact("text", "issuer.address", ALL),
  "sender.ebillAddress": fact("text", null, ALL),
  "recipient.name": fact("text", "recipient.name", ADDRESSED),
  "recipient.ebillAddress": fact("text", null, ALL),
  "recipient.email": fact("text", null, ALL),
  "invoice.due": fact("date", "dueAt", ["invoice"], ["invoice"]),
  "totals.subtotal": fact("money", "subtotalAmount", BILLS),
  "totals.discount": fact("money", "discount.amount", BILLS),
  "totals.discountPercent": fact("percent", "discount.percent", BILLS),
  "totals.tax": fact("money", "taxAmount", BILLS, BILLS),
  "totals.total": fact("money", "totalAmount", BILLS, BILLS),
  "payment.amount": fact("money", "payment.amount", ["receipt"], ["receipt"]),
  "payment.paid": fact("date", "payment.paidAt", ["receipt"], ["receipt"]),
  "payment.method": fact("text", "payment.method", ["receipt"]),
  "payment.reference": fact("text", "payment.reference", ["receipt"]),
  "employee.name": fact("text", "employee.name", ["payslip"], ["payslip"]),
  "employee.id": fact("text", "employee.employeeId", ["payslip"]),
  "payslip.payDate": fact("date", "payDate", ["payslip"], ["payslip"]),
  "payslip.periodStart": fact("date", "payPeriod.start", ["payslip"], ["payslip"]),
  "payslip.periodEnd": fact("date", "payPeriod.end", ["payslip"], ["payslip"]),
  "payslip.payRate": fact("money", "payRate.amount", ["payslip"]),
  "payslip.payRateAsAt": fact("date", "payRate.asAt", ["payslip"]),
  "payslip.gross": fact("money", "gross", ["payslip"], ["payslip"]),
  "payslip.net": fact("money", "net", ["payslip"], ["payslip"]),
  "payslip.taxWithheld": fact("money", "taxWithheld", ["payslip"], ["payslip"]),
  "signatory.name": fact("text", "signatory.name", LETTERS, LETTERS),
  "signatory.title": fact("text", "signatory.title", LETTERS, LETTERS),
  "acceptance.by": fact("date", "acceptance.by", ["agreement"], ["agreement"]),
} as const satisfies Record<string, FactDef>;

export type FactName = keyof typeof FACTS;
export const FACT_NAMES = Object.keys(FACTS) as FactName[];

export interface ListDef {
  /** Each row's BTPS fields, by column: `#` is the row's index; a `*` column is the row's own key. */
  columns: Readonly<Record<string, string>>;
  kinds: readonly Kind[];
  requiredIn: readonly Kind[];
  /** The facts a list draws besides its rows (the totals list draws the totals). */
  covers?: readonly FactName[];
}

/**
 * The document's lists. Their columns are the document's own: a template styles them and never chooses them (the
 * Discount column appears only when a line has a discount; the totals show Discount only for a whole-invoice discount).
 */
export const LISTS = {
  lines: { columns: { cell: "lineItems.rows.#.*" }, kinds: BILLS, requiredIn: BILLS },
  totals: {
    columns: { subtotal: "subtotalAmount", discount: "discount.amount", tax: "taxAmount", total: "totalAmount" },
    kinds: BILLS,
    requiredIn: NONE,
    covers: ["totals.subtotal", "totals.discount", "totals.discountPercent", "totals.tax", "totals.total"],
  },
  identifiers: { columns: { value: "issuer.identifiers.*" }, kinds: ALL, requiredIn: NONE },
  earnings: {
    columns: {
      description: "earnings.#.description",
      category: "earnings.#.category",
      rate: "earnings.#.rate",
      rateUnit: "earnings.#.rateUnit",
      quantity: "earnings.#.quantity",
      amount: "earnings.#.amount",
    },
    kinds: ["payslip"],
    requiredIn: ["payslip"],
  },
  deductions: {
    columns: { description: "deductions.#.description", category: "deductions.#.category", payee: "deductions.#.payee.name", amount: "deductions.#.amount" },
    kinds: ["payslip"],
    requiredIn: ["payslip"],
  },
  contributions: {
    columns: { category: "contributions.#.category", fund: "contributions.#.fund.name", amount: "contributions.#.amount" },
    kinds: ["payslip"],
    requiredIn: ["payslip"],
  },
  leave: {
    columns: {
      description: "leave.#.description",
      category: "leave.#.category",
      unit: "leave.#.unit",
      balance: "leave.#.balance",
      accrued: "leave.#.accrued",
      taken: "leave.#.taken",
    },
    kinds: ["payslip"],
    requiredIn: NONE,
  },
  yearToDate: { columns: { amount: "yearToDate.*" }, kinds: ["payslip"], requiredIn: NONE },
} as const satisfies Record<string, ListDef>;

export type ListName = keyof typeof LISTS;
export const LIST_NAMES = Object.keys(LISTS) as ListName[];

/** Places eBill fills with something that is not plain text. A letter's body is a fact: its receivers demand it. */
export const SLOTS = {
  logo: { kinds: ALL, requiredIn: NONE, bind: null },
  signature: { kinds: LETTERS, requiredIn: NONE, bind: "signatory.visualSignature" },
  body: { kinds: LETTERS, requiredIn: LETTERS, bind: "body.content" },
} as const;

export type SlotName = keyof typeof SLOTS;
export const SLOT_NAMES = ["logo", "signature", "body"] as const satisfies readonly SlotName[];

export const isFactName = (name: string): name is FactName => Object.hasOwn(FACTS, name);
export const isListName = (name: string): name is ListName => Object.hasOwn(LISTS, name);

/** What a kind's receivers demand be shown: its facts, lists and slots, by name. */
export function requiredOf(kind: Kind): { facts: FactName[]; lists: ListName[]; slots: SlotName[] } {
  const required = (def: { requiredIn: readonly Kind[] }) => def.requiredIn.includes(kind);
  return {
    facts: FACT_NAMES.filter((name) => required(FACTS[name])),
    lists: LIST_NAMES.filter((name) => required(LISTS[name])),
    slots: SLOT_NAMES.filter((name) => required(SLOTS[name])),
  };
}
