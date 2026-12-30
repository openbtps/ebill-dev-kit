// Cleans the copy of eBill's code as scripts/sync.sh makes it: references to eBill's internals (its design pages, its
// tickets, who decided what and when, its own repository's paths outside this package) are taken out of the comments,
// and nothing else. Code is never touched: comments are found by TypeScript's own parser, and only their text changes.
// A comment is reworded where the rest of it still explains the code; a paragraph that was nothing but a reference goes.
// The same input always gives the same output.
//
//   node scripts/clean.ts <src folder>
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { INTERNAL } from "./internal.ts";

const WIDTH = 120;
const DATE = String.raw`\d{4}-\d{2}-\d{2}`;
// A note of who decided, and when: one word and a date.
const DECIDED = String.raw`[A-Za-z]+, ${DATE}`;

/** A part of a parenthesis that is a reference: dropped whole. */
const REFERENCE_PART = [
  /^confluence \d+(, (sections?|page) [\d.]+((, | and )[\d.]+)*(, steps? \d+( to \d+)?)?)?$/i,
  /^(sections?|steps?) [\d.]+((, | and | to )[\d.]+)*$/i,
  new RegExp(`^${DECIDED}$`),
  /^slice \d+[a-z]?('s finding)?$/i,
  /^EBA-\d+( slice \d+)?$/,
  /^devices C\d+$/,
  /^moved from [^)]*$/,
  /^`?scripts\/[\w.-]+`?$/,
  /^steps? \d+( to \d+)? of section .*$/,
  /^packages\/domain\/documents, wire-lines\.ts$/,
];

/** Rewrites inside a part of a parenthesis: a reference at its head, the rest kept. */
const PART_REWRITES: [RegExp, string][] = [
  [/^confluence \d+, (sections?|page) [\d.]+((, | and )[\d.]+)*(, steps? \d+( to \d+)?)?[,:] (?!steps? \d)/i, ""],
  [/^confluence \d+: /i, ""],
  [new RegExp(`^${DECIDED}: `), ""],
  [new RegExp(`:? ${DECIDED}$`), ""],
  [new RegExp(`: ${DECIDED}, `), ": "],
  [/^sections? [\d.]+: /i, ""],
  [/^`scripts\/build-fonts\.mts`, and later the dev kit$/, "eBill's, and the dev kit's"],
  [/^packages\/domain\/documents, (typed-money\.ts)$/, "documents/$1"],
  [/, packages\/design-tokens\/fonts\/README\.md$/, ""],
  [/^packages\/domain\/marketplace, formats 1 and 2, until slice \d+ removes them$/, "formats 1 and 2, until they are removed"],
];

/** Rewrites anywhere in a comment's text. */
const REWRITES: [RegExp, string][] = [
  [/^EBA-\d+: (\w)/, (_: string, first: string) => first.toUpperCase()] as unknown as [RegExp, string],
  // "EBA-1 slice 8 (section 8.2: "what the design says"): the rest" keeps what the design says, as the sentence's head.
  [
    /^EBA-\d+(?: slice \d+[a-z]?)? \((?:sections? [\d.]+: )?"(\w)([^"]*)"\): /,
    (_: string, first: string, rest: string) => `${first.toUpperCase()}${rest}: `,
  ] as unknown as [RegExp, string],
  [
    /Slice 1 listed the families and faces the 74 designs of the "eBill template designs" canvas use/,
    "It lists the families and faces eBill's template designs use",
  ],
  [/Slice 2 names each family's/, "It names each family's"],
  [/ Slice 0 measured what they cost\./, ""],
  [/`@ebill-sass\/domain-templates\/(\w+)`/, "`@ebilladdress/templates/$1`"],
  [/eBill's own `scripts\/build-fonts\.mts`/, "eBill's own font tool"],
  [/`scripts\/build-fonts\.mts` does both/, "eBill's font tool does both"],
  [/`scripts\/font-pins\.json`/, "`font-pins.json`"],
  [/Written by scripts\/digit-shapes\.mts;/, "Written by eBill's digit-shapes script;"],
  [new RegExp(`review of ${DATE}: the first rule`), "the first rule"],
];

/** A parenthesis with its references taken out: undefined when nothing else was in it. */
function cleanParenthesis(inner: string): string | undefined {
  const parts = inner.split(/; /).map((part) => {
    if (REFERENCE_PART.some((pattern) => pattern.test(part))) return "";
    let out = part;
    for (const [pattern, replacement] of PART_REWRITES) out = out.replace(pattern, replacement);
    return out;
  });
  const reference = (part: string) => REFERENCE_PART.some((pattern) => pattern.test(part));
  // A part that is a list of references ("EBA-595, Confluence 24248323") goes whole.
  const kept = parts.filter((part) => part !== "" && !reference(part) && !part.split(", ").every(reference));
  return kept.length === 0 ? undefined : kept.join("; ");
}

/** A paragraph of comment text, cleaned. */
export function cleanText(text: string): string {
  let out = text;
  for (const [pattern, replacement] of REWRITES) out = out.replace(pattern, replacement);
  // Parentheses, innermost first, only those that hold a reference.
  out = out.replace(/ ?\(([^()]*)\)/g, (whole, inner: string) => {
    const sectionsOnly = /^(sections?|steps?) [\d.]+((, | and | to )[\d.]+)*(: |$)/i.test(inner);
    if (!INTERNAL.some((pattern) => pattern.test(inner)) && !/devices C\d|moved from/.test(inner) && !sectionsOnly) return whole;
    const kept = cleanParenthesis(inner);
    return kept === undefined ? "" : `${whole.startsWith(" ") ? " " : ""}(${kept})`;
  });
  return out.replace(/ +([.,;:])/g, "$1");
}

/** `words` set in lines of `prefix` text, at most WIDTH wide. */
function flow(words: string, prefix: string): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of words.split(" ")) {
    if (line !== "" && prefix.length + line.length + 1 + word.length > WIDTH) {
      lines.push(prefix + line);
      line = word;
    } else line = line === "" ? word : `${line} ${word}`;
  }
  if (line !== "") lines.push(prefix + line);
  return lines;
}

interface Block {
  start: number;
  end: number;
  lines: string[];
  /** A comment after code on its line. */
  trailing?: boolean;
  /** Each line's prefix (`// `, ` * `, with its indent) and its text. */
  prefix: (line: string) => [string, string];
}

const linePrefix = (line: string): [string, string] => {
  const match = /^([ \t]*\/\/ ?)(.*)$/.exec(line);
  return [match?.[1] ?? "", match?.[2] ?? line];
};

/** Every comment of `source`, consecutive line comments as one block. */
function commentsOf(source: string): { start: number; end: number; kind: ts.SyntaxKind }[] {
  const file = ts.createSourceFile("file.ts", source, ts.ScriptTarget.Latest, true);
  const seen = new Map<number, { start: number; end: number; kind: ts.SyntaxKind }>();
  const visit = (node: ts.Node) => {
    for (const range of [...(ts.getLeadingCommentRanges(source, node.pos) ?? []), ...(ts.getTrailingCommentRanges(source, node.end) ?? [])])
      seen.set(range.pos, { start: range.pos, end: range.end, kind: range.kind });
    node.getChildren(file).forEach(visit);
  };
  visit(file);
  return [...seen.values()].sort((a, b) => a.start - b.start);
}

/** The comment blocks of `source`: a run of line comments on consecutive lines, or one block comment. */
function blocksOf(source: string): Block[] {
  const blocks: Block[] = [];
  for (const comment of commentsOf(source)) {
    const lineStart = source.lastIndexOf("\n", comment.start - 1) + 1;
    const indent = source.slice(lineStart, comment.start);
    if (comment.kind === ts.SyntaxKind.SingleLineCommentTrivia) {
      const last = blocks.at(-1);
      const between = last ? source.slice(last.end, comment.start) : "";
      if (last && /^\n[ \t]*$/.test(between) && last.lines[0]?.startsWith(`${indent}//`)) {
        last.end = comment.end;
        last.lines = source.slice(last.start, last.end).split("\n");
        continue;
      }
      if (!/^[ \t]*$/.test(indent)) {
        // A comment after code on its line: only its own text is cleaned, and it goes with the space before it if emptied.
        blocks.push({ start: comment.start, end: comment.end, lines: [source.slice(comment.start, comment.end)], trailing: true, prefix: linePrefix });
        continue;
      }
      blocks.push({
        start: lineStart,
        end: comment.end,
        lines: [source.slice(lineStart, comment.end)],
        prefix: linePrefix,
      });
    } else {
      blocks.push({
        start: comment.start,
        end: comment.end,
        lines: source.slice(comment.start, comment.end).split("\n"),
        prefix: (line) => {
          const match = /^([ \t]*(?:\/\*\*?|\*(?!\/))? ?)(.*?)( ?\*\/)?$/.exec(line);
          return [match?.[1] ?? "", `${match?.[2] ?? line}${match?.[3] ?? ""}`];
        },
      });
    }
  }
  return blocks;
}

/** A comment block cleaned: each paragraph that changed set again in its own prefix; the rest as it was. */
function cleanBlock(block: Block): string {
  const out: string[] = [];
  let paragraph: { prefix: string; texts: string[]; raw: string[] } | undefined;
  const flush = () => {
    if (!paragraph) return;
    const original = paragraph.texts.join(" ");
    const tail = /( ?\*\/)$/.exec(original)?.[1] ?? "";
    const body = tail ? original.slice(0, -tail.length) : original;
    const cleaned = cleanText(body);
    if (cleaned === body) out.push(...paragraph.raw);
    else if (cleaned.trim() !== "") out.push(...flow(`${cleaned.trim()}${tail}`, paragraph.prefix));
    else if (tail) out.push(`${paragraph.prefix.replace(/\*?\s*$/, "")}${tail.trim()}`);
    paragraph = undefined;
  };
  for (const line of block.lines) {
    const [prefix, text] = block.prefix(line);
    const plain = text.replace(/\*\/$/, "").trim();
    // Paragraphs end at a blank line, an opening or closing line, and before a list item or an indented line.
    // A number only starts a list item with a space after its point: "9.1)" goes on the line before.
    const breaks = plain === "" || /^[-*•]|^\d+\. |^ {2,}/.test(text) || /^\s*\/\*\*?\s*$/.test(line);
    if (breaks) flush();
    if (plain === "" || /^\s*\/\*\*?\s*$/.test(line)) {
      out.push(line);
      continue;
    }
    paragraph ??= { prefix: prefix.replace(/\/\*\*? ?$/, (open) => open), texts: [], raw: [] };
    paragraph.texts.push(text.trim());
    paragraph.raw.push(line);
    if (/^ {2,}/.test(text)) flush();
  }
  flush();
  return out.join("\n");
}

/** `source` with its comments cleaned. */
export function cleanSource(source: string): string {
  let out = source;
  for (const block of blocksOf(source).reverse()) {
    const cleaned = cleanBlock(block);
    const start = block.trailing && cleaned === "" ? out.slice(0, block.start).trimEnd().length : block.start;
    out = out.slice(0, start) + cleaned + out.slice(block.end);
  }
  return out;
}

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? files(join(dir, name)) : [join(dir, name)]));

if (import.meta.url === `file://${process.argv[1] ?? ""}`) {
  const root = process.argv[2] ?? "src";
  for (const file of files(root)
    .filter((name) => name.endsWith(".ts"))
    .sort()) {
    const source = readFileSync(file, "utf8");
    const cleaned = cleanSource(source);
    if (cleaned !== source) writeFileSync(file, cleaned);
  }
}
