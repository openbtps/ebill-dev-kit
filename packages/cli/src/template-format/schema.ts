// The template format's JSON: what a developer pushes, and the only thing eBill ever receives of a template (spec 4).
// Unknown keys are refused everywhere, so a template can never carry something an engine would silently ignore.
//
// INTERIM (EBA-595). eBill's schema is written in ebill-sass slice 1 and shared as a package; until it is published this
// module is the kit's reading of the spec, shaped so that the shared package replaces it: `templateSchema`, the types,
// and nothing else is read from here.
import { z } from "zod";
import { KINDS, LISTS, SLOTS, isCondition, type Kind, type ListName, type SlotName } from "./facts.ts";
import type { Format } from "./writing.ts";

/** The format's version. It starts at 1 and grows only by a new number, never by a key an older engine ignores. */
export const FORMAT = 1;

export type Hex = string;
/** A theme colour by its role name (`primary`), or a hex colour with optional transparency. */
export type Colour = string;
export interface GradientStop {
  colour: Colour;
  /** Where the stop is, from 0 to 1; spread evenly when not given. */
  at?: number;
}
export type Paint = Colour | { linear: { angle: number; stops: GradientStop[] } } | { radial: { stops: GradientStop[] } };
export type Length = number | `${number}%` | "hug" | "fill";
export interface BorderSide {
  width: number;
  style: "solid" | "dashed" | "dotted" | "double";
  colour: Colour;
}
export type Box = [number, number, number, number];
export interface Place {
  /** What the node is pinned to: its parent, the page, the first or last page, the whole document, or another node by `#id`. */
  to: "parent" | "page" | "first-page" | "last-page" | "document" | `#${string}`;
  top?: number | `${number}%`;
  right?: number | `${number}%`;
  bottom?: number | `${number}%`;
  left?: number | `${number}%`;
}
export interface Common {
  id?: string;
  /** Shown only when every condition holds. */
  when?: string[];
  width?: Length;
  height?: Length;
  minWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  maxHeight?: number;
  /** In a stack: its share of the space left over. */
  grow?: number;
  alignSelf?: "start" | "center" | "end" | "stretch";
  /** In a grid: where it starts, from 1, and how many tracks it spans. */
  gridColumn?: { start?: number; span: number };
  gridRow?: { start?: number; span: number };
  /** Pinned, out of the flow: it moves nothing else, and holds no fact. */
  place?: Place;
  opacity?: number;
}
export interface Frame extends Common {
  type: "frame";
  layout: "free" | "stack" | "grid";
  direction?: "row" | "column";
  /** Between children: one gap, or [between rows, between columns]. */
  gap?: number | [number, number];
  align?: "start" | "center" | "end" | "stretch" | "baseline";
  justify?: "start" | "center" | "end" | "space-between" | "space-around" | "space-evenly";
  wrap?: boolean;
  /** Grid tracks: px, %, `fr`, `auto` or `minmax(a, b)`. With one track per child, a child hidden by its condition takes its track with it. */
  columns?: string[];
  rows?: string[];
  padding?: Box;
  fill?: Paint;
  border?: { top?: BorderSide; right?: BorderSide; bottom?: BorderSide; left?: BorderSide };
  /** Rounded corners: top left, top right, bottom right, bottom left. */
  radius?: Box;
  keepTogether?: boolean;
  breaks?: "slice" | "clone";
  children: Node[];
}
export interface Shape extends Common {
  type: "shape";
  shape: "rect" | "ellipse" | "line" | "polygon" | "path";
  fill?: Paint;
  stroke?: { width: number; colour: Colour; dash?: number[] };
  radius?: Box;
  /** A polygon's points, a line's two ends, in the shape's own box. */
  points?: [number, number][];
  /** A path's commands. */
  d?: string;
  /** The coordinate box `points` and `d` are written in, scaled to the shape's size. */
  viewBox?: Box;
  /** A rotation, scale, skew or flip about the shape's centre, as a 2D matrix [a, b, c, d, e, f]. */
  transform?: [number, number, number, number, number, number];
}
export interface TextNode extends Common {
  type: "text";
  /** A key of the template's `words`. */
  words: string;
  style: string;
  align?: "start" | "center" | "end" | "justify";
  maxLines?: number;
}
export interface Field extends Common {
  type: "field";
  /** A fact from eBill's catalogue; in a repeat, a fact of the list's item (`lines.amount`). */
  fact: string;
  style: string;
  /** How eBill writes the value: money's grouping and marks, a date's pattern, a percentage's places. */
  format?: Format;
  align?: "start" | "center" | "end" | "justify";
  maxLines?: number;
}
export interface Repeat extends Common {
  type: "repeat";
  list: ListName;
  /** Drawn once for each item, its fields the item's facts. */
  row: Node;
  /** Drawn before the first row, and again at the top of each page the list continues on. */
  header?: Node;
  /** Every other row's fill. */
  stripes?: Paint;
  gap?: number;
}
export interface Slot extends Common {
  type: "slot";
  slot: SlotName;
  /** A letter's body: the style of each part eBill writes. */
  styles?: { paragraph?: string; heading?: string; list?: string };
}
export type Node = Frame | Shape | TextNode | Field | Repeat | Slot;

export interface TextStyle {
  /** A key of the theme's `faces`. */
  face: string;
  size: number;
  colour: Colour;
  lineHeight?: number;
  letterSpacing?: number;
  case?: "upper" | "lower" | "title";
}
export interface Template {
  format: 1;
  theme: {
    colours: Record<string, Hex | { value: Hex; editable: boolean; label?: string }>;
    faces: Record<string, string>;
    styles: Record<string, TextStyle>;
  };
  words: Record<string, string>;
  layouts: Partial<Record<Kind, Node>>;
  page: {
    size: "a4" | "letter";
    margins?: Box;
    fill?: Paint;
    /** On every page, reserving their space: they may hold facts. */
    header?: Node;
    footer?: Node;
    /** Decoration repeated on every page. */
    art?: Node[];
  };
}

/** Page sizes in CSS pixels. */
export const PAGE_SIZES = { a4: { width: 794, height: 1123 }, letter: { width: 816, height: 1056 } } as const;

// ---- The schema ----

const HEX = /^#([0-9a-f]{6}|[0-9a-f]{8})$/;
const ROLE = /^[a-z][a-zA-Z0-9]{0,31}$/;
const KEY = /^[a-z][a-z0-9-]{0,47}$/;
const TRACK = /^(\d+(\.\d+)?(px|%|fr)|auto|minmax\(\d+(\.\d+)?(px|%)?, ?(\d+(\.\d+)?(px|%|fr)|auto)\))$/;
const PATH = /^[MLHVQCZmlhvqcz0-9.,\s-]*$/;
const percentOrPx = z.union([z.number(), z.string().regex(/^-?\d+(\.\d+)?%$/)]);
const px = z.number().min(0).max(20000);
const box = z.tuple([px, px, px, px]);

const colour = z.string().refine((value) => HEX.test(value) || ROLE.test(value), { message: "must be a theme colour's role name or a #rrggbb colour" });
const stop = z.strictObject({ colour, at: z.number().min(0).max(1).optional() });
const paint = z.union([
  colour,
  z.strictObject({ linear: z.strictObject({ angle: z.number().min(-360).max(360), stops: z.array(stop).min(2) }) }),
  z.strictObject({ radial: z.strictObject({ stops: z.array(stop).min(2) }) }),
]);
const length = z.union([px, z.string().regex(/^\d+(\.\d+)?%$/), z.literal("hug"), z.literal("fill")]);
const side = z.strictObject({ width: z.number().min(0).max(64), style: z.enum(["solid", "dashed", "dotted", "double"]), colour });
const condition = z.string().refine(isCondition, { message: "is not one of eBill's conditions" });
const span = z.strictObject({ start: z.number().int().min(1).optional(), span: z.number().int().min(1) });

const common = {
  id: z.string().regex(KEY).optional(),
  when: z.array(condition).min(1).optional(),
  width: length.optional(),
  height: length.optional(),
  minWidth: px.optional(),
  maxWidth: px.optional(),
  minHeight: px.optional(),
  maxHeight: px.optional(),
  grow: z.number().min(0).max(100).optional(),
  alignSelf: z.enum(["start", "center", "end", "stretch"]).optional(),
  gridColumn: span.optional(),
  gridRow: span.optional(),
  place: z
    .strictObject({
      to: z.union([z.enum(["parent", "page", "first-page", "last-page", "document"]), z.string().regex(/^#[a-z][a-z0-9-]*$/)]),
      top: percentOrPx.optional(),
      right: percentOrPx.optional(),
      bottom: percentOrPx.optional(),
      left: percentOrPx.optional(),
    })
    .optional(),
  opacity: z.number().min(0).max(1).optional(),
};
const align = z.enum(["start", "center", "end", "justify"]).optional();
const format = z.union([
  z.strictObject({
    money: z.strictObject({
      group: z.enum([",", ".", " ", "'", ""]),
      decimal: z.enum([".", ","]),
      prefix: z.string().max(8).optional(),
      suffix: z.string().max(8).optional(),
    }),
  }),
  z.strictObject({ date: z.string() }),
  z.strictObject({ percent: z.strictObject({ decimals: z.union([z.literal(0), z.literal(1), z.literal(2)]), decimal: z.enum([".", ","]) }) }),
]);

const node: z.ZodType<Node> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.strictObject({
      ...common,
      type: z.literal("frame"),
      layout: z.enum(["free", "stack", "grid"]),
      direction: z.enum(["row", "column"]).optional(),
      gap: z.union([px, z.tuple([px, px])]).optional(),
      align: z.enum(["start", "center", "end", "stretch", "baseline"]).optional(),
      justify: z.enum(["start", "center", "end", "space-between", "space-around", "space-evenly"]).optional(),
      wrap: z.boolean().optional(),
      columns: z.array(z.string().regex(TRACK)).min(1).max(24).optional(),
      rows: z.array(z.string().regex(TRACK)).min(1).max(48).optional(),
      padding: box.optional(),
      fill: paint.optional(),
      border: z.strictObject({ top: side.optional(), right: side.optional(), bottom: side.optional(), left: side.optional() }).optional(),
      radius: box.optional(),
      keepTogether: z.boolean().optional(),
      breaks: z.enum(["slice", "clone"]).optional(),
      children: z.array(node),
    }),
    z.strictObject({
      ...common,
      type: z.literal("shape"),
      shape: z.enum(["rect", "ellipse", "line", "polygon", "path"]),
      fill: paint.optional(),
      stroke: z.strictObject({ width: z.number().min(0).max(64), colour, dash: z.array(z.number().min(0)).max(8).optional() }).optional(),
      radius: box.optional(),
      points: z
        .array(z.tuple([z.number(), z.number()]))
        .max(2000)
        .optional(),
      d: z.string().regex(PATH).optional(),
      viewBox: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
      transform: z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]).optional(),
    }),
    z.strictObject({
      ...common,
      type: z.literal("text"),
      words: z.string().regex(KEY),
      style: z.string().regex(KEY),
      align,
      maxLines: z.number().int().min(1).max(200).optional(),
    }),
    z.strictObject({
      ...common,
      type: z.literal("field"),
      fact: z.string().regex(/^[a-z][A-Za-z]*(\.[a-z][A-Za-z]*)+$/),
      style: z.string().regex(KEY),
      format: format.optional(),
      align,
      maxLines: z.number().int().min(1).max(200).optional(),
    }),
    z.strictObject({
      ...common,
      type: z.literal("repeat"),
      list: z.enum(Object.keys(LISTS) as [ListName, ...ListName[]]),
      row: node,
      header: node.optional(),
      stripes: paint.optional(),
      gap: px.optional(),
    }),
    z.strictObject({
      ...common,
      type: z.literal("slot"),
      slot: z.enum(SLOTS),
      styles: z
        .strictObject({ paragraph: z.string().regex(KEY).optional(), heading: z.string().regex(KEY).optional(), list: z.string().regex(KEY).optional() })
        .optional(),
    }),
  ]),
) as z.ZodType<Node>;

export const templateSchema = z.strictObject({
  format: z.literal(FORMAT),
  theme: z.strictObject({
    colours: z.record(
      z.string().regex(ROLE),
      z.union([z.string().regex(HEX), z.strictObject({ value: z.string().regex(HEX), editable: z.boolean(), label: z.string().min(1).max(40).optional() })]),
    ),
    faces: z.record(z.string().regex(KEY), z.string()),
    styles: z.record(
      z.string().regex(KEY),
      z.strictObject({
        face: z.string().regex(KEY),
        size: z.number().min(1).max(400),
        colour,
        lineHeight: z.number().min(0).max(800).optional(),
        letterSpacing: z.number().min(-20).max(100).optional(),
        case: z.enum(["upper", "lower", "title"]).optional(),
      }),
    ),
  }),
  words: z.record(z.string().regex(KEY), z.string()),
  layouts: z.partialRecord(z.enum(KINDS), node),
  page: z.strictObject({
    size: z.enum(["a4", "letter"]),
    margins: box.optional(),
    fill: paint.optional(),
    header: node.optional(),
    footer: node.optional(),
    art: z.array(node).optional(),
  }),
});

/** Every node in `root`, depth first, with the path to it and the nodes above it. */
export function* walk(root: Node, path: (string | number)[], above: Node[] = []): Generator<{ node: Node; path: (string | number)[]; above: Node[] }> {
  yield { node: root, path, above };
  const inside = [...above, root];
  if (root.type === "frame") for (const [index, child] of root.children.entries()) yield* walk(child, [...path, "children", index], inside);
  if (root.type === "repeat") {
    if (root.header) yield* walk(root.header, [...path, "header"], inside);
    yield* walk(root.row, [...path, "row"], inside);
  }
}

/** Every top-level node of a template: each kind's layout, and the page's regions and art, with their paths. */
export function roots(template: Template): { node: Node; path: (string | number)[] }[] {
  return [
    ...Object.entries(template.layouts).map(([kind, node]) => ({ node, path: ["layouts", kind] })),
    ...(template.page.header ? [{ node: template.page.header, path: ["page", "header"] }] : []),
    ...(template.page.footer ? [{ node: template.page.footer, path: ["page", "footer"] }] : []),
    ...(template.page.art ?? []).map((node, index) => ({ node, path: ["page", "art", index] })),
  ];
}
