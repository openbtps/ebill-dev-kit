// A glyph drawn small, for the digit check (font-digits.ts): its outline (BoundView's M, L, H, V, Q, C and Z, curves
// flattened) filled by the non-zero rule into DIGIT_GRID × DIGIT_GRID cells, a cell drawn when any of nine points in it
// is inside. A digit fills the grid's height and is widened or narrowed as its font's digits are on the whole; a sign or
// separator fills it by its larger side. Pure, and quick: a font's twenty-one characters in a few milliseconds.
import type { FontData } from "./carried.ts";
import { DIGIT_GRID } from "./digit-shapes.ts";
import type { Point } from "./engine/numbers.ts";
import { toCommands, type Command } from "./engine/path-commands.ts";
import { ALWAYS } from "./glyph-table.ts";

/** The characters the digit check reads: ALWAYS without its space. */
export const CHECKED = Array.from(ALWAYS).filter((char) => char !== " ");

/** Where in a cell its outline is looked for: three points a side. */
const SAMPLE_AT = [1 / 6, 1 / 2, 5 / 6];

type Curve = Extract<Command, { type: "Q" | "C" }>;

/** A curve from `from` as eight short lines' ends. */
function flattened(from: Point, curve: Curve): Point[] {
  const points: Point[] = [];
  for (let step = 1; step <= 8; step++) {
    const t = step / 8;
    const u = 1 - t;
    const weights = curve.type === "Q" ? [u * u, 2 * u * t, t * t] : [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    const controls = curve.type === "Q" ? [from, curve.c1, curve.to] : [from, curve.c1, curve.c2, curve.to];
    const at = (axis: 0 | 1) => controls.reduce((sum, point, index) => sum + (weights[index] ?? 0) * point[axis], 0);
    points.push([at(0), at(1)]);
  }
  return points;
}

/** A glyph's outline as closed polygons: curves flattened into short lines. */
function polygonsOf(commands: readonly Command[]): Point[][] {
  const polygons: Point[][] = [];
  let current: Point[] = [];
  let at: Point = [0, 0];
  const close = () => {
    if (current.length > 2) polygons.push(current);
    current = [];
  };
  for (const command of commands) {
    if (command.type === "Z") {
      close();
      continue;
    }
    if (command.type === "M") close();
    if (command.type === "Q" || command.type === "C") current.push(...flattened(at, command));
    else current.push(command.to);
    at = command.to;
  }
  close();
  return polygons;
}

/** Where the line at height `y` is inside the outline, by the non-zero winding rule fonts are filled by: [from, to) pairs. */
function spansAt(polygons: readonly Point[][], y: number): number[] {
  const crossings: { x: number; turn: number }[] = [];
  for (const polygon of polygons) {
    polygon.forEach(([x1, y1], at) => {
      const [x2, y2] = polygon[(at + 1) % polygon.length] ?? [x1, y1];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) crossings.push({ x: x1 + ((y - y1) * (x2 - x1)) / (y2 - y1), turn: y2 > y1 ? 1 : -1 });
    });
  }
  crossings.sort((p, q) => p.x - q.x);
  const spans: number[] = [];
  let winding = 0;
  for (const { x, turn } of crossings) {
    const was = winding;
    winding += turn;
    if (was === 0 && winding !== 0) spans.push(x);
    else if (was !== 0 && winding === 0) spans.push(x);
  }
  return spans;
}

const within = (spans: readonly number[], x: number) => {
  for (let at = 0; at + 1 < spans.length; at += 2) if (x >= (spans[at] ?? 0) && x < (spans[at + 1] ?? 0)) return true;
  return false;
};

export interface Shape {
  /** DIGIT_GRID × DIGIT_GRID cells, row by row, 1 where the glyph is drawn. */
  cells: Uint8Array;
  /** The outline's height, in font units. */
  height: number;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Outline {
  polygons: Point[][];
  box: Box;
}

/** A glyph's outline as polygons, with the box it fills; undefined when it draws nothing. */
function outlineOf(path: string | undefined): Outline | undefined {
  if (path === undefined) return undefined;
  const polygons = polygonsOf(toCommands(path));
  const points = polygons.flat();
  if (points.length === 0) return undefined;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const box = { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
  return box.width === 0 && box.height === 0 ? undefined : { polygons, box };
}

/** `outline` drawn into the grid at `scaleX` and `scaleY` cells a font unit, centred; undefined when no cell is drawn. */
function drawIn(outline: Outline, scaleX: number, scaleY: number): Shape | undefined {
  const { box } = outline;
  const [left, top] = [box.left + box.width / 2 - DIGIT_GRID / 2 / scaleX, box.top + box.height / 2 - DIGIT_GRID / 2 / scaleY];
  const cells = new Uint8Array(DIGIT_GRID * DIGIT_GRID);
  // A cell is drawn when any of its SAMPLE_AT × SAMPLE_AT points is inside, so a hairline (Gloock's "+") still shows.
  for (let row = 0; row < DIGIT_GRID; row++) {
    for (const dy of SAMPLE_AT) {
      const spans = spansAt(outline.polygons, top + (row + dy) / scaleY);
      if (spans.length === 0) continue;
      for (let column = 0; column < DIGIT_GRID; column++) {
        if (SAMPLE_AT.some((dx) => within(spans, left + (column + dx) / scaleX))) cells[row * DIGIT_GRID + column] = 1;
      }
    }
  }
  return cells.includes(1) ? { cells, height: box.height } : undefined;
}

const DIGITS = "0123456789";

/** How wide a digit is for its height in a regular font, which every font's digits are drawn as. */
const DIGIT_PROPORTION = 0.6;

const median = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * Every checked character a font draws, drawn into the grid. A digit fills the grid's height (less a cell each side),
 * whether it is a lining figure or an old-style one, and is widened or narrowed as the font's digits are on the whole,
 * so a wide or a narrow font's digits are compared as a regular font's would be. A sign or separator fills the grid by
 * its larger side, in its own proportions.
 */
export function shapesOf(glyphs: FontData["glyphs"]): Map<string, Shape> {
  const outlines = new Map(
    CHECKED.flatMap((char): [string, Outline][] => {
      const outline = outlineOf(glyphs[char]?.path);
      return outline ? [[char, outline]] : [];
    }),
  );
  const digits = [...outlines].filter(([char]) => DIGITS.includes(char)).map(([, { box }]) => box);
  const proportion = median(digits.filter((box) => box.height > 0).map((box) => box.width / box.height)) || DIGIT_PROPORTION;
  const widen = DIGIT_PROPORTION / proportion;
  const room = DIGIT_GRID - 2;
  const shapes = new Map<string, Shape>();
  for (const [char, outline] of outlines) {
    const { width, height } = outline.box;
    let shape: Shape | undefined;
    if (DIGITS.includes(char)) {
      const scale = Math.min(room / (height || 1), room / (width * widen || 1));
      shape = drawIn(outline, scale * widen, scale);
    } else {
      const scale = room / Math.max(width, height);
      shape = drawIn(outline, scale, scale);
    }
    if (shape) shapes.set(char, shape);
  }
  return shapes;
}

/** Each cell as the share of its 3 × 3 neighbourhood that is drawn: two drawings a stroke apart then differ a little, not wholly. */
export function blurred(cells: Uint8Array): Float64Array {
  const out = new Float64Array(cells.length);
  for (let row = 0; row < DIGIT_GRID; row++) {
    for (let column = 0; column < DIGIT_GRID; column++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [r, c] = [row + dy, column + dx];
          if (r >= 0 && r < DIGIT_GRID && c >= 0 && c < DIGIT_GRID) sum += cells[r * DIGIT_GRID + c] ?? 0;
        }
      }
      out[row * DIGIT_GRID + column] = sum / 9;
    }
  }
  return out;
}

/** A shape written as hexadecimal, four cells a digit (as `digit-shapes.ts` holds them). */
export function hexOf(cells: Uint8Array): string {
  let hex = "";
  for (let at = 0; at < cells.length; at += 4)
    hex += ((cells[at] ?? 0) * 8 + (cells[at + 1] ?? 0) * 4 + (cells[at + 2] ?? 0) * 2 + (cells[at + 3] ?? 0)).toString(16);
  return hex;
}

export function cellsOf(hex: string): Uint8Array {
  const cells = new Uint8Array(DIGIT_GRID * DIGIT_GRID);
  Array.from(hex).forEach((digit, at) => {
    const value = Number.parseInt(digit, 16);
    for (let bit = 0; bit < 4; bit++) cells[at * 4 + bit] = (value >> (3 - bit)) & 1;
  });
  return cells;
}
