// `stack` frames, as CSS flexbox lays them out: one after another in a column or a row, `gap` apart, aligned across and
// justified along. In a row, children take their content's width, `fill` ones share what is left, and when the row is
// too narrow its children shrink toward their narrowest (a long name wraps) before anything overflows; with `wrap`, the
// row breaks into lines instead. A frame given a height (stretched) shares the extra among children that `fill`.
import type { Box, FrameBox, Laying } from "./boxes.ts";

type Align = NonNullable<FrameBox["align"]>;

const offsetOf = (align: Align, free: number) => (align === "centre" ? free / 2 : align === "end" ? free : 0);

/** Where each child starts along the main axis, and the space after each, by `justify`. */
function justified(justify: FrameBox["justify"], free: number, count: number): { lead: number; between: number } {
  if (free <= 0 || count === 0) return { lead: 0, between: 0 };
  if (justify === "centre") return { lead: free / 2, between: 0 };
  if (justify === "end") return { lead: free, between: 0 };
  if (justify === "between") return count > 1 ? { lead: 0, between: free / (count - 1) } : { lead: 0, between: 0 };
  if (justify === "around") return { lead: free / count / 2, between: free / count };
  return { lead: 0, between: 0 };
}

export function layColumn(box: FrameBox, width: number, height: number | undefined, laying: Laying): number {
  const children = box.children;
  const align = box.align ?? "stretch";
  for (const child of children) laying.lay(child, laying.widthIn(child, width, align === "stretch" || align === "baseline"), laying.ownHeight(child, height));
  const gaps = Math.max(0, children.length - 1) * box.rowGap;
  let total = children.reduce((sum, child) => sum + child.h, 0) + gaps;
  const fills = children.filter((child) => child.size.height === "fill");
  if (height !== undefined && height > total && fills.length > 0) {
    const share = (height - total) / fills.length;
    for (const child of fills) laying.lay(child, child.w, child.h + share);
    total = height;
  }
  const { lead, between } = justified(box.justify, height === undefined ? 0 : height - total, children.length);
  let y = lead;
  for (const child of children) {
    child.y = y;
    child.x = offsetOf(align, width - child.w);
    y += child.h + box.rowGap + between;
  }
  return Math.max(total, height ?? 0);
}

const grows = (child: Box) => child.size.width === "fill" || (child.kind === "shape" && child.shape.grow === true);
const fixedWidth = (child: Box) => typeof child.size.width === "number" || (typeof child.size.width === "string" && child.size.width.endsWith("%"));

/** Each child's width in a row `room` wide: content widths, the rest shared by those that fill, shrunk when too wide. */
function rowWidths(line: readonly Box[], room: number, gap: number, laying: Laying): number[] {
  const widths = line.map((child) => (grows(child) ? 0 : laying.widthIn(child, room, false)));
  let free = room - widths.reduce((sum, width) => sum + width, 0) - Math.max(0, line.length - 1) * gap;
  const growing = line.flatMap((child, at) => (grows(child) ? [at] : []));
  if (free > 0 && growing.length > 0) for (const at of growing) widths[at] = (widths[at] ?? 0) + free / growing.length;
  for (let round = 0; free < -0.01 && round < 8; round++) {
    const shrinkable = line.flatMap((child, at) => (!fixedWidth(child) && (widths[at] ?? 0) > laying.intrinsic(child).min + 0.01 ? [at] : []));
    const weight = shrinkable.reduce((sum, at) => sum + (widths[at] ?? 0), 0);
    if (weight === 0) break;
    for (const at of shrinkable) {
      const child = line[at];
      const width = widths[at] ?? 0;
      if (child) widths[at] = Math.max(laying.intrinsic(child).min, width + (free * width) / weight);
    }
    free = room - widths.reduce((sum, width) => sum + width, 0) - Math.max(0, line.length - 1) * gap;
  }
  return free < -0.01 ? belowNarrowest(line, widths, free) : widths;
}

/**
 * Still too wide at every child's narrowest: the widest children that may shrink are cut down to one width, as little
 * as the row needs, and their words break; a short label beside a long address keeps its own width.
 */
function belowNarrowest(line: readonly Box[], widths: number[], free: number): number[] {
  const flexible = line.flatMap((child, at) => (fixedWidth(child) ? [] : [at]));
  const target = flexible.reduce((sum, at) => sum + (widths[at] ?? 0), 0) + free;
  if (target <= 0) return widths.map((width, at) => (flexible.includes(at) ? 0 : width));
  const within = (level: number) => flexible.reduce((sum, at) => sum + Math.min(widths[at] ?? 0, level), 0);
  let [low, high] = [0, Math.max(0, ...flexible.map((at) => widths[at] ?? 0))];
  for (let step = 0; step < 40; step++) {
    const level = (low + high) / 2;
    if (within(level) > target) high = level;
    else low = level;
  }
  return widths.map((width, at) => (flexible.includes(at) ? Math.min(width, low) : width));
}

/** A wrapping row's lines: as many children on each as their content widths allow. */
function linesOf(children: readonly Box[], room: number, gap: number, laying: Laying): Box[][] {
  const lines: Box[][] = [];
  let used = 0;
  for (const child of children) {
    const width = grows(child) ? laying.intrinsic(child).min : laying.widthIn(child, room, false);
    const line = lines.at(-1);
    if (line && used + gap + width <= room + 0.01) {
      line.push(child);
      used += gap + width;
    } else {
      lines.push([child]);
      used = width;
    }
  }
  return lines;
}

/** Places one line of a row at `top`, aligned across `height`, and returns its height. */
function layLine(box: FrameBox, line: readonly Box[], room: number, top: number, height: number | undefined, laying: Laying): number {
  const widths = rowWidths(line, room, box.columnGap, laying);
  line.forEach((child, at) => {
    laying.lay(child, widths[at] ?? 0, laying.ownHeight(child, height));
  });
  const tallest = Math.max(0, ...line.map((child) => child.h));
  const lineHeight = height ?? tallest;
  const align = box.align ?? "stretch";
  for (const child of line) if (align === "stretch" && child.kind === "frame" && laying.ownHeight(child) === undefined) laying.lay(child, child.w, lineHeight);
  const baseline = Math.max(0, ...line.map((child) => laying.baselineOf(child)));
  const used = line.reduce((sum, child) => sum + child.w, 0) + Math.max(0, line.length - 1) * box.columnGap;
  const { lead, between } = justified(box.justify, room - used, line.length);
  let x = lead;
  for (const child of line) {
    child.x = x;
    child.y = top + (align === "baseline" ? baseline - laying.baselineOf(child) : offsetOf(align, lineHeight - child.h));
    x += child.w + box.columnGap + between;
  }
  return align === "baseline" ? Math.max(lineHeight, ...line.map((child) => child.y - top + child.h)) : lineHeight;
}

export function layRow(box: FrameBox, width: number, height: number | undefined, laying: Laying): number {
  const lines = box.wrap ? linesOf(box.children, width, box.columnGap, laying) : [box.children];
  let top = 0;
  lines.forEach((line, at) => {
    if (at > 0) top += box.rowGap;
    top += layLine(box, line, width, top, box.wrap ? undefined : height, laying);
  });
  return Math.max(top, height ?? 0);
}
