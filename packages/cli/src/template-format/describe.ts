// `ebill app samples`: a sample document's values, as a developer types them into a design. eBill's own samples
// (@ebilladdress/templates), each fact written as eBill writes it, with the other ways eBill can write it: type any
// one of them, and the compiler finds the fact and how it is to be written.
import type { Kind } from "@ebilladdress/templates";
import { SAMPLE_FILES } from "./sample-images.ts";
import { bodyOf, samplesFor, hasSignature, listsOf, plainOf, writingsOf, type Writing } from "./sample-data.ts";

const FORMAT_WORDS: Record<string, string> = {
  symbol: "with its currency's mark",
  code: "with its currency's code",
  plain: "as a plain number",
  short: "short",
  long: "long",
  numeric: "as numbers",
};

function line(fact: string, writings: Writing[]): string {
  const [first, ...others] = writings;
  if (!first) return "";
  const shown = first.markdown ? plainOf(first.text) : first.text;
  const ways = others.length > 0 ? `  (or ${others.map((one) => `"${one.text}" ${FORMAT_WORDS[one.format ?? ""] ?? ""}`.trim()).join(", ")})` : "";
  return `  ${fact.padEnd(24)} ${shown}${ways}\n`;
}

/** The sample `name` of `kind` (its full sample when not given), described for a developer. */
export function describeSample(kind: Kind, name = "full"): string {
  const samples = samplesFor(kind);
  const sample = samples.find((one) => one.id === `${kind}/${name}`);
  if (!sample) throw new TypeError(`${kind} has no sample "${name}": use ${samples.map((one) => one.id.slice(kind.length + 1)).join(", ")}.`);
  let out = `The ${kind} sample "${name}": ${sample.title}.\nType these values where you want each fact; the compiler finds each by its value.\n\n`;
  const byFact = new Map<string, Writing[]>();
  for (const writing of writingsOf(sample)) byFact.set(writing.fact, [...(byFact.get(writing.fact) ?? []), writing]);
  for (const [fact, writings] of byFact) if (fact !== "document.notes") out += line(fact, writings);
  for (const { list, rows } of listsOf(sample)) {
    out += `\n  ${list}: ${String(rows.length)} rows. Write every one, each in its own element (a <div> or <tr>), drawn alike; eBill draws the columns.\n`;
    rows.forEach((row, index) => {
      out += `    ${String(index + 1)}. ${row.anchor}${row.cells.length > 0 ? `  (${row.cells.map((cell) => cell.text).join(", ")})` : ""}\n`;
    });
  }
  if (sample.logo) out += `\n  The sender's logo: <img src="${SAMPLE_FILES.logo}">\n`;
  if (hasSignature(sample)) out += `  The signatory's drawn signature: <img src="${SAMPLE_FILES.signature}">\n`;
  const notes = writingsOf(sample).find((writing) => writing.fact === "document.notes");
  if (notes) out += `\n  The notes (markdown): put them in one element, and style its p, ul, li, strong and em.\n\n${notes.text}\n`;
  const body = bodyOf(sample);
  if (body !== undefined) out += `\n  The letter's body (markdown): put it in one element, and style its p, h2, ul, li, strong and em.\n\n${body}\n`;
  const others = samples.filter((one) => one !== sample);
  out += `\nOther samples of ${kind} (ebill app samples ${kind} --sample <name>): ${others.map((one) => one.id.slice(kind.length + 1)).join(", ")}.\n`;
  return out;
}
