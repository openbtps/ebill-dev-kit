// `grid` frames, as CSS grid lays them out: columns of px, %, `fr` (a share of what is left), `auto` (the content's
// width) or `minmax`, children in the cells they name or the next free one, rows as tall as their tallest cell. A grid
// given a height (stretched to the document's) gives the extra to its `fr` rows, else its `auto` rows; a cell's frame
// stretches to its row's height unless the grid aligns its cells otherwise.
import type { Track } from "../node-parts.ts";
import type { Box, FrameBox, Laying } from "./boxes.ts";

export interface Item {
  box: Box;
  column: number;
  row: number;
  columns: number;
  rows: number;
}

const cellKey = (row: number, column: number) => `${String(row)}:${String(column)}`;

/** The next cell, row by row from `cursor`, that is free and has `columns` free cells to its right in its row. */
function nextFree(taken: ReadonlySet<string>, cursor: number, across: number, columns: number): number {
  let at = cursor;
  while (taken.has(cellKey(Math.floor(at / across), at % across)) || (at % across) + columns > across) at++;
  return at;
}

/** Where a child asks to be, from 0: its column and row, each -1 where it does not say; its spans. */
function asked(box: Box, across: number): { column: number; row: number; columns: number; rows: number } {
  const cell = box.cell ?? {};
  return { column: (cell.column ?? 0) - 1, row: (cell.row ?? 0) - 1, columns: Math.min(across, cell.columnSpan ?? 1), rows: cell.rowSpan ?? 1 };
}

/** Each child in its cell: where it says, else the next free cell, row by row. */
export function placeItems(children: readonly Box[], across: number): Item[] {
  const taken = new Set<string>();
  const items: Item[] = [];
  let cursor = 0;
  for (const box of children) {
    const { column, row, columns, rows } = asked(box, across);
    const item = { box, column, row, columns, rows };
    if (column < 0 || row < 0) {
      cursor = nextFree(taken, cursor, across, columns);
      if (row < 0) item.row = Math.floor(cursor / across);
      if (column < 0) item.column = cursor % across;
      cursor += columns;
    }
    for (let r = item.row; r < item.row + rows; r++) for (let c = item.column; c < item.column + columns; c++) taken.add(cellKey(r, c));
    items.push(item);
  }
  return items;
}

type Bound = { fixed: number } | { content: "min" | "max" } | { fr: number };

function boundOf(value: Exclude<Track, object>, room: number): Bound {
  if (typeof value === "number") return { fixed: value };
  if (value === "auto") return { content: "max" };
  if (value.endsWith("%")) return { fixed: (room * parseFloat(value)) / 100 };
  return { fr: parseFloat(value) };
}

interface TrackSize {
  base: number;
  limit: number;
  /** Its content's widest. */
  max: number;
  fr: number;
  fixed: boolean;
}

/** Each track's narrowest (base) and widest (limit) size, and its share when it is a flexible (`fr`) one. */
function trackSizes(tracks: readonly Track[], room: number, content: (at: number, which: "min" | "max") => number): TrackSize[] {
  return tracks.map((track, at) => {
    // A lone `1fr` is CSS's minmax(auto, 1fr): never narrower than its narrowest content.
    const [given, high]: [Bound, Bound] =
      typeof track === "object" ? [boundOf(track.min, room), boundOf(track.max, room)] : [boundOf(track, room), boundOf(track, room)];
    const low: Bound = "fr" in given || "content" in given ? { content: "min" } : given;
    const base = "fixed" in low ? low.fixed : content(at, "min");
    const limit = "fixed" in high ? high.fixed : "content" in high ? content(at, "max") : Infinity;
    return {
      base,
      limit: Math.max(base, limit),
      max: Math.max(base, "fixed" in high ? high.fixed : content(at, "max")),
      fr: "fr" in high ? high.fr : 0,
      fixed: "fixed" in low && "fixed" in high,
    };
  });
}

/** Too wide at every track's narrowest: tracks that may shrink go narrower still, and their words break. */
function squeeze(sizes: TrackSize[], room: number): void {
  const free = room - sizes.reduce((total, size) => total + size.base, 0);
  const flexible = sizes.filter((size) => !size.fixed);
  const weight = flexible.reduce((total, size) => total + size.base, 0);
  for (const size of flexible) size.base -= (-free * size.base) / Math.max(weight, 1e-9);
}

/**
 * Each column's width in `room`, as CSS grid sizes tracks: every track at its narrowest; then tracks that may grow, grown
 * evenly toward their widest; then `fr` tracks share what is left; with none, `auto` tracks stretch to fill the room.
 */
function columnWidths(sizes: TrackSize[], room: number): number[] {
  let free = room - sizes.reduce((total, size) => total + size.base, 0);
  if (free < -0.01) squeeze(sizes, room);
  for (let growing = sizes.filter((size) => size.fr === 0 && size.base < size.limit); free > 0.01 && growing.length > 0;) {
    const share = free / growing.length;
    for (const size of growing) {
      const grow = Math.min(share, size.limit - size.base);
      size.base += grow;
      free -= grow;
    }
    growing = growing.filter((size) => size.base < size.limit - 0.01);
  }
  const fr = sizes.reduce((total, size) => total + size.fr, 0);
  const left = room - sizes.reduce((total, size) => total + (size.fr === 0 ? size.base : 0), 0);
  if (fr > 0) for (const size of sizes.filter((one) => one.fr > 0)) size.base = Math.max(size.base, (left * size.fr) / fr);
  const stretch = sizes.filter((size) => !size.fixed);
  if (fr === 0 && free > 0.01 && stretch.length > 0) for (const size of stretch) size.base += free / stretch.length;
  return sizes.map((size) => size.base);
}

/**
 * A document's table, as a browser lays out an automatic table: every column at its widest when all fit, the room left
 * to the flexible (description) column; else each column its narrowest plus a share of the rest by how much wider its
 * content would like to be. A long description wraps before a figure does.
 */
function tableWidths(sizes: TrackSize[], room: number): number[] {
  const widest = sizes.reduce((total, size) => total + size.max, 0);
  const narrowest = sizes.reduce((total, size) => total + size.base, 0);
  if (widest <= room) {
    const fr = sizes.reduce((total, size) => total + size.fr, 0);
    return sizes.map((size) => size.max + (fr > 0 ? ((room - widest) * size.fr) / fr : 0));
  }
  if (narrowest > room) {
    squeeze(sizes, room);
    return sizes.map((size) => size.base);
  }
  const want = widest - narrowest;
  return sizes.map((size) => size.base + ((room - narrowest) * (size.max - size.base)) / Math.max(want, 1e-9));
}

const sum = (values: readonly number[], from: number, count: number) => values.slice(from, from + count).reduce((total, value) => total + value, 0);

/** Each row's height: fixed tracks as given, others their tallest cell's; extra room to `fr` rows, else `auto` ones. */
function rowHeights(box: FrameBox, items: readonly Item[], height: number | undefined): number[] {
  const count = Math.max(box.rows?.length ?? 0, ...items.map((item) => item.row + item.rows));
  const tracks = Array.from({ length: count }, (_, at) => box.rows?.[at] ?? "auto");
  const heights = tracks.map((track, at) => {
    if (typeof track === "number") return track;
    return Math.max(0, ...items.filter((item) => item.row === at && item.rows === 1).map((item) => item.box.h));
  });
  for (const item of items.filter((one) => one.rows > 1)) {
    const short = item.box.h - sum(heights, item.row, item.rows) - (item.rows - 1) * box.rowGap;
    const last = item.row + item.rows - 1;
    if (short > 0) heights[last] = (heights[last] ?? 0) + short;
  }
  const extra = height === undefined ? 0 : height - heights.reduce((total, value) => total + value, 0) - Math.max(0, count - 1) * box.rowGap;
  if (extra > 0) {
    const shares = tracks.map((track) => (typeof track === "string" && track.endsWith("fr") ? parseFloat(track) : 0));
    const fr = shares.reduce((total, value) => total + value, 0);
    const autos = tracks.map((track) => (track === "auto" ? 1 : 0));
    const [weights, total] = fr > 0 ? [shares, fr] : [autos, autos.reduce<number>((all, value) => all + value, 0)];
    if (total > 0) heights.forEach((value, at) => (heights[at] = value + (extra * (weights[at] ?? 0)) / total));
  }
  return heights;
}

export function layGrid(box: FrameBox, width: number, height: number | undefined, laying: Laying): number {
  const tracks = box.columns && box.columns.length > 0 ? box.columns : ["1fr"];
  const items = placeItems(box.children, tracks.length);
  const room = Math.max(0, width - (tracks.length - 1) * box.columnGap);
  const content = (at: number, which: "min" | "max") =>
    Math.max(0, ...items.filter((item) => item.column === at && item.columns === 1).map((item) => laying.intrinsic(item.box)[which]));
  const sizes = trackSizes(tracks, room, content);
  const widths = box.table ? tableWidths(sizes, room) : columnWidths(sizes, room);
  const span = (item: Item) => sum(widths, item.column, item.columns) + (item.columns - 1) * box.columnGap;
  for (const item of items) laying.lay(item.box, laying.widthIn(item.box, span(item), true));
  const heights = rowHeights(box, items, height);
  const start = (values: readonly number[], at: number, gap: number) => sum(values, 0, at) + at * gap;
  const align = box.align ?? "stretch";
  for (const item of items) {
    const cell = sum(heights, item.row, item.rows) + (item.rows - 1) * box.rowGap;
    if (align === "stretch" && item.box.kind === "frame" && laying.ownHeight(item.box) === undefined) laying.lay(item.box, item.box.w, cell);
    const free = cell - item.box.h;
    item.box.x = start(widths, item.column, box.columnGap);
    item.box.y = start(heights, item.row, box.rowGap) + (align === "centre" ? free / 2 : align === "end" ? free : 0);
  }
  return Math.max(height ?? 0, start(heights, heights.length, box.rowGap) - (heights.length > 0 ? box.rowGap : 0));
}

/** A grid's narrowest and widest content widths: each column's widest cell (or its fixed width), side by side. */
export function gridIntrinsic(box: FrameBox, laying: Laying): { min: number; max: number } {
  const tracks = box.columns && box.columns.length > 0 ? box.columns : ["1fr"];
  const items = placeItems(box.children, tracks.length);
  const widths = (which: "min" | "max") =>
    tracks.reduce<number>((total, track, at) => {
      if (typeof track === "number") return total + track;
      const cells = items.filter((item) => item.column === at && item.columns === 1).map((item) => laying.intrinsic(item.box)[which]);
      return total + Math.max(0, ...cells);
    }, 0) +
    Math.max(0, tracks.length - 1) * box.columnGap;
  return { min: widths("min"), max: widths("max") };
}
