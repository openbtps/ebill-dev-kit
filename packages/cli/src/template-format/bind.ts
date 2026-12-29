// Binding by value: which text in a design shows which fact. Nothing in the design is marked; the developer typed eBill's
// sample document's values where they want them, and the compiler finds each by its value, as BoundView's own capture
// does (@btps/boundview, snapshot/bind.ts: "Binding by value... nothing in it is marked").
//
// - A value is found as eBill writes it (sample-data.ts): money with its currency's mark ("A$8,810.00"), with its code
//   ("8,810.00 AUD") or plain ("8,810.00"); a date short, long or as numbers. The longest writing first, so the total is
//   never taken for a part of another figure; a value is found whole, as a word, with nothing but space or punctuation
//   beside it; a space in a value matches any white space or line break in the design (an address over lines).
// - A list's rows first, a row at a time, each by its anchor (a line's description, an earning's), then each row's other
//   cells only inside that row, so a line's amount is never taken for a total. eBill draws a list's columns and names
//   them: a design's rows give their look.
// - The totals, written one to a row (subtotal, tax, total, in that order), are eBill's totals list: eBill adds the
//   discount's row when an invoice has one.
// - Facts written alike (a receipt's total and its amount paid) share their places: each place goes to the fact bound
//   the fewest times yet, a fact the kind requires before one it does not.
// - A letter's body and an invoice's notes are markdown: found as the one element whose text is theirs, marks aside.
// What it leaves out: a value split across elements (`<span>HV-</span><b>2026-0412</b>`) is not joined; the compiler
// says so, because a template's field is one node.
import { isFactName, requiredOf, type FactName, type ListName, type SlotName } from "@ebilladdress/templates";
import type { AnySample } from "@ebilladdress/templates/samples";
import type { CapturedElement, CapturedText } from "./capture.ts";
import { SAMPLE_FILES } from "./sample-images.ts";
import { bodyOf, hasSignature, listsOf, plainOf, writingsOf, type Cell, type FieldFormat } from "./sample-data.ts";

/** A stretch of a text: the developer's own words, or a fact. */
export interface Piece {
  text: string;
  fact?: FactName;
  format?: FieldFormat;
}

/** A list the design shows: its rows, the element they are children of, and its header row. */
export interface RepeatFound {
  list: ListName;
  container: CapturedElement;
  rows: CapturedElement[];
  /** The row before the first that shows no fact: the list's header, repeated on each page. */
  header?: CapturedElement;
  /** What each text of the rows shows: the row's anchor (its words), or one of its cells. */
  cells: Map<CapturedText, Cell | "anchor">;
}

export interface Problem {
  selector: string;
  property?: string;
  rule?: string;
  reason: string;
}

export type Rich = "body" | "document.notes";

export interface Binding {
  pieces: Map<CapturedText, Piece[]>;
  repeats: RepeatFound[];
  slots: Map<CapturedElement, SlotName>;
  /** The elements showing markdown: a letter's body, an invoice's notes. */
  rich: Map<CapturedElement, Rich>;
  /** Every element's parent. */
  parents: Map<CapturedElement | CapturedText, CapturedElement>;
  problems: Problem[];
}

const EDGE = /[\s,.;:()[\]{}"'“”‘’!?/|–—·•-]/u;
const isEdge = (char: string | undefined): boolean => char === undefined || EDGE.test(char);
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every place `want` is written in `text`, edged by space or punctuation: a space in it matches any white space. */
function places(text: string, want: string): [number, number][] {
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
    if (isEdge(text[start - 1]) && isEdge(text[end])) found.push([start, end]);
  }
  return found;
}

interface Candidate {
  item: CapturedText;
  order: number;
  start: number;
  end: number;
  /** A fact, or (in a list's row) the cell's key. */
  name: string;
  format?: FieldFormat;
}

interface Want {
  name: string;
  text: string;
  format?: FieldFormat;
}

/** Every place each of `wants` is written in `items`: the longest writing first. */
function candidatesOf(items: { item: CapturedText; order: number }[], wants: Want[]): Candidate[] {
  const out: Candidate[] = [];
  for (const want of [...wants].sort((a, b) => b.text.length - a.text.length)) {
    for (const { item, order } of items) {
      for (const [start, end] of places(item.text, want.text)) {
        if (out.some((one) => one.item === item && one.name === want.name && one.start < end && start < one.end)) continue;
        out.push({ item, order, start, end, name: want.name, ...(want.format && { format: want.format }) });
      }
    }
  }
  return out;
}

const TOTALS: readonly string[] = ["totals.subtotal", "totals.tax", "totals.total"];

/** Binds `body`'s text to `sample`'s facts, lists, slots and markdown. */
export function bindDesign(body: CapturedElement, sample: AnySample): Binding {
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
  const rich = new Map<CapturedElement, Rich>();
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

  // ---- Slots: the sample's images by their file; markdown by its whole text ----
  for (const element of elements) {
    if (element.tag !== "img" || !element.src) continue;
    const file = decodeURIComponent(element.src.split(/[?#]/)[0]?.split("/").pop() ?? "");
    if (file === SAMPLE_FILES.logo) slots.set(element, "logo");
    else if (file === SAMPLE_FILES.signature) {
      if (hasSignature(sample)) slots.set(element, "signature");
      else problems.push({ selector: element.selector, reason: `a ${sample.kind} has no signature: only a letter's or an agreement's signatory signs` });
    }
  }
  const markdown: [Rich, string | undefined][] = [
    ["body", bodyOf(sample)],
    ["document.notes", writingsOf(sample).find((writing) => writing.fact === "document.notes")?.text],
  ];
  for (const [name, value] of markdown) {
    if (value === undefined) continue;
    // Compared without white space: how a design spaces its blocks and inline words is its own.
    const want = plainOf(value).replace(/\s+/g, "");
    const holding = elements.filter((element) => textOf(element).replace(/\s+/g, "") === want);
    const deepest = holding.find((element) => !holding.some((other) => other !== element && inside(other, element)));
    if (deepest) rich.set(deepest, name);
  }
  const inSlot = (node: CapturedText | CapturedElement): boolean => [...slots.keys(), ...rich.keys()].some((slot) => inside(node, slot));
  const free = texts.filter(({ item }) => !inSlot(item));

  const taken = new Map<CapturedText, [number, number][]>();
  const bound = new Map<CapturedText, Candidate[]>();
  const isFree = (candidate: Candidate): boolean => !(taken.get(candidate.item) ?? []).some(([start, end]) => candidate.start < end && start < candidate.end);
  const take = (candidate: Candidate): void => {
    taken.set(candidate.item, [...(taken.get(candidate.item) ?? []), [candidate.start, candidate.end]]);
    bound.set(candidate.item, [...(bound.get(candidate.item) ?? []), candidate]);
  };
  const required = new Set<string>(requiredOf(sample.kind).facts);
  /** Takes the best of `candidates`: longest first; where names are written alike, the one taken fewest times, required first. */
  const assign = (candidates: Candidate[], order: string[]): Candidate[] => {
    const takes = new Map<string, number>();
    const chosen: Candidate[] = [];
    const sorted = [...candidates].sort((a, b) => b.end - b.start - (a.end - a.start) || a.order - b.order || a.start - b.start);
    for (const candidate of sorted) {
      if (!isFree(candidate)) continue;
      const here = sorted.filter((other) => other.item === candidate.item && other.start === candidate.start && other.end === candidate.end);
      const best = here.sort(
        (a, b) =>
          (takes.get(a.name) ?? 0) - (takes.get(b.name) ?? 0) ||
          Number(required.has(b.name)) - Number(required.has(a.name)) ||
          order.indexOf(a.name) - order.indexOf(b.name),
      )[0];
      if (!best) continue;
      take(best);
      chosen.push(best);
      takes.set(best.name, (takes.get(best.name) ?? 0) + 1);
    }
    return chosen;
  };
  const chain = (node: CapturedText | CapturedElement): CapturedElement[] => {
    const out: CapturedElement[] = [];
    for (let at = parents.get(node); at; at = parents.get(at)) out.unshift(at);
    return out;
  };
  const elementsOf = (element: CapturedElement): CapturedElement[] => element.children.filter((child): child is CapturedElement => child.kind === "element");

  /** The rows that hold `anchors`, one each: the children of their nearest common ancestor; or why there are none. */
  const rowsOf = (anchors: CapturedText[], what: string): { container: CapturedElement; rows: CapturedElement[] } | Problem => {
    const chains = anchors.map(chain);
    let depth = 0;
    while (chains.every((one) => one[depth] !== undefined && one[depth] === chains[0]?.[depth])) depth++;
    const container = chains[0]?.[depth - 1];
    const rows = chains.map((one) => one[depth]);
    const first = anchors[0] ? parents.get(anchors[0]) : undefined;
    if (!container || rows.some((row) => row === undefined) || new Set(rows).size !== rows.length)
      return {
        selector: first?.selector ?? "body",
        reason: `the sample's ${what} are not each in an element of their own: put each in its own row element (a <div> or <tr>)`,
      };
    const own = rows as CapturedElement[];
    const indexes = own.map((row) => elementsOf(container).indexOf(row));
    if (indexes.some((index, at) => at > 0 && index !== (indexes[at - 1] ?? 0) + 1))
      return { selector: container.selector, reason: `the rows of ${what} are not side by side: nothing may stand between two rows of a list` };
    return { container, rows: own };
  };

  // ---- Lists: each row by its anchor, in order; then the row's cells inside it ----
  const repeats: RepeatFound[] = [];
  const rowElements = new Set<CapturedElement>();
  for (const { list, rows: items } of listsOf(sample)) {
    const anchors: Candidate[] = [];
    let after = -1;
    for (const item of items) {
      const found = candidatesOf(
        free.filter(({ order }) => order > after),
        [{ name: "anchor", text: item.anchor }],
      ).find(isFree);
      if (!found) break;
      anchors.push(found);
      after = found.order;
    }
    const firstParent = anchors[0] ? parents.get(anchors[0].item) : undefined;
    if (!firstParent) continue;
    if (anchors.length < items.length) {
      problems.push({
        selector: firstParent.selector,
        reason: `shows ${String(anchors.length)} of the sample's ${String(items.length)} ${list}: show every one, in order, so the compiler can see the row that repeats`,
      });
      continue;
    }
    const found = rowsOf(
      anchors.map((anchor) => anchor.item),
      list,
    );
    if ("reason" in found) {
      problems.push(found);
      continue;
    }
    const cells = new Map<CapturedText, Cell | "anchor">();
    for (const anchor of anchors) {
      take(anchor);
      cells.set(anchor.item, "anchor");
    }
    found.rows.forEach((row, index) => {
      rowElements.add(row);
      const rowCells = items[index]?.cells ?? [];
      const chosen = assign(
        candidatesOf(
          free.filter(({ item }) => inside(item, row)),
          rowCells.map((cell) => ({ name: cell.key, text: cell.text })),
        ),
        rowCells.map((cell) => cell.key),
      );
      for (const candidate of chosen) {
        const cell = rowCells.find((one) => one.key === candidate.name);
        if (cell && !cells.has(candidate.item)) cells.set(candidate.item, cell);
      }
    });
    const siblings = elementsOf(found.container);
    const before = found.rows[0] ? siblings[siblings.indexOf(found.rows[0]) - 1] : undefined;
    repeats.push({ list, container: found.container, rows: found.rows, cells, ...(before && { header: before }) });
  }

  // ---- Every other fact, anywhere but in a row ----
  const inRow = (item: CapturedText): boolean => [...rowElements].some((row) => inside(item, row));
  const writings = writingsOf(sample).filter((writing) => !writing.markdown);
  const chosen = assign(
    candidatesOf(
      free.filter(({ item }) => !inRow(item)),
      writings.map((writing) => ({ name: writing.fact, text: writing.text, ...(writing.format && { format: writing.format }) })),
    ),
    writings.map((writing) => writing.fact),
  );

  // ---- The totals, one to a row, in eBill's order: eBill's totals list ----
  // A receipt's total and its amount paid are written alike: the one in the totals' rows is the total.
  const paid = chosen.find((candidate) => candidate.name === "payment.amount");
  const total = chosen.find((candidate) => candidate.name === "totals.total");
  const before = (candidate: Candidate) => chosen.filter((one) => one.order < candidate.order && TOTALS.includes(one.name)).length;
  const written = (candidate: Candidate) => candidate.item.text.slice(candidate.start, candidate.end);
  if (paid && total && written(paid) === written(total) && before(paid) > before(total)) {
    [paid.name, total.name] = [total.name, paid.name];
  }
  const totals = chosen.filter((candidate) => TOTALS.includes(candidate.name)).sort((a, b) => a.order - b.order);
  const sequence = totals.map((candidate) => TOTALS.indexOf(candidate.name));
  if (totals.length >= 2 && sequence.every((at, index) => index === 0 || at > (sequence[index - 1] ?? 0)) && totals.at(-1)?.name === "totals.total") {
    const found = rowsOf(
      totals.map((candidate) => candidate.item),
      "totals",
    );
    if (!("reason" in found)) {
      const cells = new Map<CapturedText, Cell | "anchor">();
      for (const candidate of totals)
        cells.set(candidate.item, { key: candidate.name, text: candidate.item.text, numeric: true, amount: candidate.name === "totals.total" });
      for (const row of found.rows) rowElements.add(row);
      repeats.push({ list: "totals", container: found.container, rows: found.rows, cells });
    }
  }

  // A header shows no fact: a row before the first that shows one is not the list's header.
  for (const repeat of repeats) {
    const header = repeat.header;
    if (header && free.some(({ item }) => inside(item, header) && (bound.get(item) ?? []).length > 0)) delete repeat.header;
  }

  // ---- Each text, in pieces ----
  const pieces = new Map<CapturedText, Piece[]>();
  for (const { item } of texts) {
    const found = (bound.get(item) ?? []).filter((candidate) => isFactName(candidate.name)).sort((a, b) => a.start - b.start);
    const out: Piece[] = [];
    let at = 0;
    for (const candidate of found) {
      if (candidate.start > at) out.push({ text: item.text.slice(at, candidate.start) });
      out.push({
        text: item.text.slice(candidate.start, candidate.end),
        fact: candidate.name as FactName,
        ...(candidate.format && { format: candidate.format }),
      });
      at = candidate.end;
    }
    if (at < item.text.length) out.push({ text: item.text.slice(at) });
    pieces.set(item, out);
  }
  return { pieces, repeats, slots, rich, parents, problems };
}
