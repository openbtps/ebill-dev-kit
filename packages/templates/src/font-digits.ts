// Every font a fact can be drawn in (digit-fonts.ts) has its digits checked (Confluence 24248323, section 15.3;
// founder, 2026-12-29). Any font BoundView can carry is allowed, and a font could draw the digit 1 as a 7 while every
// check still reads a 1. So
// each of ALWAYS (the digits, the currency signs and the separators an amount or a date is written with) must be drawn,
// distinct from the others, and look like itself. Each is drawn small (glyph-raster.ts), and each group (the digits, the
// currency signs, the separators) is matched one to one with eBill's reference drawings (`digit-shapes.ts`): the
// cheapest matching must give every character its own place. Run on all 144 faces of eBill's catalogue that the font
// tool builds, it passes every one, and refuses each of them with two digits, signs or separators swapped or repeated.
// Lettering a person must judge (a stamp drawn as shapes) is the release review's; this is the part a machine can do.
import type { FontData } from "./carried.ts";
import { DIGIT_SHAPES } from "./digit-shapes.ts";
import { blurred, cellsOf, CHECKED, hexOf, shapesOf } from "./glyph-raster.ts";

/** A digit is at least this share of an em tall: smaller, and a fact drawn with it cannot be read. */
const SMALLEST = 0.25;

/** How unlike two blurred drawings are: 1 less the share of their ink they have in common (a weighted Jaccard). */
function distance(a: Float64Array, b: Float64Array): number {
  let [common, either] = [0, 0];
  a.forEach((value, at) => {
    const other = b[at] ?? 0;
    common += Math.min(value, other);
    either += Math.max(value, other);
  });
  return either === 0 ? 1 : 1 - common / either;
}

let references: { char: string; shape: Float64Array }[] | undefined;

/** eBill's reference drawings of every checked character, read once. */
function referenceShapes(): { char: string; shape: Float64Array }[] {
  references ??= Object.entries(DIGIT_SHAPES).flatMap(([char, shapes]) => shapes.map((hex) => ({ char, shape: blurred(cellsOf(hex)) })));
  return references;
}

/**
 * The groups a character is told apart within: an amount's digit could be passed off as another digit, a currency as
 * another currency, a separator as another separator. Across groups a drawing is not mistaken (a "1" is not a ":").
 */
const GROUPS = ["0123456789", "$€£¥", ".,-+%/:"];

/** How unlike `shape` is the nearest reference drawing of `char`. */
function unlike(shape: Float64Array, char: string): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const reference of referenceShapes()) if (reference.char === char) nearest = Math.min(nearest, distance(shape, reference.shape));
  return nearest;
}

const bits = (mask: number) => mask.toString(2).replaceAll("0", "").length;

/**
 * The cheapest one-to-one matching of `chars`' drawings with their references (`cost[drawing][reference]`), by every
 * subset of references (a group has at most ten characters, so 1,024 subsets). Each drawing's matched reference.
 */
function cheapestMatching(cost: readonly (readonly number[])[]): number[] {
  const size = 1 << cost.length;
  const best = new Float64Array(size).fill(Number.POSITIVE_INFINITY);
  const last = new Int32Array(size).fill(-1);
  best[0] = 0;
  for (let mask = 0; mask < size; mask++) {
    const row = cost[bits(mask)];
    if (!row) continue;
    row.forEach((value, reference) => {
      const next = mask | (1 << reference);
      const total = (best[mask] ?? 0) + value;
      if (next !== mask && total < (best[next] ?? 0)) {
        best[next] = total;
        last[next] = reference;
      }
    });
  }
  const matched = new Array<number>(cost.length).fill(0);
  for (let mask = size - 1; mask > 0;) {
    const reference = last[mask] ?? 0;
    mask ^= 1 << reference;
    matched[bits(mask)] = reference;
  }
  return matched;
}

/**
 * The drawings of one group that look like another of its characters: matched one to one with eBill's references, as
 * a set, the cheapest matching gives some drawing another character's place. A whole font's style (bold, condensed, a
 * script) moves every drawing alike and so does not change which matching is cheapest; one character drawn as another does.
 */
function lookalikes(group: string, drawn: ReadonlyMap<string, Float64Array>): [string, string][] {
  const chars = Array.from(group).filter((char) => drawn.has(char));
  const cost = chars.map((char) => chars.map((reference) => unlike(drawn.get(char) ?? new Float64Array(), reference)));
  const matched = cheapestMatching(cost);
  const own = cost.reduce((sum, row, at) => sum + (row[at] ?? 0), 0);
  const cheapest = cost.reduce((sum, row, at) => sum + (row[matched[at] ?? 0] ?? 0), 0);
  if (own <= cheapest + 1e-9) return [];
  return chars.flatMap((char, at): [string, string][] => (matched[at] === at ? [] : [[char, chars[matched[at] ?? 0] ?? ""]]));
}

export interface DigitProblem {
  /** The character the problem is with. */
  char: string;
  reason: string;
}

/** What is wrong with `font`'s digits, signs and separators, in the words the dev kit shows; empty when nothing is. */
export function digitProblems(font: FontData): DigitProblem[] {
  const problems: DigitProblem[] = [];
  const drawn = shapesOf(font.glyphs);
  for (const char of CHECKED) {
    if (!drawn.has(char))
      problems.push({ char, reason: `does not draw "${char}": every font draws the digits, currency signs and separators amounts are written with` });
  }
  const seen = new Map<string, string>();
  for (const [char, shape] of drawn) {
    const key = hexOf(shape.cells);
    const same = seen.get(key);
    if (same !== undefined) problems.push({ char, reason: `draws "${char}" the same as "${same}"` });
    else seen.set(key, char);
    if (/\d/.test(char) && shape.height < SMALLEST * font.unitsPerEm) {
      problems.push({ char, reason: `draws "${char}" too small to read: under a quarter of an em tall` });
    }
  }
  const legible = new Map([...drawn].map(([char, shape]) => [char, blurred(shape.cells)]));
  for (const group of GROUPS) {
    for (const [char, like] of lookalikes(group, legible)) problems.push({ char, reason: `draws "${char}" so that it looks like "${like}"` });
  }
  return problems;
}
