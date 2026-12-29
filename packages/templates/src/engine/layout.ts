// Laying out the flow (Confluence 24248323, section 5, step 2): `free`, `stack` and `grid` frames behave as CSS's
// absolute boxes, flexbox and grid do, closely enough for documents. A size hugs its content, fills the room, or is held
// between a minimum and a maximum; a long name wraps and pushes what follows down. `lay` sets a box's width and height
// and each child's place inside it; placement (place.ts) then puts the whole on the page.
import type { Size } from "../node-parts.ts";
import { childrenOf, insetsOf, type Box, type FrameBox, type Laying, type RepeatBox, type ShapeBox, type TextBox } from "./boxes.ts";
import { gridIntrinsic, layGrid } from "./grid.ts";
import { boundsOf, toCommands } from "./path-commands.ts";
import { layColumn, layRow } from "./stack.ts";
import { intrinsicWidths, wrap } from "./text.ts";

const clamp = (value: number, min: number | undefined, max: number | undefined) => Math.max(min ?? 0, Math.min(max ?? Infinity, value));

/** A length or a percentage of `room`; undefined for `hug`, `fill` or nothing. */
export function lengthIn(value: Size["width"], room: number | undefined): number | undefined {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.endsWith("%") && room !== undefined) return (room * parseFloat(value)) / 100;
  return undefined;
}

/** A shape's own width and height: its view box, or what its points reach. */
function shapeNatural(box: ShapeBox): { w: number; h: number } {
  const { shape } = box;
  if (shape.viewBox) return { w: shape.viewBox[0], h: shape.viewBox[1] };
  const points = shape.shape === "line" ? [shape.from ?? [0, 0], shape.to ?? [0, 0]] : shape.shape === "polygon" ? (shape.points ?? []) : undefined;
  if (points) return { w: Math.max(0, ...points.map(([x]) => x)), h: Math.max(0, ...points.map(([, y]) => y)) };
  if (shape.shape === "path" && shape.d !== undefined) {
    const bounds = boundsOf(toCommands(shape.d));
    return { w: Math.max(0, bounds.right), h: Math.max(0, bounds.bottom) };
  }
  return { w: 0, h: 0 };
}

function frameIntrinsic(box: FrameBox): { min: number; max: number } {
  const [, right, , left] = insetsOf(box);
  const parts = box.children.map((child) => {
    const own = lengthIn(child.size.width, undefined);
    const { min, max } = own === undefined ? intrinsic(child) : { min: own, max: own };
    const offset = box.layout === "free" ? (child.at?.x ?? 0) : 0;
    return { min: min + offset, max: max + offset };
  });
  if (box.layout === "grid") {
    const grid = gridIntrinsic(box, LAYING);
    return { min: grid.min + left + right, max: grid.max + left + right };
  }
  const gaps = (count: number, gap: number) => Math.max(0, count - 1) * gap;
  let min = Math.max(0, ...parts.map((part) => part.min));
  let max = Math.max(0, ...parts.map((part) => part.max));
  if (box.layout === "stack" && box.direction === "row") {
    min = box.wrap ? min : parts.reduce((sum, part) => sum + part.min, 0) + gaps(parts.length, box.columnGap);
    max = parts.reduce((sum, part) => sum + part.max, 0) + gaps(parts.length, box.columnGap);
  }
  return { min: min + left + right, max: max + left + right };
}

function repeatIntrinsic(box: RepeatBox): { min: number; max: number } {
  const first = box.make(1);
  const width = first ? intrinsic(first).max : 0;
  const extent = width + Math.abs(box.step.x) * Math.max(0, (box.count ?? 1) - 1);
  return { min: box.fill === "width" ? width : extent, max: extent };
}

/** Its narrowest width (its widest word or part) and its widest (nothing wrapped), cached on the box. */
export function intrinsic(box: Box): { min: number; max: number } {
  if (box.intrinsic) return box.intrinsic;
  let widths: { min: number; max: number };
  if (box.kind === "text") widths = intrinsicWidths(box.content.source, box.content.paragraphs, box.set, box.styled);
  else if (box.kind === "frame") widths = frameIntrinsic(box);
  else if (box.kind === "repeat") widths = repeatIntrinsic(box);
  else if (box.kind === "shape") widths = { min: shapeNatural(box).w, max: shapeNatural(box).w };
  else widths = { min: box.pixels.width, max: box.pixels.width };
  const own = lengthIn(box.size.width, undefined);
  box.intrinsic = own === undefined ? (box.narrow ? { min: widths.min, max: widths.min } : widths) : { min: own, max: own };
  return box.intrinsic;
}

/** Whether a box stretches across its parent when nothing says otherwise: frames and text do, shapes and images keep their size. */
const stretches = (box: Box) => box.kind === "frame" || box.kind === "text";

/** The width a child takes in `room`: its own, a share of the room, the room (`fill`, or stretched), or its content's. */
export function widthIn(box: Box, room: number, stretch: boolean): number {
  const own = box.size.width;
  const width = lengthIn(own, room) ?? (own === "fill" || (own === undefined && stretch && stretches(box)) ? room : Math.min(intrinsic(box).max, room));
  return clamp(width, box.size.minWidth, box.size.maxWidth);
}

/** Its own height, when it has one: a length, or a share of a parent's known height. */
export const ownHeight = (box: Box, room?: number): number | undefined => lengthIn(box.size.height, room);

function layText(box: TextBox, width: number): number {
  const lines = wrap(box.content.source, box.content.paragraphs, width, box.set, box.styled);
  box.lines = box.maxLines === undefined ? lines : lines.slice(0, box.maxLines);
  return box.lines.length * box.lineHeight;
}

function layFrame(box: FrameBox, width: number, height: number | undefined): number {
  const [top, right, bottom, left] = insetsOf(box);
  const inner = { w: Math.max(0, width - left - right), h: height === undefined ? undefined : Math.max(0, height - top - bottom) };
  let content: number;
  if (box.layout === "grid") content = layGrid(box, inner.w, inner.h, LAYING);
  else if (box.layout === "free") content = layFree(box, inner.w);
  else if (box.direction === "row") content = layRow(box, inner.w, inner.h, LAYING);
  else content = layColumn(box, inner.w, inner.h, LAYING);
  for (const child of box.children) {
    child.x += left;
    child.y += top;
  }
  return content + top + bottom;
}

function layFree(box: FrameBox, width: number): number {
  let bottom = 0;
  for (const child of box.children) {
    lay(child, widthIn(child, width, false));
    child.x = child.at?.x ?? 0;
    child.y = child.at?.y ?? 0;
    bottom = Math.max(bottom, child.y + child.h);
  }
  return bottom;
}

/** A decorative repeat: its child drawn `count` times, or as many times as fit the room it fills, `step` apart. */
function layRepeat(box: RepeatBox, width: number, height: number | undefined): number {
  const first = box.make(1);
  if (!first) return 0;
  lay(first, widthIn(first, width, false));
  const along = box.fill === "height" ? box.step.y : box.step.x;
  const room = box.fill === "height" ? (height ?? first.h) : width;
  const fits = Math.abs(along) > 0 ? Math.floor((room - (box.fill === "height" ? first.h : first.w)) / Math.abs(along)) + 1 : 1;
  const times = Math.max(1, Math.min(500, box.count ?? fits));
  box.copies = [first];
  for (let n = 2; n <= times; n++) {
    const copy = box.make(n);
    if (copy) box.copies.push(copy);
  }
  box.copies.forEach((copy, at) => {
    if (at > 0) lay(copy, first.w);
    copy.x = Math.max(0, -box.step.x * (times - 1)) + box.step.x * at;
    copy.y = Math.max(0, -box.step.y * (times - 1)) + box.step.y * at;
    copy.turn = box.step.rotate * at;
  });
  return Math.max(...box.copies.map((copy) => copy.y + copy.h));
}

/**
 * Lays `box` out `width` wide, and `height` tall when its parent gives it a height (a stretched row or cell); sets its
 * size and its children's places inside it.
 */
export function lay(box: Box, width: number, height?: number): void {
  const fixed = height ?? ownHeight(box);
  let natural: number;
  if (box.kind === "text") natural = layText(box, width);
  else if (box.kind === "frame") natural = layFrame(box, width, fixed);
  else if (box.kind === "repeat") natural = layRepeat(box, width, fixed);
  else if (box.kind === "shape") {
    const own = shapeNatural(box);
    natural = box.shape.viewBox && own.w > 0 && box.size.height === undefined ? (own.h * width) / own.w : own.h;
  } else natural = box.size.height === undefined && box.pixels.width > 0 ? (box.pixels.height * width) / box.pixels.width : box.pixels.height;
  box.w = width;
  box.h = clamp(fixed ?? natural, box.size.minHeight, box.size.maxHeight);
}

/** A box's first baseline from its top, for `baseline` alignment: its first line's, else its first child's. */
export function baselineOf(box: Box): number {
  if (box.kind === "text") return box.lines.length > 0 ? box.baseline : box.h;
  const [first] = childrenOf(box);
  return first ? first.y + baselineOf(first) : box.h;
}

export const LAYING: Laying = { lay, widthIn, intrinsic, baselineOf, ownHeight };
