// What building the layout tree needs at every node: the template's theme, the document, the fonts it carries, and
// where failures go; with the helpers that make a frame and a text box, shared by the nodes and the lists.
import { pathOf, type Path } from "../failures.ts";
import type { Template } from "../schema.ts";
import { UNPLACED, type FrameBox, type RunStyle, type TextBox, type TextContent } from "./boxes.ts";
import type { CompileFailure } from "./failures.ts";
import { paragraphsOf, type Font } from "./text.ts";
import type { Theme, TypeSpec } from "./theme.ts";
import type { CompileInput, PageAt } from "./values.ts";

export interface BuildContext {
  template: Template;
  theme: Theme;
  input: CompileInput;
  failures: CompileFailure[];
  /** Each font used, by the name `theme.faces` gives it: its key in the BoundView and the glyph data the template carries. */
  fonts: Map<string, { key: string; font: Font }>;
  /** A decorative repeat's copy being built, from 1, for `{n}`. */
  n?: number | undefined;
  /** The page a page region or page art is built for: its conditions and `{page}` and `{pages}`. */
  page?: PageAt | undefined;
  /** Fixed words in the flow that say `{page}` or `{pages}`, by node: true only of a document's one page. */
  numbered?: string[] | undefined;
}

/** How a failure names a node: its `#id`, else its path in the template. */
export const originOf = (id: string | undefined, path: Path): string => (id === undefined ? pathOf(path) : `#${id}`);

/** A font's key in the BoundView (`manrope-800`) and its glyph data, or undefined (with a failure) when the template carries none. */
function fontOf(ctx: BuildContext, face: string, origin: string): { key: string; font: Font } | undefined {
  const known = ctx.fonts.get(face);
  if (known) return known;
  const font = ctx.template.fonts?.[face];
  if (!font) {
    ctx.failures.push({ check: "fonts", node: origin, reason: `"${face}" is not a font the template carries` });
    return undefined;
  }
  const entry = { key: face.replaceAll("/", "-"), font };
  ctx.fonts.set(face, entry);
  return entry;
}

/** How a piece of text is set, in a font the template carries; undefined (with a failure) when it carries none. */
function styleOf(ctx: BuildContext, origin: string, type: TypeSpec): RunStyle | undefined {
  const found = fontOf(ctx, type.face, origin);
  if (!found) return undefined;
  return { type, fontKey: found.key, set: { font: found.font, size: type.size, spacing: type.letterSpacing, transform: type.transform, missing: new Set() } };
}

export interface TextOptions {
  /** Markdown, whose marks are not drawn (a document's notes). */
  markdown?: boolean | undefined;
  /** The characters drawn, as paragraphs of their indices in the source; else every line of the source. */
  paragraphs?: number[][] | undefined;
  /** Rich text: the styles after the text's own (style 1 on), and each source character's style by its index. */
  rich?: { types: readonly TypeSpec[]; marks: readonly number[] } | undefined;
}

/**
 * A text box for `content`, set as `type` says. A line is at least as tall as its faces' ascent and descent, so no two
 * lines' boxes overlap (the receiver checks nothing is drawn over a fact).
 */
export function textBox(
  ctx: BuildContext,
  origin: string,
  content: Omit<TextContent, "paragraphs">,
  type: TypeSpec,
  options: TextOptions = {},
): TextBox | undefined {
  const own = styleOf(ctx, origin, type);
  if (!own) return undefined;
  const styles = [own, ...(options.rich?.types ?? []).map((each) => styleOf(ctx, origin, each) ?? own)];
  const scaled = (style: RunStyle, units: number) => (units * style.type.size) / style.set.font.unitsPerEm;
  const ascent = Math.max(...styles.map((style) => scaled(style, style.set.font.ascent)));
  const extent = ascent + Math.max(...styles.map((style) => scaled(style, style.set.font.descent)));
  const natural = (style: RunStyle) =>
    (style.type.lineHeight ?? (style.set.font.ascent + style.set.font.descent) / style.set.font.unitsPerEm) * style.type.size;
  const lineHeight = Math.max(...styles.map(natural), extent + 0.02);
  return {
    kind: "text",
    origin,
    size: {},
    ...UNPLACED,
    content: { ...content, paragraphs: options.paragraphs ?? paragraphsOf(content.source, options.markdown ?? false) },
    type,
    fontKey: own.fontKey,
    set: own.set,
    ...(options.rich ? { styled: { styles, marks: options.rich.marks } } : {}),
    lines: [],
    lineHeight,
    baseline: (lineHeight - extent) / 2 + ascent,
  };
}

/** A frame with eBill's defaults: a column, no gap, no padding, no border. */
export function frameBox(origin: string, parts: Partial<FrameBox> = {}): FrameBox {
  return {
    kind: "frame",
    origin,
    size: {},
    ...UNPLACED,
    layout: "stack",
    direction: "column",
    gap: 0,
    rowGap: 0,
    columnGap: 0,
    wrap: false,
    padding: [0, 0, 0, 0],
    borders: {},
    children: [],
    placed: [],
    ...parts,
  };
}
