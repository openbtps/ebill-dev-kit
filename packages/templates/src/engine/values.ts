// What a document says, as a compiled template shows it (Confluence 24248323, sections 4.1 and 4.3): each fact's value
// written as the receiver writes it (@btps/sdk's own `boundValue` and `writtenValue`), with the binding a BoundView
// carries; eBill's own words beside the signed fields (the Ebill addresses, a recipient's email); and whether each of
// eBill's conditions holds. eBill writes every value: a template only names the fact and how money or a date is written.
import { boundValue, writtenValue, type BTPBoundViewElement, type BoundValue } from "@btps/sdk/boundview";
import { symbolOf } from "../documents/typed-money.ts";
import { FACTS, isFactName, type Kind } from "../facts.ts";
import type { FieldFormat } from "../nodes.ts";
import type { SampleLogo } from "../samples/types.ts";

export type Bind = Extract<BTPBoundViewElement, { type: "text" }>["bind"];
export type BindFormat = NonNullable<Bind["format"]>;
type Doc = Record<string, unknown>;

/** A document to compile: as eBill sends it over BTPS 1.2, with what eBill draws beside its signed fields. */
export interface CompileInput {
  kind: Kind;
  document: object;
  sender: { ebillAddress: string };
  recipient: { ebillAddress?: string | undefined; email?: string | undefined };
  logo?: SampleLogo | undefined;
}

/** A value to draw: its words, and the binding it is drawn under (none for eBill's own words). */
export interface Written {
  text: string;
  bind?: { field: string; format?: BindFormat | undefined } | undefined;
  /** Markdown, whose marks are not drawn as themselves (a document's notes). */
  markdown: boolean;
}

const DATES = { short: "d MMM yyyy", long: "d MMMM yyyy", numeric: "dd/MM/yyyy" } as const;

/**
 * The BoundView format a value is written in: money by `style` (symbol, code or plain), a date, a percentage. Money as eBill
 * writes it everywhere (its Standard view, Compose, the app): the currency's own mark before the amount ("A$1,250.00",
 * "NZ$", "£", "CHF "; packages/domain/documents, typed-money.ts), a comma between thousands and a point before the cents,
 * until Send passes the sender's preferences.
 */
export function formatOf(value: BoundValue, style: FieldFormat | undefined): BindFormat | undefined {
  if (value.kind === "money") {
    const affix = style === "plain" ? {} : style === "code" ? { suffix: ` ${value.currency}` } : { prefix: symbolOf(value.currency) };
    return { money: { group: ",", decimal: ".", ...affix } };
  }
  if (value.kind === "date") return { date: style === "long" || style === "numeric" ? DATES[style] : DATES.short };
  if (value.kind === "percent") return { percent: { decimals: value.basisPoints % 100 === 0 ? 0 : value.basisPoints % 10 === 0 ? 1 : 2, decimal: "." } };
  return undefined;
}

/** A receipt's way of payment, as Compose names it (web kinds/kind-text.ts): words, not the code BTPS carries. */
const METHOD_WORDS: Readonly<Record<string, string>> = { card: "Card", bank_transfer: "Bank transfer", cash: "Cash", other: "Other" };

/**
 * `field` of the document, written as the receiver writes it, or undefined when the document does not carry it. A
 * receipt's way of payment that is one of eBill's codes is said in words, unbound: it is not a key fact.
 */
export function boundText(input: CompileInput, field: string, style?: FieldFormat): Written | undefined {
  const doc = input.document as Doc;
  const method = field === "payment.method" ? (doc.payment as { method?: unknown } | undefined)?.method : undefined;
  if (typeof method === "string" && Object.hasOwn(METHOD_WORDS, method)) return { text: METHOD_WORDS[method] ?? method, markdown: false };
  const value = boundValue(doc, field);
  if (value === undefined) return undefined;
  const format = formatOf(value, style);
  const text = writtenValue(value, { field, ...(format ? { format } : {}) });
  if (text === "") return undefined;
  const source = field === "description" ? doc.description : field === "body.content" ? doc.body : undefined;
  const markdown = typeof source === "object" && source !== null && (source as { format?: unknown }).format === "markdown";
  return { text, bind: { field, format }, markdown };
}

/** eBill's own words for the facts BTPS names no field for. */
function ownWords(fact: string, input: CompileInput): string | undefined {
  if (fact === "sender.ebillAddress") return input.sender.ebillAddress;
  if (fact === "recipient.ebillAddress") return input.recipient.ebillAddress;
  if (fact === "recipient.email") return input.recipient.email;
  return undefined;
}

/** A fact of the catalogue as drawn for this document, or undefined when the document does not have it. */
export function factText(fact: string, style: FieldFormat | undefined, input: CompileInput): Written | undefined {
  if (!isFactName(fact)) return undefined;
  const def = FACTS[fact];
  if (!(def.kinds as readonly string[]).includes(input.kind)) return undefined;
  if (def.bind === null) {
    const words = ownWords(fact, input);
    return words ? { text: words, markdown: false } : undefined;
  }
  return boundText(input, def.bind, style);
}

const lineItems = (input: CompileInput) =>
  (input.document as { lineItems?: { columns: string[]; roles?: Record<string, string>; rows: Record<string, unknown>[] } }).lineItems;

/** Whether any line has a discount of its own: a Discount column with an amount in it. */
export function linesDiscounted(input: CompileInput): boolean {
  const items = lineItems(input);
  if (!items) return false;
  const columns = Object.entries(items.roles ?? {}).flatMap(([column, role]) => (role === "discount" ? [column] : []));
  return items.rows.some((row) => columns.some((column) => typeof row[column] === "number" && row[column] !== 0));
}

export const linesOfInput = lineItems;

const PAYSLIP_TABLES = ["earnings", "deductions", "contributions", "leave"];

/** Whether the document has a list, a slot or a fact, by its name (an empty list is none). */
function has(name: string, input: CompileInput): boolean {
  const doc = input.document as Doc;
  if (name === "lines") return (lineItems(input)?.rows.length ?? 0) > 0;
  if (name === "logo") return input.logo !== undefined;
  if (name === "identifiers") return Object.keys((doc.issuer as { identifiers?: object } | undefined)?.identifiers ?? {}).length > 0;
  if (name === "totals") return doc.totalAmount !== undefined;
  return hasPart(name, input) ?? factText(name, undefined, input) !== undefined;
}

/** Whether the document has a payslip's list, a signature or a body; undefined for any other name. */
function hasPart(name: string, input: CompileInput): boolean | undefined {
  const doc = input.document as Doc;
  if (PAYSLIP_TABLES.includes(name)) return Array.isArray(doc[name]) && doc[name].length > 0;
  if (name === "yearToDate") return Object.keys((doc.yearToDate as object | undefined) ?? {}).length > 0;
  if (name === "signature") return (doc.signatory as { visualSignature?: unknown } | undefined)?.visualSignature !== undefined;
  if (name === "body") return boundText(input, "body.content") !== undefined;
  return undefined;
}

/** A page of a paged document, from 0, and how many it has. */
export interface PageAt {
  index: number;
  count: number;
}

/** A bill that charges tax: "Tax invoice" is said only then, as eBill's Standard view says it. */
function taxed(input: CompileInput): boolean {
  const tax = (input.document as Doc).taxAmount as { amount?: unknown } | undefined;
  return typeof tax?.amount === "number" && tax.amount !== 0;
}

/**
 * Whether `when` holds for this document: on `page`, for a page region or page art; in the flow, which is laid out
 * before it is paged, a page condition holds as on a document's one page (first and last, never the rest).
 */
export function holds(when: string | undefined, input: CompileInput, page?: PageAt): boolean {
  if (when === undefined) return true;
  const [prefix, name = ""] = when.split(":");
  if (prefix === "has") return has(name, input);
  if (prefix === "kind") return name === input.kind;
  if (when === "lines:discounted") return linesDiscounted(input);
  if (when === "invoice:discounted") return (input.document as Doc).discount !== undefined;
  if (when === "document:taxed") return taxed(input);
  if (when === "document:email-recipient") return input.recipient.ebillAddress === undefined && input.recipient.email !== undefined;
  if (!page) return when === "page:first" || when === "page:last";
  if (when === "page:first") return page.index === 0;
  if (when === "page:last") return page.index === page.count - 1;
  return when === "page:rest" && page.index > 0;
}
