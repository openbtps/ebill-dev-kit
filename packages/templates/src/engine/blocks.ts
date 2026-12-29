// Rich text as blocks (Confluence 24248323, section 4.1, the slot helper): a letter's body, or a document's notes, read
// a line at a time as paragraphs, headings and list items, with each character's emphasis (bold, italic) from
// markdown's own marks. The marks themselves are never drawn; which characters are marks is the receiver's rule
// (@btps/sdk's `markdownHidden`, read by `isMark`), so every character a receiver demands is drawn. Plain text is
// paragraphs alone. Nothing here is run: the text is only read.
import { markdownHidden } from "@btps/sdk/boundview";
import { charsOf, isMark } from "./text.ts";

export const BOLD = 1;
export const ITALIC = 2;

export interface Block {
  kind: "paragraph" | "heading" | "item";
  /** The characters drawn, by their indices in the source, spaces at either end left out. */
  indices: number[];
  /** A list item's marker: a bullet, or its number as written ("1."). */
  marker?: { bullet: true } | { number: string } | undefined;
  /** A blank line comes before it. */
  spaced: boolean;
}

export interface Blocks {
  blocks: Block[];
  /** Each source character's emphasis, by its index: 0, BOLD, ITALIC or both. */
  emphasis: number[];
}

const SPACE = /\s/u;
const NUMBERED = /^\d{1,9}[.)]$/;

interface LineKind {
  kind: Block["kind"];
  marker?: Block["marker"];
  body: number;
}

/** A heading's marks (one to six `#`, then a space or nothing), from `at`. */
function headingAt(chars: readonly string[], at: number, to: number): LineKind | undefined {
  let hashes = 0;
  while (at + hashes < to && chars[at + hashes] === "#") hashes++;
  const ends = at + hashes === to || chars[at + hashes] === " ";
  return hashes > 0 && hashes <= 6 && ends ? { kind: "heading", body: at + hashes } : undefined;
}

/** A list item's marker (a bullet, or a number and its point), from `at`. */
function itemAt(chars: readonly string[], at: number, to: number): LineKind | undefined {
  if ("-+*".includes(chars[at] ?? "x") && chars[at + 1] === " ") return { kind: "item", marker: { bullet: true }, body: at + 2 };
  let end = at;
  while (end < to && end - at < 11 && !SPACE.test(chars[end] ?? " ")) end++;
  const word = chars.slice(at, end).join("");
  return NUMBERED.test(word) && chars[end] === " " ? { kind: "item", marker: { number: word }, body: end + 1 } : undefined;
}

/** What a line is, from how it starts: a heading, a list item, or a paragraph. */
function kindOf(chars: readonly string[], from: number, to: number): LineKind {
  let at = from;
  while (at < to && (chars[at] === " " || chars[at] === "\t")) at++;
  return headingAt(chars, at, to) ?? itemAt(chars, at, to) ?? { kind: "paragraph", body: at };
}

const isWordChar = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);

/** Each character's emphasis on one line: a run of one mark toggles italic, of two bold, of three both. */
function emphasise(chars: readonly string[], hidden: readonly number[], from: number, to: number, emphasis: number[]): void {
  let state = 0;
  for (let at = from; at < to; at++) {
    const char = chars[at] ?? "";
    if (!"*_".includes(char) || !isMark(chars, at, hidden)) {
      emphasis[at] = state;
      continue;
    }
    let run = 1;
    while (chars[at + run] === char && run < 3) run++;
    // An underscore inside a word (snake_case) is no emphasis.
    const inWord = char === "_" && isWordChar(chars[at - 1]) && isWordChar(chars[at + run]);
    if (!inWord) state ^= run === 1 ? ITALIC : run === 2 ? BOLD : BOLD | ITALIC;
    at += run - 1;
  }
}

/** The characters of [from, to) that are drawn, spaces at either end left out. */
function drawnOf(chars: readonly string[], hidden: readonly number[], from: number, to: number, markdown: boolean): number[] {
  const indices: number[] = [];
  for (let at = from; at < to; at++) if (!markdown || !isMark(chars, at, hidden)) indices.push(at);
  let [start, end] = [0, indices.length];
  while (start < end && SPACE.test(chars[indices[start] ?? 0] ?? "")) start++;
  while (end > start && SPACE.test(chars[indices[end - 1] ?? 0] ?? "")) end--;
  return indices.slice(start, end);
}

/** The source as blocks, one a line; blank lines only space them. */
export function blocksOf(source: string, markdown: boolean): Blocks {
  const chars = charsOf(source);
  const hidden = markdown ? markdownHidden(source) : [];
  const emphasis = new Array<number>(chars.length).fill(0);
  const blocks: Block[] = [];
  let spaced = false;
  for (let from = 0; from <= chars.length;) {
    let to = from;
    while (to < chars.length && chars[to] !== "\n") to++;
    const line = markdown ? kindOf(chars, from, to) : { kind: "paragraph" as const, body: from };
    if (markdown) emphasise(chars, hidden, line.body, to, emphasis);
    const indices = drawnOf(chars, hidden, from, to, markdown);
    if (indices.length === 0 && !("marker" in line)) spaced = blocks.length > 0;
    else {
      blocks.push({ kind: line.kind, indices, marker: "marker" in line ? line.marker : undefined, spaced });
      spaced = false;
    }
    from = to + 1;
  }
  return { blocks, emphasis };
}
