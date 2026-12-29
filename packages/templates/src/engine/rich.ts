// Rich text drawn (Confluence 24248323, section 4.1, the slot helper): a letter's body, or a document's notes, as a
// column of blocks in the template's styles for paragraphs, headings and lists, its bold and italic words in the faces
// the template names for them. Every block is the same fact, each of its runs bound to the range of the value it shows,
// so the whole value is covered and wraps by the receiver's rule. A list item's bullet is a small circle (a shape, so
// no font needs a bullet glyph); a numbered item's number is drawn as it is written, as a label.
import type { RichStyles } from "../node-parts.ts";
import { blocksOf, BOLD, ITALIC, type Block } from "./blocks.ts";
import { UNPLACED, type Box, type FrameBox, type ShapeBox, type TextBox, type TextContent } from "./boxes.ts";
import { frameBox, textBox, type BuildContext } from "./context.ts";
import { measure } from "./text.ts";
import type { TypeNode, TypeSpec } from "./theme.ts";

export interface RichText {
  origin: string;
  /** The value as written, and the fact it is (its binding). */
  content: Omit<TextContent, "paragraphs">;
  markdown: boolean;
  /** The node's own type: what a paragraph is set in when no paragraph style is named. */
  own: TypeNode;
  styles: RichStyles;
}

interface Set3 {
  plain: TypeSpec;
  bold: TypeSpec;
  italic: TypeSpec;
}

/** A block's type, with its bold and italic: the same type in the faces named for them (bold and italic both: bold). */
function setOf(ctx: BuildContext, node: TypeNode, fallback: string, styles: RichStyles): Set3 {
  const face = (name: string | undefined) => (name === undefined ? {} : { face: name });
  return {
    plain: ctx.theme.type(node, fallback),
    bold: ctx.theme.type({ ...node, ...face(styles.bold) }, fallback),
    italic: ctx.theme.type({ ...node, ...face(styles.italic) }, fallback),
  };
}

/** A block's text: its characters, set in its type, bold and italic words in theirs (`marks`: 1 bold, 2 italic). */
function blockText(ctx: BuildContext, rich: RichText, block: Block, set: Set3, marks: readonly number[]): TextBox | undefined {
  const emphasised = block.indices.some((at) => (marks[at] ?? 0) !== 0);
  const styled = emphasised ? { types: [set.bold, set.italic], marks } : undefined;
  return textBox(ctx, rich.origin, rich.content, set.plain, { paragraphs: [block.indices], rich: styled });
}

/** A list item's marker, as wide as its column: a bullet beside the first line, or the item's number. */
function markerOf(ctx: BuildContext, origin: string, block: Block, text: TextBox): FrameBox | undefined {
  const size = text.type.size;
  if (block.marker && "number" in block.marker) {
    const label = textBox(ctx, origin, { source: block.marker.number }, text.type);
    if (!label) return undefined;
    const width = Math.max(1.5 * size, measure(label.set, block.marker.number) + 0.4 * size);
    return frameBox(origin, { size: { width }, children: [label] });
  }
  const dot = 0.35 * size;
  const bullet: ShapeBox = {
    kind: "shape",
    origin,
    size: { width: dot, height: dot },
    ...UNPLACED,
    shape: { type: "shape", shape: "ellipse", fill: text.type.colour },
  };
  const top = Math.max(0, text.baseline - 0.3 * size - dot / 2);
  return frameBox(origin, { size: { width: 1.5 * size }, align: "start", padding: [top, 0, 0, 0.5 * size - dot / 2], children: [bullet] });
}

/** One block as a box: its text, or a list item's row of marker and text. */
function blockBox(ctx: BuildContext, rich: RichText, block: Block, sets: Record<Block["kind"], Set3>, marks: readonly number[]): Box | undefined {
  const text = blockText(ctx, rich, block, sets[block.kind], marks);
  // A heading never ends a page alone: it is kept with what it heads (pages.ts).
  if (text && block.kind === "heading") return { ...text, keepWithNext: true };
  if (!text || block.kind !== "item") return text;
  const marker = markerOf(ctx, rich.origin, block, text);
  if (!marker) return text;
  text.size = { width: "fill" };
  return frameBox(rich.origin, { direction: "row", align: "start", children: [marker, text] });
}

/** Rich text as a column of blocks, a blank line between two a gap of the paragraph's size; undefined when it is empty. */
export function richBox(ctx: BuildContext, rich: RichText, outer: Partial<FrameBox>): FrameBox | undefined {
  const { blocks, emphasis } = blocksOf(rich.content.source, rich.markdown);
  if (blocks.length === 0) return undefined;
  const marks = emphasis.map((value) => (value & BOLD ? 1 : value & ITALIC ? 2 : 0));
  const paragraph: TypeNode = { ...rich.own, style: rich.styles.paragraph ?? rich.own.style };
  const sets: Record<Block["kind"], Set3> = {
    paragraph: setOf(ctx, paragraph, "body", rich.styles),
    heading: setOf(ctx, { style: rich.styles.heading ?? "heading", colour: rich.own.colour, align: rich.own.align }, "heading", rich.styles),
    item: setOf(ctx, { ...paragraph, style: rich.styles.list ?? paragraph.style }, "body", rich.styles),
  };
  const gap = sets.paragraph.plain.size;
  const children: Box[] = [];
  for (const block of blocks) {
    const box = blockBox(ctx, rich, block, sets, marks);
    if (!box) continue;
    if (block.spaced && children.length > 0) children.push(frameBox(`${rich.origin} (space)`, { size: { height: gap } }));
    children.push(box);
  }
  return children.length === 0 ? undefined : frameBox(rich.origin, { ...outer, children });
}
