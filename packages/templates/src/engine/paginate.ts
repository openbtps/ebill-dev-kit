// Breaking the flow into pages (Confluence 24248323, section 6). The flow is laid out once as one long column; the pager
// then walks it and moves down whatever a page's end would cut, never anything else. It breaks between the parts of a
// column (the layout's top-level parts among them), between the rows of a grid or a table (a row that fits on a page is
// never cut; one taller than a page is broken cell by cell, side by side), and between the lines of a long text (never
// leaving one line alone on either side). A frame that keeps together moves whole; one that keeps with the next moves
// with the start of what follows. A table's header row is drawn again at the top of each page the table continues on,
// and never ends a page alone. Nothing is measured again: a part moves, and the frames around it grow by as much.
import { insetsOf, type Box, type FrameBox, type TextBox } from "./boxes.ts";
import { EPSILON, NO_EDGES, type Edges, type Sheets } from "./sheets.ts";

/** What the pager decided: each box's move down (what it holds moves with it), each frame's growth, each line's move. */
export interface Plan {
  shift: Map<Box, number>;
  grow: Map<Box, number>;
  lineShift: Map<TextBox, number[]>;
  /** A table's header row, drawn again `dy` further down at the top of a page. */
  headers: { table: FrameBox; cells: Box[]; dy: number }[];
  /** Pieces no page holds, by node. */
  overflow: Box[];
}

/** A frame that draws nothing: a space between blocks, which nothing is kept with. */
const blank = (box: Box) => box.kind === "frame" && box.children.length === 0 && box.fill === undefined && Object.keys(box.borders).length === 0;

type Mode = "whole" | "column" | "rows" | "lines";

/** The fewest lines of a text a break leaves on either side of it, counting only lines that draw something. */
const LEAST_LINES = 2;

/** The indexes of a text's lines that draw something (a blank line between paragraphs draws nothing). */
const inked = (box: TextBox) => box.lines.flatMap((line, at) => (line.runs.some((run) => run.text.trim() !== "") ? [at] : []));

/** Cells side by side: each run of children whose heights overlap, top to bottom. */
export function rowsOf(children: readonly Box[]): Box[][] {
  const rows: Box[][] = [];
  let bottom = -Infinity;
  for (const box of [...children].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    if (row && box.y < bottom - EPSILON) {
      row.push(box);
      bottom = Math.max(bottom, box.y + box.h);
    } else {
      rows.push([box]);
      bottom = box.y + box.h;
    }
  }
  return rows;
}

const topOf = (row: readonly Box[]) => Math.min(...row.map((box) => box.y));
const bottomOf = (row: readonly Box[]) => Math.max(...row.map((box) => box.y + box.h));

function modeOf(box: Box, room: number): Mode {
  if (box.kind === "text") return inked(box).length >= 2 * LEAST_LINES ? "lines" : "whole";
  if (box.kind !== "frame" || box.layout === "free" || box.children.length === 0) return "whole";
  if (box.keepTogether === true && box.h <= room + EPSILON) return "whole";
  return box.layout === "stack" && box.direction === "column" ? "column" : "rows";
}

/** A frame's edges as a cloned frame repeats them on every page it runs over: its padding and border, top and bottom. */
export function edgesWithin(box: Box, edges: Edges): Edges {
  if (box.kind !== "frame" || box.cut !== "clone") return edges;
  const [top, , bottom] = insetsOf(box);
  return { top: edges.top + top, bottom: edges.bottom + bottom };
}

export class Pager {
  readonly plan: Plan = { shift: new Map(), grow: new Map(), lineShift: new Map(), headers: [], overflow: [] };

  private readonly sheets: Sheets;

  constructor(sheets: Sheets) {
    this.sheets = sheets;
  }

  private roomAt(y: number, edges: Edges): number {
    return this.sheets.room(this.sheets.pageOf(y), edges);
  }

  /** How tall the start of a box is that must not be parted from its top: its first row, its first lines, or all of it. */
  head(box: Box, room: number): number {
    const mode = modeOf(box, room);
    if (mode === "whole" || box.kind === "image" || box.kind === "shape" || box.kind === "repeat") return box.h;
    if (box.kind === "text") return Math.min(box.h, ((inked(box)[LEAST_LINES - 1] ?? 0) + 1) * box.lineHeight);
    const [first] = box.children;
    if (mode === "column") return first ? Math.min(box.h, this.columnHead(box, first, room)) : box.h;
    const rows = rowsOf(box.children);
    const [top, next] = rows;
    if (!top) return box.h;
    if (box.header === true && next) return bottomOf(next);
    if (bottomOf(top) - topOf(top) <= room + EPSILON) return bottomOf(top);
    return Math.max(...top.map((cell) => cell.y + this.head(cell, room)));
  }

  /** A column's start: its first part, and when that is a label (fixed words), the start of what it labels too. */
  private columnHead(box: FrameBox, first: Box, room: number): number {
    const second = box.children[1];
    const label = first.kind === "text" && first.content.fact === undefined;
    return label && second ? second.y + this.head(second, room) : first.y + this.head(first, room);
  }

  /** Pages `box`, drawn `shift` further down than laid out; how much further down its end now is. */
  flow(box: Box, shift: number, edges: Edges = NO_EDGES): number {
    this.plan.shift.set(box, shift);
    const top = box.ay + shift;
    if (this.sheets.fits(top, box.h, edges)) return 0;
    const room = this.roomAt(top, edges);
    const mode = modeOf(box, room);
    if (mode === "whole") return this.moveWhole(box, shift, edges);
    const head = this.head(box, room);
    const moved = head <= room + EPSILON ? this.sheets.fitAt(top, head, edges) - top : 0;
    this.plan.shift.set(box, shift + moved);
    const inner = edgesWithin(box, edges);
    const grown =
      box.kind === "text"
        ? this.flowLines(box, shift + moved, inner)
        : mode === "column"
          ? this.flowColumn(box as FrameBox, shift + moved, inner)
          : this.flowRows(box as FrameBox, shift + moved, inner);
    this.grow(box, grown);
    return moved + grown;
  }

  private grow(box: Box, by: number): void {
    if (by > 0) this.plan.grow.set(box, (this.plan.grow.get(box) ?? 0) + by);
  }

  private moveWhole(box: Box, shift: number, edges: Edges): number {
    const top = box.ay + shift;
    const at = this.sheets.fitAt(top, box.h, edges);
    if (box.h > this.roomAt(at, edges) + EPSILON) this.plan.overflow.push(box);
    this.plan.shift.set(box, shift + at - top);
    return at - top;
  }

  private flowColumn(box: FrameBox, shift: number, edges: Edges): number {
    let moved = 0;
    box.children.forEach((child, at) => {
      let own = shift + moved;
      const next = box.children.slice(at + 1).find((after) => !blank(after));
      if (child.keepWithNext === true && next) {
        const top = child.ay + own;
        const need = next.y + this.head(next, this.roomAt(top, edges)) - child.y;
        if (!this.sheets.fits(top, need, edges) && need <= this.roomAt(top, edges) + EPSILON) {
          const by = this.sheets.fitAt(top, need, edges) - top;
          moved += by;
          own += by;
        }
      }
      moved += this.flow(child, own, edges);
    });
    return moved;
  }

  private flowRows(box: FrameBox, shift: number, edges: Edges): number {
    const rows = rowsOf(box.children);
    const header = box.header === true && rows.length > 1 ? rows[0] : undefined;
    let moved = 0;
    for (const row of rows) {
      const own = shift + moved;
      const [first, last] = [topOf(row), bottomOf(row)];
      const top = box.ay + first + own;
      const height = last - first;
      if (this.sheets.fits(top, height, edges) || height > this.roomAt(top, edges) + EPSILON) {
        moved += this.sideBySide(row, own, height, edges);
        continue;
      }
      const repeated = header && row !== header ? bottomOf(header) - topOf(header) + box.rowGap : 0;
      const at = this.sheets.fitAt(top, repeated + height, edges);
      if (repeated > 0) this.plan.headers.push({ table: box, cells: header ?? [], dy: at - (box.ay + topOf(header ?? [])) });
      for (const cell of row) this.plan.shift.set(cell, own + at + repeated - top);
      moved += at + repeated - top;
    }
    return moved;
  }

  /** Cells side by side, each paged on its own; cells that ran the row's full height run its new height. */
  private sideBySide(row: readonly Box[], shift: number, height: number, edges: Edges): number {
    const grown = row.map((cell) => this.flow(cell, shift, edges));
    const most = Math.max(0, ...grown);
    row.forEach((cell, at) => {
      if (Math.abs(cell.h - height) < 0.5) this.stretch(cell, most - (grown[at] ?? 0));
    });
    return most;
  }

  /** Grows `box` by `by`, and with it whatever inside it runs its full height (a row's stretched cells). */
  stretch(box: Box, by: number): void {
    if (by <= EPSILON) return;
    this.grow(box, by);
    if (box.kind !== "frame" || (box.layout === "stack" && box.direction === "column")) return;
    const [top, , bottom] = insetsOf(box);
    for (const child of box.children) if (Math.abs(child.h - (box.h - top - bottom)) < 0.5) this.stretch(child, by);
  }

  private flowLines(box: TextBox, shift: number, edges: Edges): number {
    const lines = (forced: ReadonlySet<number>) => {
      const shifts: number[] = [];
      let moved = 0;
      box.lines.forEach((_, at) => {
        const y = box.ay + shift + at * box.lineHeight + moved;
        const to = forced.has(at) ? this.sheets.nextTop(y, edges) : this.sheets.fitAt(y, box.lineHeight, edges);
        moved += to - y;
        shifts.push(moved);
      });
      return shifts;
    };
    let shifts = lines(new Set());
    // A break that would leave fewer than the least lines after it moves up, so that they go together.
    const tail = inked(box).at(-LEAST_LINES) ?? 0;
    const last = shifts.at(-1) ?? 0;
    if (tail > 0 && last > (shifts[tail] ?? 0) + EPSILON) shifts = lines(new Set([tail]));
    this.plan.lineShift.set(box, shifts);
    return shifts.at(-1) ?? 0;
  }
}
