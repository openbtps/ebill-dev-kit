// A paged flow, drawn (Confluence 24248323, section 6): every box moved and grown as the pager decided, a table's header
// row drawn again where the pager put it, and each frame a break cut drawn piece by piece, one piece per page. A frame
// that `slice`s continues: its border is open where it is cut, and its corners are rounded only where it starts and
// ends. One that `clone`s repeats its border and fill whole on every page, and its padding (the pager kept room for it).
import { childrenOf, type Box, type FrameBox, type Fragment } from "./boxes.ts";
import { edgesWithin, type Plan } from "./paginate.ts";
import { EPSILON, NO_EDGES, type Edges, type Sheets } from "./sheets.ts";

/** A copy of a box and all it holds, `dy` further down. */
function shifted(box: Box, dy: number): Box {
  if (box.kind === "frame") return { ...box, ay: box.ay + dy, children: box.children.map((child) => shifted(child, dy)), placed: [] };
  return { ...box, ay: box.ay + dy };
}

function move(box: Box, inherited: number, plan: Plan): void {
  const shift = plan.shift.get(box) ?? inherited;
  box.ay += shift;
  box.h += plan.grow.get(box) ?? 0;
  if (box.kind === "text") box.lineShift = plan.lineShift.get(box);
  for (const child of childrenOf(box)) move(child, shift, plan);
}

/** Moves and grows every box in `root` as `plan` says, and draws each repeated header row in its table. */
export function applyPlan(root: Box, plan: Plan): void {
  const repeated = plan.headers.map(({ table, cells, dy }) => ({ table, copies: cells.map((cell) => shifted(cell, dy)) }));
  move(root, 0, plan);
  for (const { table, copies } of repeated) table.children.push(...copies);
}

const decorated = (box: FrameBox) => box.fill !== undefined || Object.values(box.borders).some((border) => border !== undefined);

function fragmentsOf(box: FrameBox, sheets: Sheets, edges: Edges, [first, last]: [number, number]): Fragment[] {
  const fragments: Fragment[] = [];
  for (let page = first; page <= last; page++) {
    const top = page === first ? box.ay : sheets.flowTop(page) + edges.top;
    const bottom = page === last ? box.ay + box.h : sheets.flowBottom(page) - edges.bottom;
    if (bottom - top > EPSILON) fragments.push({ y: top, h: bottom - top, first: page === first, last: page === last });
  }
  return fragments;
}

/** Marks each decorated frame a break cuts with its pieces, page by page. */
export function cutFrames(box: Box, sheets: Sheets, edges: Edges = NO_EDGES): void {
  if (box.kind === "frame" && decorated(box)) {
    const pages: [number, number] = [sheets.pageOf(box.ay), sheets.pageOf(box.ay + box.h - 2 * EPSILON)];
    if (pages[1] > pages[0]) box.fragments = fragmentsOf(box, sheets, edges, pages);
  }
  const inner = edgesWithin(box, edges);
  for (const child of childrenOf(box)) cutFrames(child, sheets, inner);
}

/** The frame as drawn on one page: the piece's place, and for a slice, its border and corners only where it starts or ends. */
export function pieceOf(box: FrameBox, fragment: Fragment): FrameBox {
  const piece = { ...box, ay: fragment.y, h: fragment.h, fragments: undefined };
  if (box.cut === "clone") return piece;
  const { top, right, bottom, left } = box.borders;
  const corners = typeof box.radius === "number" ? [box.radius, box.radius, box.radius, box.radius] : box.radius;
  return {
    ...piece,
    borders: { left, right, ...(fragment.first ? { top } : {}), ...(fragment.last ? { bottom } : {}) },
    radius: corners && [
      fragment.first ? (corners[0] ?? 0) : 0,
      fragment.first ? (corners[1] ?? 0) : 0,
      fragment.last ? (corners[2] ?? 0) : 0,
      fragment.last ? (corners[3] ?? 0) : 0,
    ],
  };
}
