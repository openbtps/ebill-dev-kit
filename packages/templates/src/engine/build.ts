// A template's nodes for one document, as the layout tree (Confluence 24248323, sections 4.1 and 5): each condition
// decided, each fact written by eBill (a fact the document does not have is not drawn), fixed words from the words
// table with `{page}`, `{pages}` and `{n}` filled, lists expanded into rows (lists.ts) and decorative repeats ready to
// be drawn as many times as they fit. Theme components lend a frame their look where it names one.
import { SLOTS } from "../facts.ts";
import type { Path } from "../failures.ts";
import type { FieldNode, FrameNode, ImageNode, Node, RepeatNode, SlotNode, TextNode } from "../nodes.ts";
import { UNPLACED, type Borders4, type Box, type FrameBox, type RepeatBox } from "./boxes.ts";
import { frameBox, originOf, textBox, type BuildContext } from "./context.ts";
import { listBox } from "./lists.ts";
import { richBox } from "./rich.ts";
import { boundText, factText, holds } from "./values.ts";

const common = (node: Node, path: Path) => ({
  origin: originOf(node.id, path),
  id: node.id,
  size: node.size ?? {},
  place: node.place,
  at: node.at,
  cell: node.cell,
  ...UNPLACED,
});

function bordersOf(node: Pick<FrameNode, "border" | "borders">, fallback?: Pick<FrameNode, "border" | "borders">): Borders4 {
  const all = node.border ?? fallback?.border;
  const sides = node.borders ?? fallback?.borders;
  if (sides) return sides;
  return all ? { top: all, right: all, bottom: all, left: all } : {};
}

/** A frame's look: its own, or the theme's for the component it names. */
function lookOf(node: FrameNode, ctx: BuildContext): Partial<FrameBox> {
  const look = node.component ? ctx.template.theme.components?.[node.component] : undefined;
  return {
    padding: ctx.theme.spacing(node.padding ?? look?.padding),
    fill: node.fill ?? look?.fill,
    borders: bordersOf(node, look),
    radius: node.radius ?? look?.radius,
  };
}

function frameOf(node: FrameNode, path: Path, ctx: BuildContext): FrameBox {
  const box = frameBox(common(node, path).origin, {
    ...common(node, path),
    ...lookOf(node, ctx),
    layout: node.layout,
    direction: node.direction ?? "column",
    gap: node.gap ?? 0,
    rowGap: node.rowGap ?? node.gap ?? 0,
    columnGap: node.columnGap ?? node.gap ?? 0,
    align: node.align,
    justify: node.justify,
    wrap: node.wrap ?? false,
    columns: node.columns,
    rows: node.rows,
    opacity: node.opacity,
    keepTogether: node.keepTogether,
    keepWithNext: node.keepWithNext,
    cut: node.break,
  });
  node.children.forEach((child, index) => {
    const built = buildNode(child, [...path, "children", index], ctx);
    if (built) (child.place ? box.placed : box.children).push(built);
  });
  return box;
}

/**
 * Fixed words, with eBill's placeholders filled: `{page}` and `{pages}` on the page a page region or page art is drawn
 * on (pages.ts); in the flow, which is laid out before it is paged, as page 1 of 1 (a flow that then takes more than one
 * page is refused for it, pages.ts).
 */
function textOf(node: TextNode, path: Path, ctx: BuildContext): Box | undefined {
  const words = ctx.template.words[node.words];
  if (words === undefined) return undefined;
  if (!ctx.page && /\{pages?\}/.test(words)) ctx.numbered?.push(originOf(node.id, path));
  const source = words
    .replaceAll("{pages}", String(ctx.page?.count ?? 1))
    .replaceAll("{page}", String((ctx.page?.index ?? 0) + 1))
    .replaceAll("{n}", String(ctx.n ?? ""));
  const box = textBox(ctx, originOf(node.id, path), { source }, ctx.theme.type(node, "body"));
  return box && { ...box, ...common(node, path), maxLines: node.maxLines };
}

/** A fact; a markdown one (a document's notes) as rich text, its marks drawn as headings, lists, bold and italic. */
function fieldOf(node: FieldNode, path: Path, ctx: BuildContext): Box | undefined {
  const written = factText(node.fact, node.format, ctx.input);
  if (!written) return undefined;
  const content = { source: written.text, fact: { name: node.fact, field: written.bind?.field, format: written.bind?.format } };
  if (written.markdown)
    return richBox(ctx, { origin: originOf(node.id, path), content, markdown: true, own: node, styles: node.styles ?? {} }, common(node, path));
  const box = textBox(ctx, originOf(node.id, path), content, ctx.theme.type(node, "body"));
  return box && { ...box, ...common(node, path) };
}

/** One of the template's own images; one it does not carry (refused statically) is not drawn. */
function imageOf(node: ImageNode, path: Path, ctx: BuildContext): Box | undefined {
  const image = ctx.template.images?.[node.image];
  if (!image) return undefined;
  return { kind: "image", ...common(node, path), image: `art-${node.image}`, pixels: { width: image.width, height: image.height }, fit: node.fit ?? "contain" };
}

// A signature's box when the template gives it no size: three times as wide as it is tall.
const SIGNATURE_PIXELS = { width: 240, height: 80 };

/** The logo, a letter's signature or its body, where the document has it. */
function slotOf(node: SlotNode, path: Path, ctx: BuildContext): Box | undefined {
  const logo = ctx.input.logo;
  if (node.slot === "logo")
    return logo && { kind: "image", ...common(node, path), image: "logo", pixels: { width: logo.width, height: logo.height }, fit: "contain" };
  if (node.slot === "signature") {
    const signatory = (ctx.input.document as { signatory?: { visualSignature?: unknown } }).signatory;
    if (signatory?.visualSignature === undefined) return undefined;
    // The receiver draws the document's own signature in this box, in the template's text colour.
    return { kind: "image", ...common(node, path), image: "signature", pixels: SIGNATURE_PIXELS, fit: "fill", signature: ctx.theme.textColour("text") };
  }
  const written = boundText(ctx.input, SLOTS.body.bind);
  if (!written) return undefined;
  const content = { source: written.text, fact: { name: "body", field: SLOTS.body.bind } };
  return richBox(ctx, { origin: originOf(node.id, path), content, markdown: written.markdown, own: {}, styles: node.styles ?? {} }, common(node, path));
}

function repeatOf(node: RepeatNode, path: Path, ctx: BuildContext): Box | undefined {
  if (node.list !== undefined) return listBox(node, path, ctx);
  const child = node.child;
  if (!child) return undefined;
  const box: RepeatBox = {
    kind: "repeat",
    ...common(node, path),
    make: (n) => buildNode(child, [...path, "child"], { ...ctx, n }),
    count: node.count,
    fill: node.fill,
    step: { x: node.step?.x ?? 0, y: node.step?.y ?? 0, rotate: node.step?.rotate ?? 0 },
    copies: [],
  };
  return box;
}

/** A node for this document as a box, or undefined when it is not drawn. */
export function buildNode(node: Node, path: Path, ctx: BuildContext): Box | undefined {
  if (!holds(node.when, ctx.input, ctx.page)) return undefined;
  switch (node.type) {
    case "frame":
      return frameOf(node, path, ctx);
    case "text":
      return textOf(node, path, ctx);
    case "field":
      return fieldOf(node, path, ctx);
    case "shape":
      return { kind: "shape", ...common(node, path), shape: node };
    case "slot":
      return slotOf(node, path, ctx);
    case "repeat":
      return repeatOf(node, path, ctx);
    case "image":
      return imageOf(node, path, ctx);
  }
}
