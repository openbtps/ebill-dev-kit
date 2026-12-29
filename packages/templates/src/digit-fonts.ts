// The fonts whose digits are checked (font-digits.ts): those a fact can be drawn in (founder, 2026-12-29). Any font
// BoundView can carry is allowed; the digit check is there so that money, dates and numbers are legible. So a font is
// checked when some fact whose value can have digits can be drawn in it: a field's face, the faces its `styles` name
// (a rich text's paragraphs, headings, lists, bold and italic), a list's cells and figures, and a letter's body. A font
// only static words are drawn in (labels, headings, decoration) is not: the compile still refuses a glyph it lacks.
// Every face is resolved as the engine resolves it (engine/theme.ts), and where it may draw a face it is counted.
import { FACTS, isFactName, type FactName } from "./facts.ts";
import type { RichStyles } from "./node-parts.ts";
import type { Node, RepeatNode } from "./nodes.ts";
import type { Template } from "./schema.ts";
import { allTrees, visits } from "./walk.ts";

/** A style and a face as a node names them: the face, when given, wins over the style's. */
interface TypeName {
  style?: string | undefined;
  face?: string | undefined;
}

/**
 * The text facts eBill is certain hold no digit. None yet: every text fact of the catalogue can hold one (a number, a
 * phone, an address, an email, a business name such as "7-Eleven", a title such as "Invoice 2026"), and a fact that
 * may is taken to.
 */
const NO_DIGITS: ReadonlySet<FactName> = new Set();

/** Whether a fact's value can have digits: money, dates and percentages always; text unless certain; an unknown name too. */
const canHaveDigits = (fact: string): boolean => !isFactName(fact) || FACTS[fact].value !== "text" || !NO_DIGITS.has(fact);

/** The font a type is drawn in, as `Theme.type` finds it: the node's face over its style's, an unknown one as the body's. */
function fontOf(template: Template, type: TypeName, fallback: string): string | undefined {
  const { styles, faces } = template.theme;
  const style = styles[type.style ?? fallback] ?? styles[fallback] ?? styles.body;
  const face = type.face ?? style?.face ?? "body";
  return faces[face] ?? faces.body;
}

/** The types rich text may be drawn in: paragraphs, headings and lists, each plain, bold and italic (engine/rich.ts). */
function richTypes(own: TypeName, styles: RichStyles): [TypeName, string][] {
  const paragraph = { ...own, style: styles.paragraph ?? own.style };
  const blocks: [TypeName, string][] = [
    [paragraph, "body"],
    [{ style: styles.heading ?? "heading" }, "heading"],
    [{ ...paragraph, style: styles.list ?? paragraph.style }, "body"],
  ];
  const faces = [undefined, styles.bold, styles.italic].filter((face, at) => at === 0 || face !== undefined);
  return blocks.flatMap(([type, fallback]) => faces.map((face): [TypeName, string] => [face === undefined ? type : { ...type, face }, fallback]));
}

/** The types a list's values are drawn in (engine/lists.ts, payslip-lists.ts, table.ts); its own words (labels) are not. */
function listTypes(node: RepeatNode): [TypeName, string][] {
  const body = node.cells?.body;
  const figures = node.cells?.figures;
  if (node.list === "identifiers") return [[{ style: body ?? "small" }, "small"]];
  if (node.list === "totals" || node.list === "yearToDate")
    return [
      [{ style: body ?? "body" }, "body"],
      [{ style: figures ?? "figures" }, "body"],
    ];
  return [
    [{ style: body ?? "body" }, "body"],
    [{ style: figures ?? body ?? "body" }, "body"],
    ...(node.cells?.amount === undefined ? [] : [[{ style: node.cells.amount }, "body"] as [TypeName, string]]),
  ];
}

/** The types a node draws a fact in: a field's (all its rich styles, whatever its fact), a list's values, a letter's body. */
function factTypes(node: Node): [TypeName, string][] {
  if (node.type === "field") return canHaveDigits(node.fact) ? [[node, "body"], ...richTypes(node, node.styles ?? {})] : [];
  if (node.type === "repeat" && node.list !== undefined) return listTypes(node);
  if (node.type === "slot" && node.slot === "body") return richTypes({}, node.styles ?? {});
  return [];
}

/** The fonts, by their key in `template.fonts`, that a fact whose value can have digits may be drawn in. */
export function digitFonts(template: Template): Set<string> {
  const fonts = new Set<string>();
  for (const tree of allTrees(template)) {
    for (const { node } of visits(tree)) {
      for (const [type, fallback] of factTypes(node)) {
        const font = fontOf(template, type, fallback);
        if (font !== undefined) fonts.add(font);
      }
    }
  }
  return fonts;
}
