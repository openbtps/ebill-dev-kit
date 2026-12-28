// Binding by value: which text in a design shows which fact. Nothing in the design is marked; the developer typed the
// sample document's values where they want them, and the compiler finds each by its value, exactly as BoundView's own
// capture does (@btps/boundview, src/snapshot/bind.ts, "Binding by value... nothing in it is marked").
//
// A minimal replica of that binder, not a dependency on it: @btps/boundview is published only as release candidates of
// BTPS 1.2, needs Node 24 (the kit supports 22), and binds BTPS documents rather than eBill's facts. What it keeps of it:
// - every writing of a value BTPS knows (money's groupings, marks, prefix and suffix; nine date patterns; percentages),
//   the longest first, so "4,044.15" is the total before "44.15" could be anything else;
// - a value is found whole, as a word: nothing but space or punctuation beside it;
// - a space in a value matches any white space or line break in the design (an address over lines);
// - a list's rows first, a row at a time, each by its anchor (a line's description), then each row's other facts only
//   inside that row, so a line's amount is never taken for a total;
// - facts written alike (a receipt's total and its amount paid) share their places: each place goes to the fact bound
//   the fewest times yet, a required fact before one that is not.
// What it leaves out: a value split across elements (`<span>INV-</span><b>0042</b>`) is not joined; the compiler says
// so, because a template's field is one node.
import { LISTS, REQUIRED_FACTS, isList, type ListName, type SlotName, type Value } from "./facts.ts";
import type { CapturedElement, CapturedText } from "./capture.ts";
import { SAMPLE_IMAGES, type SampleDocument } from "./samples.ts";
import { writings, type Format } from "./writing.ts";

/** A stretch of a text: the developer's own words, or a fact. */
export interface Piece {
  text: string;
  fact?: string;
  format?: Format;
}

export interface RepeatFound {
  list: ListName;
  /** The element the rows are children of. */
  container: CapturedElement;
  rows: CapturedElement[];
  /** The row before the first that shows no fact: the list's header, repeated on each page. */
  header?: CapturedElement;
}

export interface Problem {
  selector: string;
  property?: string;
  rule?: string;
  reason: string;
}

export interface Binding {
  pieces: Map<CapturedText, Piece[]>;
  repeats: RepeatFound[];
  slots: Map<CapturedElement, SlotName>;
  /** Every element's parent. */
  parents: Map<CapturedElement | CapturedText, CapturedElement>;
  problems: Problem[];
}

const EDGE = /[\s,.;:()[\]{}"'“”‘’!?/|–—·•-]/u;
const isEdge = (char: string | undefined): boolean => char === undefined || EDGE.test(char);
const isSpace = (char: string | undefined): boolean => char !== undefined && /\s/u.test(char);
const isDigit = (char: string | undefined): boolean => char !== undefined && /\d/.test(char);
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every place `want` is written in `text`: a space in it matches any white space. `word`: edged by space or punctuation. */
function places(text: string, want: string, word: boolean): [number, number][] {
  const source = want
    .trim()
    .split(/\s+/)
    .map((part) => escape(part))
    .join("\\s+");
  if (source === "") return [];
  const found: [number, number][] = [];
  for (const match of text.matchAll(new RegExp(source, "gu"))) {
    const start = match.index;
    const end = start + match[0].length;
    if (word && !(isEdge(text[start - 1]) && isEdge(text[end]))) continue;
    found.push([start, end]);
  }
  return found;
}

/** An amount found by its digits, widened to its sign, prefix and suffix; undefined where it is part of another number. */
function moneyAt(text: string, start: number, end: number, format: Format): { start: number; end: number; format: Format } | undefined {
  if (isDigit(text[start - 1]) || isDigit(text[end]) || (/[.,]/.test(text[start - 1] ?? "") && isDigit(text[start - 2]))) return undefined;
  if (/[.,]/.test(text[end] ?? "") && isDigit(text[end + 1])) return undefined;
  let from = start;
  while (from > 0 && !isSpace(text[from - 1]) && start - from < 8 && !isDigit(text[from - 1])) from--;
  if (from === start && text[start - 1] === " " && /^[A-Z]{3}$/.test(text.slice(start - 4, start - 1)) && (start - 4 === 0 || isSpace(text[start - 5])))
    from = start - 4;
  let to = end;
  while (to < text.length && !isSpace(text[to]) && to - end < 8 && !isDigit(text[to])) to++;
  if (to === end && text[to] === " " && /^[A-Z]{3}$/.test(text.slice(to + 1, to + 4)) && (to + 4 === text.length || isSpace(text[to + 4]))) to += 4;
  // Punctuation that closes a sentence is not the amount's: "Total 4,044.15." ends at the 5.
  while (to > end && /[.,;:!?)]/.test(text[to - 1] ?? "") && !text.slice(from, start).includes("(")) to--;
  if (!isEdge(text[from - 1]) || !isEdge(text[to])) return undefined;
  if (!("money" in format)) return undefined;
  const prefix = text.slice(from, start).replace(/^-/, "");
  const suffix = text.slice(end, to);
  return { start: from, end: to, format: { money: { ...format.money, ...(prefix && { prefix }), ...(suffix && { suffix }) } } };
}

interface Candidate {
  item: CapturedText;
  order: number;
  start: number;
  end: number;
  fact: string;
  format?: Format;
}

/** Every place each of `facts` is written in `items`, with the format that writes it there: the longest writing first. */
function candidatesOf(items: { item: CapturedText; order: number }[], facts: [string, Value][]): Candidate[] {
  const out: Candidate[] = [];
  for (const [fact, value] of facts) {
    const money = typeof value === "object" && "money" in value;
    for (const { text, format } of writings(value).sort((a, b) => b.text.length - a.text.length)) {
      const core = money && text.startsWith("-") ? text.slice(1) : text;
      let any = false;
      for (const { item, order } of items) {
        for (const [start, end] of places(item.text, core, !money)) {
          const widened = money && format ? moneyAt(item.text, start, end, format) : { start, end, format };
          if (!widened) continue;
          if (out.some((one) => one.item === item && one.fact === fact && one.start < widened.end && widened.start < one.end)) continue;
          out.push({ item, order, start: widened.start, end: widened.end, fact, ...(widened.format && { format: widened.format }) });
          any = true;
        }
      }
      if (any && !money) break;
    }
  }
  return out;
}

/** The plain text of a letter's markdown body: what a design shows of it. */
export function bodyText(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => line.replace(/^#{1,6}\s+/, "").replace(/^[-*]\s+/, ""))
    .join(" ")
    .replace(/\*\*|\*|_/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Binds `body`'s text to `document`'s facts. */
export function bindDesign(body: CapturedElement, document: SampleDocument): Binding {
  const parents = new Map<CapturedElement | CapturedText, CapturedElement>();
  const texts: { item: CapturedText; order: number }[] = [];
  const elements: CapturedElement[] = [];
  const visit = (element: CapturedElement): void => {
    elements.push(element);
    for (const child of element.children) {
      parents.set(child, element);
      if (child.kind === "text") {
        if (child.text.trim() !== "") texts.push({ item: child, order: texts.length });
      } else visit(child);
    }
  };
  visit(body);
  const problems: Problem[] = [];
  const slots = new Map<CapturedElement, SlotName>();
  const inside = (node: CapturedElement | CapturedText, ancestor: CapturedElement): boolean => {
    for (let at = parents.get(node); at; at = parents.get(at)) if (at === ancestor) return true;
    return false;
  };
  const textOf = (element: CapturedElement): string =>
    element.children
      .map((child) => (child.kind === "text" ? child.text : textOf(child)))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

  // ---- Slots: the sample's images by their file, a letter's body by its whole text ----
  for (const element of elements) {
    if (element.tag !== "img" || !element.src) continue;
    const file = decodeURIComponent(element.src.split(/[?#]/)[0]?.split("/").pop() ?? "");
    if (file === SAMPLE_IMAGES.logo) slots.set(element, "logo");
    else if (file === SAMPLE_IMAGES.signature) slots.set(element, "signature");
  }
  if (document.slots.body !== undefined) {
    const want = bodyText(document.slots.body);
    const holding = elements.filter((element) => textOf(element) === want);
    const deepest = holding.find((element) => !holding.some((other) => other !== element && inside(other, element)));
    if (deepest) slots.set(deepest, "body");
  }
  const inSlot = (node: CapturedText | CapturedElement): boolean => [...slots.keys()].some((slot) => inside(node, slot));
  const free = texts.filter(({ item }) => !inSlot(item));

  const taken = new Map<CapturedText, [number, number][]>();
  const bound = new Map<CapturedText, Candidate[]>();
  const isFree = (candidate: Candidate): boolean => !(taken.get(candidate.item) ?? []).some(([start, end]) => candidate.start < end && start < candidate.end);
  const take = (candidate: Candidate): void => {
    taken.set(candidate.item, [...(taken.get(candidate.item) ?? []), [candidate.start, candidate.end]]);
    bound.set(candidate.item, [...(bound.get(candidate.item) ?? []), candidate]);
  };
  const required = new Set(REQUIRED_FACTS[document.kind]);
  /** Takes the best of `candidates`: longest first; where facts are written alike, the one bound fewest times, required first. */
  const assign = (candidates: Candidate[], catalogue: string[]): void => {
    const takes = new Map<string, number>();
    const sorted = [...candidates].sort((a, b) => b.end - b.start - (a.end - a.start) || a.order - b.order || a.start - b.start);
    for (const candidate of sorted) {
      if (!isFree(candidate)) continue;
      const here = sorted.filter((other) => other.item === candidate.item && other.start === candidate.start && other.end === candidate.end);
      const chosen = here.sort(
        (a, b) =>
          (takes.get(a.fact) ?? 0) - (takes.get(b.fact) ?? 0) ||
          Number(required.has(b.fact)) - Number(required.has(a.fact)) ||
          catalogue.indexOf(a.fact) - catalogue.indexOf(b.fact),
      )[0];
      if (!chosen) continue;
      take(chosen);
      takes.set(chosen.fact, (takes.get(chosen.fact) ?? 0) + 1);
    }
  };

  // ---- Lists: each row by its anchor, in order; then the row's other facts inside it ----
  const repeats: RepeatFound[] = [];
  const rowElements = new Set<CapturedElement>();
  for (const [list, items] of Object.entries(document.lists)) {
    if (!isList(list) || items.length === 0) continue;
    const anchorKey = LISTS[list];
    const anchors: Candidate[] = [];
    let after = -1;
    for (const item of items) {
      const anchorValue = item[anchorKey];
      if (anchorValue === undefined) break;
      const found = candidatesOf(
        free.filter(({ order }) => order > after),
        [[`${list}.${anchorKey}`, anchorValue]],
      ).find(isFree);
      if (!found) break;
      anchors.push(found);
      after = found.order;
    }
    const first = anchors[0];
    const firstParent = first ? parents.get(first.item) : undefined;
    if (!firstParent) continue;
    if (anchors.length < items.length) {
      problems.push({
        selector: firstParent.selector,
        reason: `shows ${String(anchors.length)} of the sample's ${String(items.length)} ${list}: show every one, in order, so the compiler can see the row that repeats`,
      });
      continue;
    }
    // The rows: the children of the anchors' nearest common ancestor, one holding each anchor.
    const chain = (node: CapturedText): CapturedElement[] => {
      const out: CapturedElement[] = [];
      for (let at = parents.get(node); at; at = parents.get(at)) out.unshift(at);
      return out;
    };
    const chains = anchors.map((anchor) => chain(anchor.item));
    let depth = 0;
    while (chains.every((one) => one[depth] !== undefined && one[depth] === chains[0]?.[depth])) depth++;
    const container = chains[0]?.[depth - 1];
    const rows = chains.map((one) => one[depth]);
    if (!container || rows.some((row) => row === undefined) || new Set(rows).size !== rows.length) {
      problems.push({
        selector: firstParent.selector,
        reason: `the sample's ${list} are not each in an element of their own: put each in its own row element (a <div> or <tr>)`,
      });
      continue;
    }
    const rowList = rows as CapturedElement[];
    const elementsOf = container.children.filter((child): child is CapturedElement => child.kind === "element");
    const indexes = rowList.map((row) => elementsOf.indexOf(row));
    if (indexes.some((index, at) => at > 0 && index !== (indexes[at - 1] ?? 0) + 1)) {
      problems.push({ selector: container.selector, reason: `the rows of ${list} are not side by side: nothing may stand between two rows of a list` });
      continue;
    }
    for (const anchor of anchors) take(anchor);
    rowList.forEach((row, index) => {
      rowElements.add(row);
      const item = items[index] ?? {};
      const facts = Object.entries(item)
        .filter(([key]) => key !== anchorKey)
        .map(([key, value]): [string, Value] => [`${list}.${key}`, value]);
      assign(
        candidatesOf(
          free.filter(({ item: text }) => inside(text, row)),
          facts,
        ),
        facts.map(([fact]) => fact),
      );
    });
    const before = elementsOf[(indexes[0] ?? 0) - 1];
    repeats.push({ list, container, rows: rowList, ...(before && { header: before }) });
  }

  // ---- Every other fact, anywhere but in a row ----
  const inRow = (item: CapturedText): boolean => [...rowElements].some((row) => inside(item, row));
  const facts = Object.entries(document.facts);
  assign(
    candidatesOf(
      free.filter(({ item }) => !inRow(item)),
      facts,
    ),
    facts.map(([fact]) => fact),
  );

  // A header shows no fact: a row before the first that shows one is not the list's header.
  for (const repeat of repeats) {
    const header = repeat.header;
    if (header && free.some(({ item }) => inside(item, header) && (bound.get(item) ?? []).length > 0)) delete repeat.header;
  }

  // ---- Each text, in pieces ----
  const pieces = new Map<CapturedText, Piece[]>();
  for (const { item } of texts) {
    const found = (bound.get(item) ?? []).sort((a, b) => a.start - b.start);
    const out: Piece[] = [];
    let at = 0;
    for (const candidate of found) {
      if (candidate.start > at) out.push({ text: item.text.slice(at, candidate.start) });
      out.push({ text: item.text.slice(candidate.start, candidate.end), fact: candidate.fact, ...(candidate.format && { format: candidate.format }) });
      at = candidate.end;
    }
    if (at < item.text.length) out.push({ text: item.text.slice(at) });
    pieces.set(item, out);
  }
  return { pieces, repeats, slots, parents, problems };
}
