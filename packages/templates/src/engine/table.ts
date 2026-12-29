// A document's list drawn as a table or as named figures (Confluence 24248323, section 4.1, the cells helper): the
// columns and the names are eBill's, the template styles them. Every cell is a fact, bound to its own field; a header
// and a figure's name are eBill's words. Shared by the bills' lists (lists.ts) and the payslip's (payslip-lists.ts).
import type { Path } from "../failures.ts";
import type { Border } from "../node-parts.ts";
import type { RepeatNode } from "../nodes.ts";
import { UNPLACED, type Box, type FrameBox } from "./boxes.ts";
import { frameBox, originOf, textBox, type BuildContext } from "./context.ts";
import type { TypeNode } from "./theme.ts";
import type { Written } from "./values.ts";

const DEFAULT_CELL_PADDING: [number, number, number, number] = [6, 8, 6, 8];

/** What a list's repeat keeps of its node: where it is and how it is sized and placed. */
export const outer = (node: RepeatNode, path: Path) => ({
  origin: originOf(node.id, path),
  id: node.id,
  size: node.size ?? {},
  place: node.place,
  at: node.at,
  cell: node.cell,
  ...UNPLACED,
});

export function ruleOf(node: RepeatNode): Border | undefined {
  if (!node.rules) return undefined;
  return { width: node.rules.width, style: node.rules.dash ? "dashed" : "solid", colour: node.rules.colour };
}

/** One cell: its padding, its rule beneath, its stripe (or the header's fill), and what it says (nothing for an empty cell). */
function cellOf(
  origin: string,
  node: RepeatNode,
  ctx: BuildContext,
  content: Box | undefined,
  parts: { end: boolean; striped: boolean; header?: boolean },
): FrameBox {
  const rule = ruleOf(node);
  return frameBox(origin, {
    padding: node.cells?.padding === undefined ? DEFAULT_CELL_PADDING : ctx.theme.spacing(node.cells.padding),
    borders: rule ? { bottom: rule } : {},
    fill: parts.header === true ? node.cells?.headerFill : parts.striped ? node.stripes : undefined,
    align: parts.end ? "end" : "stretch",
    children: content ? [content] : [],
  });
}

/** A table's column: eBill's name for it, whether it holds figures (set end-aligned), whether it takes what room is left. */
export interface TableColumn {
  key: string;
  label: string;
  numeric: boolean;
  fill: boolean;
  /** The column of each entry's amount (a line's total, an earning's amount): set in `cells.amount` where a template names one. */
  amount?: boolean;
  /** Row `row`'s value in this column, written as the receiver writes it; undefined for an empty cell. */
  value: (row: number) => Written | undefined;
}

/** A list as a table: a header row when the template asks for one, then a row for each entry, sized as a browser would. */
export interface TableList {
  /** The list's catalogue name, which every cell's fact is drawn as. */
  name: string;
  /** What one entry is called where a failure names its cell ("line 3, Amount"). */
  entry: string;
  columns: TableColumn[];
  rows: number;
}

/** The style a column's values are set in: words in the body's; figures in the figures', an entry's amount in its own. */
function cellStyle(node: RepeatNode, column: TableColumn): string | undefined {
  if (!column.numeric) return node.cells?.body;
  return (column.amount === true ? node.cells?.amount : undefined) ?? node.cells?.figures ?? node.cells?.body;
}

export function tableBox(node: RepeatNode, path: Path, ctx: BuildContext, list: TableList): FrameBox {
  const base = outer(node, path);
  const cells: FrameBox[] = [];
  const style = (fallback: string, own?: string): TypeNode => ({ style: own ?? fallback, colour: node.cells?.colour });
  if (node.header) {
    for (const column of list.columns) {
      const origin = `${base.origin} (header, ${column.key})`;
      const label = textBox(ctx, origin, { source: column.label }, ctx.theme.type(style("small", node.cells?.header), "small"));
      cells.push({ ...cellOf(origin, node, ctx, label, { end: column.numeric, striped: false, header: true }), narrow: true });
    }
  }
  for (let row = 0; row < list.rows; row++) {
    for (const column of list.columns) {
      const origin = `${base.origin} (${list.entry} ${String(row + 1)}, ${column.key})`;
      const written = column.value(row);
      const type = ctx.theme.type(style("body", cellStyle(node, column)), "body");
      const text = written && textBox(ctx, origin, { source: written.text, fact: { name: list.name, ...written.bind } }, type);
      cells.push(cellOf(origin, node, ctx, text, { end: column.numeric, striped: node.stripes !== undefined && row % 2 === 1 }));
    }
  }
  return frameBox(base.origin, {
    ...base,
    layout: "grid",
    table: true,
    header: node.header === true,
    columns: list.columns.map((column) => (column.fill ? "1fr" : "auto")),
    children: cells,
  });
}

/** A named figure: eBill's name for it, its value, and whether it is the list's last word (a total). */
export interface Figure {
  name: string;
  written: Written | undefined;
  last: boolean;
}

/** Named figures, one a row (or side by side, `inline`): the totals, a payslip's year to date. */
export function figuresBox(node: RepeatNode, path: Path, ctx: BuildContext, list: { name: string; figures: Figure[] }): FrameBox | undefined {
  const base = outer(node, path);
  const rule = ruleOf(node);
  const rows = list.figures.map(({ name, written, last }) => {
    const origin = `${base.origin} (${name})`;
    // The last (a total) is named in its figure's own style, as it is set apart.
    const figureStyle = last ? (node.cells?.figures ?? "figures") : (node.cells?.body ?? "body");
    const label = textBox(
      ctx,
      origin,
      { source: name },
      ctx.theme.type({ style: last ? figureStyle : (node.cells?.body ?? "body"), colour: node.cells?.colour }, "body"),
    );
    const figure =
      written && textBox(ctx, origin, { source: written.text, fact: { name: list.name, ...written.bind } }, ctx.theme.type({ style: figureStyle }, "body"));
    return frameBox(origin, {
      direction: "row",
      justify: "between",
      align: "baseline",
      gap: 16,
      columnGap: 16,
      padding: node.cells?.padding === undefined ? [4, 0, 4, 0] : ctx.theme.spacing(node.cells.padding),
      borders: last && rule ? { top: rule } : {},
      children: [label, figure].filter((box) => box !== undefined),
    });
  });
  if (rows.length === 0) return undefined;
  const inline = node.layout === "inline";
  return frameBox(base.origin, { ...base, direction: inline ? "row" : "column", wrap: inline, columnGap: 24, children: rows });
}
