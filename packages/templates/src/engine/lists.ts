// A document's lists as rows (Confluence 24248323, section 4.1, the cells helper): the lines table in the document's
// own columns, the totals, the sender's identifiers, and a payslip's lists (payslip-lists.ts). A template styles them
// and never chooses them: the Discount column appears only when a line has a discount of its own, the Discount total
// only with a whole-invoice discount. Every cell is a fact, bound to its own field; the column names and the totals'
// names are eBill's words.
import { taxChoiceOf, taxWords } from "../documents/typed-tax.ts";
import type { Path } from "../failures.ts";
import type { RepeatNode } from "../nodes.ts";
import type { Box } from "./boxes.ts";
import { frameBox, textBox, type BuildContext } from "./context.ts";
import { payslipList } from "./payslip-lists.ts";
import { figuresBox, outer, tableBox, type TableColumn } from "./table.ts";
import { boundText, linesDiscounted, linesOfInput, type Written } from "./values.ts";

const NUMERIC_ROLES = ["quantity", "unitPrice", "discount", "tax", "lineTotal"];

/** eBill's name for a column by its role, as its Standard view says it; a column with no role by the document's own name. */
const HEADERS: Readonly<Record<string, string>> = {
  description: "Description",
  quantity: "Qty",
  unitPrice: "Unit price",
  discount: "Discount",
  tax: "Tax",
  lineTotal: "Amount",
};

/** A tax code eBill wrote ("au-gst:10"), as eBill says it: "GST 10%". Not a key fact, so drawn as words, not bound. */
const isTaxCode = (value: unknown): value is string => typeof value === "string" && taxChoiceOf(value) !== null;

/**
 * The document's columns as eBill's Standard view shows them: less a discount column no line uses, the tax and its code
 * where no line is taxed, and the code where every line has the same one (the tax total is named by it). None is a key
 * fact: a receiver demands each line's description and amount.
 */
function shownColumns(ctx: BuildContext): string[] {
  const items = linesOfInput(ctx.input);
  if (!items) return [];
  const roles = items.roles ?? {};
  const discount = linesDiscounted(ctx.input) ? [] : Object.entries(roles).flatMap(([column, role]) => (role === "discount" ? [column, `${column} %`] : []));
  const taxColumns = Object.entries(roles).flatMap(([column, role]) => (role === "tax" ? [column] : []));
  const taxed = items.rows.some((row) => taxColumns.some((column) => typeof row[column] === "number" && row[column] !== 0));
  const codes = items.columns.filter((column) => !roles[column] && items.rows.every((row) => row[column] === undefined || isTaxCode(row[column])));
  // One tax on every line names the tax total ("GST 10%", totals below): its column would only say it again.
  const oneTax = codes.filter((column) => new Set(items.rows.map((row) => row[column])).size === 1);
  const hidden = [...discount, ...(taxed ? oneTax : [...taxColumns, ...codes])];
  return items.columns.filter((column) => !hidden.includes(column));
}

/** Row `row`'s value in `column`: bound, money with its currency's mark; a tax code in words, unbound. */
function cellOf(ctx: BuildContext, row: number, column: string, value: unknown): Written | undefined {
  if (isTaxCode(value)) return { text: taxWords(value), markdown: false };
  return boundText(ctx.input, `lineItems.rows.${String(row)}.${column}`, "symbol");
}

function linesTable(node: RepeatNode, path: Path, ctx: BuildContext): Box | undefined {
  const items = linesOfInput(ctx.input);
  if (!items || items.rows.length === 0) return undefined;
  const shown = shownColumns(ctx);
  const roles = items.roles ?? {};
  const described = shown.find((column) => roles[column] === "description") ?? shown[0];
  const columns: TableColumn[] = shown.map((column) => ({
    key: column,
    label: HEADERS[roles[column] ?? ""] ?? column,
    numeric: NUMERIC_ROLES.includes(roles[column] ?? "") || items.rows.some((row) => typeof row[column] === "number"),
    fill: column === described,
    amount: roles[column] === "lineTotal",
    value: (row) => cellOf(ctx, row, column, items.rows[row]?.[column]),
  }));
  return tableBox(node, path, ctx, { name: "lines", entry: "line", columns, rows: items.rows.length });
}

/** The tax total's name: the lines' one tax as eBill says it ("GST 10%"), or "Tax" where they carry none or several. */
function taxName(ctx: BuildContext): string {
  const items = linesOfInput(ctx.input);
  const codes = new Set((items?.rows ?? []).flatMap((row) => Object.values(row).filter(isTaxCode)).filter((code) => code !== "none"));
  const [only] = codes;
  return codes.size === 1 && only !== undefined ? taxWords(only) : "Tax";
}

/** The totals the document has, each with eBill's name for it: subtotal, a whole-invoice discount, tax, and the total in its currency. */
function totals(node: RepeatNode, path: Path, ctx: BuildContext): Box | undefined {
  const document = ctx.input.document as { discount?: { percent?: number }; totalAmount?: { currency?: unknown } };
  const currency = typeof document.totalAmount?.currency === "string" ? ` ${document.totalAmount.currency}` : "";
  const rows = [
    { name: "Subtotal", field: "subtotalAmount" },
    { name: "Discount", field: document.discount?.percent === undefined ? "discount.amount" : "discount.percent" },
    { name: taxName(ctx), field: "taxAmount" },
    { name: `Total${currency}`, field: "totalAmount" },
  ];
  const figures = rows.flatMap(({ name, field }) => {
    const written = boundText(ctx.input, field, "symbol");
    return written ? [{ name, written, last: field === "totalAmount" }] : [];
  });
  return figuresBox(node, path, ctx, { name: "totals", figures });
}

/** An identifier's name as shown: the part of its key after the country, in capitals (`au:abn` is "ABN"). */
const identifierName = (key: string) => (key.split(":").at(-1) ?? key).toUpperCase();

function identifiers(node: RepeatNode, path: Path, ctx: BuildContext): Box | undefined {
  const base = outer(node, path);
  const issuer = (ctx.input.document as { issuer?: { identifiers?: Record<string, string> } }).issuer;
  const type = ctx.theme.type({ style: node.cells?.body ?? "small", colour: node.cells?.colour }, "small");
  const items = Object.keys(issuer?.identifiers ?? {}).flatMap((key) => {
    const origin = `${base.origin} (${key})`;
    const written = boundText(ctx.input, `issuer.identifiers.${key}`);
    const label = textBox(ctx, origin, { source: identifierName(key) }, type);
    const value = written && textBox(ctx, origin, { source: written.text, fact: { name: "identifiers", ...written.bind } }, type);
    if (!label || !value) return [];
    return [frameBox(origin, { direction: "row", gap: 4, columnGap: 4, align: "baseline", children: [label, value] })];
  });
  if (items.length === 0) return undefined;
  const inline = node.layout !== "stack";
  return frameBox(base.origin, { ...base, direction: inline ? "row" : "column", wrap: inline, gap: inline ? 2 : 2, rowGap: 2, columnGap: 12, children: items });
}

/** A list's repeat as rows, or undefined when the document has none of it. */
export function listBox(node: RepeatNode, path: Path, ctx: BuildContext): Box | undefined {
  if (node.list === "lines") return linesTable(node, path, ctx);
  if (node.list === "totals") return totals(node, path, ctx);
  if (node.list === "identifiers") return identifiers(node, path, ctx);
  return payslipList(node, path, ctx);
}
