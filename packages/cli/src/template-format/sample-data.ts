// What eBill's sample documents say, as eBill writes it: the text a developer types into a design where each fact goes,
// in every way eBill can write it (money with its currency's mark, with its code, or plain; a date short, long or as
// numbers), and each list's rows. The samples and the writing are eBill's own (@ebilladdress/templates), so a value the
// compiler finds in a design is one eBill writes exactly as the design shows it.
import { FACTS, FACT_NAMES, FIELD_FORMATS, type FactName, type Kind, type ListName } from "@ebilladdress/templates";
import { SAMPLES, type AnySample } from "@ebilladdress/templates/samples";
import { boundText, factText, type CompileInput } from "@ebilladdress/templates/values";

export type FieldFormat = (typeof FIELD_FORMATS)[keyof typeof FIELD_FORMATS][number];

/** A kind's samples, in eBill's order: its full sample first. */
export const samplesFor = (kind: Kind): AnySample[] => SAMPLES.filter((sample) => sample.kind === kind);

/** A kind's full sample: the one a developer types into a design. */
export function fullSample(kind: Kind): AnySample {
  const [full] = samplesFor(kind);
  if (!full) throw new Error(`eBill has no sample of ${kind}`);
  return full;
}

/** What the engine compiles of a sample. */
export const inputOf = (sample: AnySample): CompileInput => ({
  kind: sample.kind,
  document: sample.document,
  sender: sample.sender,
  recipient: sample.recipient,
  ...(sample.logo ? { logo: sample.logo } : {}),
});

/** One way a fact is written: its text, the field format that writes it so, and whether it is markdown (notes, a body). */
export interface Writing {
  fact: FactName;
  text: string;
  format?: FieldFormat;
  markdown: boolean;
}

const formatsOf = (fact: FactName): readonly (FieldFormat | undefined)[] => {
  const value = FACTS[fact].value;
  return value === "money" ? FIELD_FORMATS.money : value === "date" ? FIELD_FORMATS.date : [undefined];
};

/** Every fact `sample` has (lists and slots aside), in every way eBill writes it: the default way first. */
export function writingsOf(sample: AnySample): Writing[] {
  const input = inputOf(sample);
  const out: Writing[] = [];
  for (const fact of FACT_NAMES) {
    const kinds: readonly Kind[] = FACTS[fact].kinds;
    if (!kinds.includes(sample.kind)) continue;
    const seen = new Set<string>();
    for (const format of formatsOf(fact)) {
      const written = factText(fact, format, input);
      if (!written || seen.has(written.text)) continue;
      seen.add(written.text);
      out.push({ fact, text: written.text, markdown: written.markdown, ...(format === undefined ? {} : { format }) });
    }
  }
  return out;
}

/** A cell of a list's row: what it shows, and whether it holds figures, the entry's amount among them. */
export interface Cell {
  key: string;
  text: string;
  numeric: boolean;
  amount: boolean;
}

/** A list's rows as a design shows them: each found by its anchor (a line's description), then its other cells. */
export interface ListRows {
  list: ListName;
  rows: { anchor: string; cells: Cell[] }[];
}

type Doc = Record<string, unknown>;

const LINE_ROLES = { description: false, quantity: true, unitPrice: true, discount: true, tax: true, lineTotal: true } as const;

function linesOf(input: CompileInput): ListRows | undefined {
  const items = (input.document as Doc).lineItems as { columns: string[]; roles?: Record<string, string>; rows: Record<string, unknown>[] } | undefined;
  if (!items || items.rows.length === 0) return undefined;
  const roles = items.roles ?? {};
  const described = items.columns.find((column) => roles[column] === "description") ?? items.columns[0];
  const rows = items.rows.map((_, index) => {
    const write = (column: string) => boundText(input, `lineItems.rows.${String(index)}.${column}`, "symbol")?.text;
    const cells: Cell[] = [];
    for (const column of items.columns) {
      const role = roles[column];
      if (column === described || role === undefined || !Object.hasOwn(LINE_ROLES, role)) continue;
      const text = write(column);
      if (text) cells.push({ key: role, text, numeric: LINE_ROLES[role as keyof typeof LINE_ROLES], amount: role === "lineTotal" });
    }
    return { anchor: (described && write(described)) ?? "", cells };
  });
  return { list: "lines", rows };
}

const PAYSLIP_TABLES = {
  earnings: { anchor: ["description", "category"], figures: ["rate", "quantity", "amount"], words: ["rateUnit"] },
  deductions: { anchor: ["description", "category"], figures: ["amount"], words: ["payee.name"] },
  contributions: { anchor: ["fund.name", "category"], figures: ["amount"], words: [] },
  leave: { anchor: ["description", "category"], figures: ["balance", "accrued", "taken"], words: ["unit"] },
} as const;

function payslipTable(input: CompileInput, list: keyof typeof PAYSLIP_TABLES): ListRows | undefined {
  const entries = (input.document as Doc)[list];
  if (!Array.isArray(entries) || entries.length === 0) return undefined;
  const spec = PAYSLIP_TABLES[list];
  const rows = entries.map((_, index) => {
    const write = (key: string) => boundText(input, `${list}.${String(index)}.${key}`, "symbol")?.text;
    const anchor = spec.anchor.map(write).find((text) => text !== undefined) ?? "";
    const cells: Cell[] = [
      ...spec.figures.flatMap((key) => {
        const text = write(key);
        return text ? [{ key, text, numeric: true, amount: key === "amount" }] : [];
      }),
      ...spec.words.flatMap((key) => {
        const text = write(key);
        return text ? [{ key, text, numeric: false, amount: false }] : [];
      }),
    ];
    return { anchor, cells };
  });
  return { list, rows };
}

function keyed(input: CompileInput, list: "identifiers" | "yearToDate", field: string, values: Record<string, unknown> | undefined): ListRows | undefined {
  const keys = Object.keys(values ?? {});
  if (keys.length === 0) return undefined;
  const rows = keys.flatMap((key) => {
    const text = boundText(input, `${field}.${key}`, "symbol")?.text;
    return text ? [{ anchor: text, cells: [] }] : [];
  });
  return { list, rows };
}

/** Each list `sample` has, its rows in order. */
export function listsOf(sample: AnySample): ListRows[] {
  const input = inputOf(sample);
  const doc = sample.document as Doc;
  const lists = [
    linesOf(input),
    ...(Object.keys(PAYSLIP_TABLES) as (keyof typeof PAYSLIP_TABLES)[]).map((list) => payslipTable(input, list)),
    keyed(input, "identifiers", "issuer.identifiers", (doc.issuer as { identifiers?: Record<string, unknown> } | undefined)?.identifiers),
    keyed(input, "yearToDate", "yearToDate", doc.yearToDate as Record<string, unknown> | undefined),
  ];
  return lists.filter((one): one is ListRows => one !== undefined);
}

/** A letter's body as markdown, when the sample has one. */
export function bodyOf(sample: AnySample): string | undefined {
  const body = (sample.document as Doc).body as { content?: unknown } | undefined;
  return typeof body?.content === "string" ? body.content : undefined;
}

/** The plain text a design shows of markdown (a letter's body, an invoice's notes): its marks taken out. */
export function plainOf(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => line.replace(/^#{1,6}\s+/, "").replace(/^\s*(?:[-*]|\d+\.)\s+/, ""))
    .join(" ")
    .replace(/\*\*|\*|__|_/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Whether a sample draws a signature: a letter's or an agreement's signatory with one. */
export function hasSignature(sample: AnySample): boolean {
  const signatory = (sample.document as Doc).signatory as { visualSignature?: unknown } | undefined;
  return signatory?.visualSignature !== undefined;
}
