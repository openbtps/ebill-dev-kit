// `ebill app samples`: a sample document's values, as a developer types them into a design. Each fact is listed with the
// way the kit writes it by default and the other ways it is found (money's groupings, every date pattern).
import { typeOf, type Kind, type Value } from "./facts.ts";
import { bodyHtml } from "./render.ts";
import { SAMPLE_IMAGES, samplesOf } from "./samples.ts";
import { written, writings } from "./writing.ts";

function line(name: string, value: Value): string {
  const shown = written(value).replace(/\n/g, " / ");
  const others =
    typeOf(value) === "date"
      ? `  (or ${writings(value)
          .map((one) => one.text)
          .filter((text) => text !== written(value))
          .slice(0, 4)
          .join(", ")}, ...)`
      : "";
  const money = typeOf(value) === "money" ? "  (any grouping and decimal mark; a prefix or suffix such as $ or AUD is kept)" : "";
  const lines = written(value).includes("\n") ? "  (its lines: a <br> between them, or any white space)" : "";
  return `  ${name.padEnd(26)} ${shown}${others}${money}${lines}\n`;
}

/** The sample `name` of `kind` (the full one when not given), described for a developer. */
export function describeSample(kind: Kind, name = "full"): string {
  const sample = samplesOf(kind).find((one) => one.name === name);
  if (!sample)
    throw new TypeError(
      `${kind} has no sample "${name}": use ${samplesOf(kind)
        .map((one) => one.name)
        .join(", ")}.`,
    );
  const { document } = sample;
  let out = `The ${kind} sample "${sample.name}": ${sample.title}.\nType these values where you want each fact; the compiler finds each by its value.\n\n`;
  for (const [fact, value] of Object.entries(document.facts)) out += line(fact, value);
  for (const [list, items] of Object.entries(document.lists)) {
    out += `\n  ${list}: ${String(items.length)} rows. Write every row, each in its own element (a <div> or <tr>), drawn alike.\n`;
    items.forEach((item, index) => {
      out += `    row ${String(index + 1)}\n`;
      for (const [key, value] of Object.entries(item)) out += `  ${line(`${list}.${key}`, value)}`;
    });
  }
  if (document.slots.logo) out += `\n  The sender's logo: <img src="${SAMPLE_IMAGES.logo}">\n`;
  if (document.slots.signature) out += `  A drawn signature: <img src="${SAMPLE_IMAGES.signature}">\n`;
  if (document.slots.body) out += `\n  The letter's body: put this in one element, and style its p, h2, ul and li.\n\n${bodyHtml(document.slots.body)}\n`;
  const others = samplesOf(kind).filter((one) => one.name !== sample.name);
  out += `\nOther samples of ${kind} (ebill app samples ${kind} --sample <name>): ${others.map((one) => one.name).join(", ")}.\n`;
  return out;
}
