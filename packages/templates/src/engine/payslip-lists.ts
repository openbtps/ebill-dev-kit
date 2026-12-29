// A payslip's lists (Confluence 24248323, sections 4.1 and 7): earnings, deductions, contributions and leave as tables
// in their own columns, and the year to date as named figures. The columns are eBill's (`LISTS`), shown when an entry
// has a value in them; an entry's category is a code (`au:penalty`), so it is shown only when an entry has no words of
// its own to stand for it. Every cell is a fact bound to its own field; the names are eBill's words.
import { LISTS } from "../facts.ts";
import type { Path } from "../failures.ts";
import type { RepeatNode } from "../nodes.ts";
import type { Box } from "./boxes.ts";
import type { BuildContext } from "./context.ts";
import { figuresBox, tableBox, type TableColumn } from "./table.ts";
import { boundText } from "./values.ts";

type TableList = "earnings" | "deductions" | "contributions" | "leave";

const TABLES: readonly TableList[] = ["earnings", "deductions", "contributions", "leave"];

/** eBill's name for each column, and whether it holds figures. */
const COLUMNS: Readonly<Record<string, { label: string; numeric?: boolean }>> = {
  description: { label: "Description" },
  category: { label: "Category" },
  rate: { label: "Rate", numeric: true },
  rateUnit: { label: "Per" },
  quantity: { label: "Quantity", numeric: true },
  amount: { label: "Amount", numeric: true },
  payee: { label: "Paid to" },
  fund: { label: "Fund" },
  unit: { label: "Unit" },
  balance: { label: "Balance", numeric: true },
  accrued: { label: "Accrued", numeric: true },
  taken: { label: "Taken", numeric: true },
};

/** The column that takes the room left: the entry's words, else the fund, else its category. */
const FILLS = ["description", "fund", "category"];

const ENTRY: Record<TableList, string> = { earnings: "earning", deductions: "deduction", contributions: "contribution", leave: "leave entry" };

/** eBill's names for the year-to-date figures BTPS names; any other is shown by its own key. */
const YEAR_TO_DATE: Readonly<Record<string, string>> = { gross: "Gross", taxWithheld: "Tax withheld", net: "Net", super: "Super" };

const isTableList = (name: string | undefined): name is TableList => (TABLES as readonly (string | undefined)[]).includes(name);

function table(node: RepeatNode, path: Path, ctx: BuildContext, list: TableList): Box | undefined {
  const entries = (ctx.input.document as Record<string, unknown>)[list];
  const rows = Array.isArray(entries) ? entries.length : 0;
  if (rows === 0) return undefined;
  const all = Object.entries(LISTS[list].columns).map(([key, pattern]): TableColumn => {
    const field = (row: number) => pattern.replace("#", String(row));
    return {
      key,
      label: COLUMNS[key]?.label ?? key,
      numeric: COLUMNS[key]?.numeric ?? false,
      fill: false,
      value: (row) => boundText(ctx.input, field(row), "symbol"),
    };
  });
  const filled = (column: TableColumn) => Array.from({ length: rows }, (_, row) => row).some((row) => column.value(row) !== undefined);
  const described = all.find((column) => column.key === "description");
  const everyDescribed = described !== undefined && Array.from({ length: rows }, (_, row) => row).every((row) => described.value(row) !== undefined);
  const shown = all.filter((column) => filled(column) && !(column.key === "category" && everyDescribed));
  const fill = FILLS.find((key) => shown.some((column) => column.key === key));
  const columns = shown.map((column) => ({ ...column, fill: column.key === fill }));
  return tableBox(node, path, ctx, { name: list, entry: ENTRY[list], columns, rows });
}

function yearToDate(node: RepeatNode, path: Path, ctx: BuildContext): Box | undefined {
  const totals = (ctx.input.document as { yearToDate?: Record<string, unknown> }).yearToDate ?? {};
  const figures = Object.keys(totals).flatMap((key) => {
    const written = boundText(ctx.input, `yearToDate.${key}`, "symbol");
    return written ? [{ name: YEAR_TO_DATE[key] ?? key, written, last: false }] : [];
  });
  return figuresBox(node, path, ctx, { name: "yearToDate", figures });
}

/** A payslip's list by its repeat, or undefined when the document has none of it (or it is no payslip list). */
export function payslipList(node: RepeatNode, path: Path, ctx: BuildContext): Box | undefined {
  if (ctx.input.kind !== "payslip") return undefined;
  if (isTableList(node.list)) return table(node, path, ctx, node.list);
  if (node.list === "yearToDate") return yearToDate(node, path, ctx);
  return undefined;
}
