// Text measured by the receiver's own rule (Confluence 24248323, section 5, step 1): each character's advance, the
// kerning of each pair, letter spacing after every character, at the size drawn, after the case transform a character
// at a time (as @btps/sdk's checkBoundView measures). Text wraps at spaces, and a word wider than its line at a
// character; a document's notes are markdown, whose marks are not drawn. Each line is drawn as runs: a run is one
// stretch of the source's characters with nothing hidden inside it, set in one style, so a wrapped fact is one fact
// across its lines. Rich text (a letter's body, a note's bold and italic words) sets each run in its own style, and
// measures it as the receiver will: as its own element.
import { markdownHidden, type BTPBoundViewFont } from "@btps/sdk/boundview";

export type Font = BTPBoundViewFont;

/** How text is set for measuring: a font at a size, with its spacing and case. Characters it has no glyph for are kept. */
export interface Setter {
  font: Font;
  size: number;
  spacing: number;
  transform?: "uppercase" | "lowercase" | undefined;
  missing: Set<string>;
}

/** A stretch of the source's code points, [from, to), and where it is drawn on its line. */
export interface LaidRun {
  from: number;
  to: number;
  text: string;
  x: number;
  width: number;
  /** Its style in rich text, by index (0, the text's own). */
  style: number;
}

/** Rich text's styles, the first the text's own, and each source character's style by its index (0 when absent). */
export interface Styling {
  styles: readonly { set: Setter }[];
  marks: readonly number[];
}

export interface LaidLine {
  runs: LaidRun[];
  width: number;
}

/** The characters as the receiver draws them: its case transform, one character at a time. */
export function drawn(text: string, transform: Setter["transform"]): string {
  if (transform === undefined) return text;
  return Array.from(text)
    .map((char) => {
      const changed = transform === "uppercase" ? char.toUpperCase() : char.toLowerCase();
      return Array.from(changed).length === 1 ? changed : char;
    })
    .join("");
}

/** The width the receiver measures `text` at. */
export function measure(set: Setter, text: string): number {
  const chars = Array.from(drawn(text, set.transform));
  const scale = set.size / set.font.unitsPerEm;
  let width = 0;
  for (let at = 0; at < chars.length; at++) {
    const char = chars[at] ?? "";
    const glyph = set.font.glyphs?.[char];
    if (glyph === undefined) {
      set.missing.add(char);
      continue;
    }
    const kerning = set.font.kerning?.[`${char}${chars[at + 1] ?? ""}`] ?? 0;
    width += (glyph.advance + kerning) * scale + set.spacing;
  }
  return width;
}

const SPACE = /\s/u;

let lastChars: { source: string; chars: string[] } | undefined;

/** The source's code points, kept for the source last asked about: a letter's body is wrapped block by block. */
export function charsOf(source: string): string[] {
  if (lastChars?.source !== source) lastChars = { source, chars: Array.from(source) };
  return lastChars.chars;
}

/** Whether the markdown mark at `at` is formatting rather than text: emphasis, a heading, a quote or a list marker. */
export function isMark(chars: readonly string[], at: number, hidden: readonly number[]): boolean {
  if (hidden[at] === 2) return true;
  if (hidden[at] !== 1) return false;
  const char = chars[at] ?? "";
  if ("*_`".includes(char)) return true;
  let start = at;
  while (start > 0 && chars[start - 1] !== "\n" && (chars[start - 1] === " " || chars[start - 1] === "#" || chars[start - 1] === ">")) start--;
  const lineStart = start === 0 || chars[start - 1] === "\n";
  return lineStart && ("#>".includes(char) || ("-+".includes(char) && chars[at + 1] === " "));
}

/** The source's paragraphs (its lines), each as the indices of the characters drawn. */
export function paragraphsOf(source: string, markdown: boolean): number[][] {
  const chars = Array.from(source);
  const hidden = markdown ? markdownHidden(source) : [];
  const paragraphs: number[][] = [[]];
  chars.forEach((char, at) => {
    if (char === "\n") paragraphs.push([]);
    else if (!markdown || !isMark(chars, at, hidden)) paragraphs.at(-1)?.push(at);
  });
  return paragraphs.map((indices) => trimSpaces(indices, chars));
}

function trimSpaces(indices: number[], chars: readonly string[]): number[] {
  let [from, to] = [0, indices.length];
  while (from < to && SPACE.test(chars[indices[from] ?? 0] ?? "")) from++;
  while (to > from && SPACE.test(chars[indices[to - 1] ?? 0] ?? "")) to--;
  return indices.slice(from, to);
}

/** A paragraph's words, each with the spaces before it. */
function wordsOf(indices: readonly number[], chars: readonly string[]): { space: number[]; word: number[] }[] {
  const words: { space: number[]; word: number[] }[] = [];
  let space: number[] = [];
  let word: number[] = [];
  for (const at of indices) {
    if (SPACE.test(chars[at] ?? "")) {
      if (word.length > 0) {
        words.push({ space, word });
        space = [];
        word = [];
      }
      space.push(at);
    } else word.push(at);
  }
  if (word.length > 0) words.push({ space, word });
  return words;
}

const textOf = (indices: readonly number[], chars: readonly string[]) => indices.map((at) => chars[at] ?? "").join("");

const styleAt = (styling: Styling | undefined, at: number) => styling?.marks[at] ?? 0;

/** How the characters at `indices` are measured: one setter, or rich text's, each stretch in one style on its own. */
interface Measuring {
  chars: readonly string[];
  set: Setter;
  styling?: Styling | undefined;
}

function widthOf(indices: readonly number[], m: Measuring): number {
  if (!m.styling) return measure(m.set, textOf(indices, m.chars));
  let [width, start] = [0, 0];
  for (let at = 1; at <= indices.length; at++) {
    const style = styleAt(m.styling, indices[start] ?? 0);
    if (at < indices.length && styleAt(m.styling, indices[at] ?? 0) === style) continue;
    width += measure(m.styling.styles[style]?.set ?? m.set, textOf(indices.slice(start, at), m.chars));
    start = at;
  }
  return width;
}

/** A word wider than a line, cut into pieces that each fit. */
function cut(word: readonly number[], width: number, m: Measuring): number[][] {
  const pieces: number[][] = [[]];
  for (const at of word) {
    const piece = pieces.at(-1) ?? [];
    if (piece.length > 0 && widthOf([...piece, at], m) > width + 0.01) pieces.push([at]);
    else piece.push(at);
  }
  return pieces;
}

/** A line's characters as runs: each stretch of consecutive source characters in one style is one. */
function runsOf(line: readonly number[], m: Measuring): LaidLine {
  const runs: LaidRun[] = [];
  let x = 0;
  let start = 0;
  for (let at = 1; at <= line.length; at++) {
    const style = styleAt(m.styling, line[start] ?? 0);
    if (at < line.length && line[at] === (line[at - 1] ?? 0) + 1 && styleAt(m.styling, line[at] ?? 0) === style) continue;
    const from = line[start] ?? 0;
    const to = (line[at - 1] ?? 0) + 1;
    const text = m.chars.slice(from, to).join("");
    const width = measure(m.styling?.styles[style]?.set ?? m.set, text);
    runs.push({ from, to, text, x, width, style });
    x += width;
    start = at;
  }
  return { runs, width: x };
}

/** One paragraph's lines: words while the line, as drawn, fits; a word wider than a line cut into pieces that do. */
function wrapParagraph(paragraph: readonly number[], width: number, m: Measuring): number[][] {
  const lines: number[][] = [[]];
  for (const { space, word } of wordsOf(paragraph, m.chars)) {
    const current = lines.at(-1) ?? [];
    // The line as it would be drawn, kerning across the space included: exactly what intrinsicWidths measures.
    const fits = current.length === 0 || widthOf([...current, ...space, ...word], m) <= width + 0.01;
    // Held to the line's own tolerance: a column sized to its widest figure would cut that figure by a rounding's width.
    const pieces = widthOf(word, m) > width + 0.01 ? cut(word, width, m) : [word];
    pieces.forEach((piece, at) => {
      if (at > 0 || !fits) lines.push([...piece]);
      else if (current.length > 0) current.push(...space, ...piece);
      else current.push(...piece);
    });
  }
  return lines;
}

/** The paragraphs wrapped to `width`, as lines of runs. */
export function wrap(source: string, paragraphs: readonly number[][], width: number, set: Setter, styling?: Styling): LaidLine[] {
  const m: Measuring = { chars: charsOf(source), set, styling };
  return paragraphs.flatMap((paragraph) => wrapParagraph(paragraph, width, m)).map((line) => runsOf(line, m));
}

/** Its narrowest (the widest word) and widest (each paragraph on one line) widths. */
export function intrinsicWidths(source: string, paragraphs: readonly number[][], set: Setter, styling?: Styling): { min: number; max: number } {
  const m: Measuring = { chars: charsOf(source), set, styling };
  let [min, max] = [0, 0];
  for (const paragraph of paragraphs) {
    for (const { word } of wordsOf(paragraph, m.chars)) min = Math.max(min, widthOf(word, m));
    max = Math.max(max, widthOf(paragraph, m));
  }
  return { min, max };
}
