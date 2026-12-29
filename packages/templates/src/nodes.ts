// The five node types a layout is made of, and the slot helper (Confluence 24248323, section 4.1): frame (a box of
// nodes), shape (decoration), text (fixed words), field (a fact eBill writes), repeat (a document's list, or decoration
// drawn many times), and slot (the logo, the signature or a letter's body). Unknown keys are refused everywhere.
import { z } from "zod";
import { SLOT_NAMES, type SlotName } from "./facts.ts";
import { LIMITS } from "./limits.ts";
import {
  alignSchema,
  borderSchema,
  bordersSchema,
  common,
  componentNameSchema,
  radiusSchema,
  richStylesSchema,
  spacingSchema,
  tracksSchema,
  transformSchema,
  typeOverrides,
  type Border,
  type Borders,
  type Cell,
  type ComponentName,
  type Place,
  type RichStyles,
  type Size,
  type Spacing,
  type Track,
  type Transform,
} from "./node-parts.ts";
import { colourSchema, paintSchema, roleSchema, textColourSchema, type Paint, type TextColour } from "./paint.ts";
import { pathDataSchema } from "./path-data.ts";

interface Common {
  id?: string | undefined;
  when?: string | undefined;
  place?: Place | undefined;
  at?: { x: number; y: number } | undefined;
  cell?: Cell | undefined;
  size?: Size | undefined;
}

interface TypeOverrides {
  style?: string | undefined;
  face?: string | undefined;
  fontSize?: number | undefined;
  letterSpacing?: number | undefined;
  case?: "upper" | "lower" | "none" | undefined;
  lineHeight?: number | undefined;
  align?: "start" | "centre" | "end" | undefined;
}

export interface FrameNode extends Common {
  type: "frame";
  layout: "free" | "stack" | "grid";
  direction?: "row" | "column" | undefined;
  gap?: number | undefined;
  rowGap?: number | undefined;
  columnGap?: number | undefined;
  align?: "start" | "centre" | "end" | "stretch" | "baseline" | undefined;
  justify?: "start" | "centre" | "end" | "between" | "around" | undefined;
  wrap?: boolean | undefined;
  columns?: Track[] | undefined;
  rows?: Track[] | undefined;
  padding?: Spacing | undefined;
  fill?: Paint | undefined;
  border?: Border | undefined;
  borders?: Borders | undefined;
  radius?: number | [number, number, number, number] | undefined;
  opacity?: number | undefined;
  component?: ComponentName | undefined;
  keepTogether?: boolean | undefined;
  keepWithNext?: boolean | undefined;
  break?: "slice" | "clone" | undefined;
  children: Node[];
}

export interface ShapeNode extends Common {
  type: "shape";
  shape: "rect" | "ellipse" | "line" | "polygon" | "path";
  d?: string | undefined;
  points?: [number, number][] | undefined;
  viewBox?: [number, number] | undefined;
  from?: [number, number] | undefined;
  to?: [number, number] | undefined;
  fill?: Paint | undefined;
  stroke?: string | undefined;
  strokeWidth?: number | undefined;
  dash?: [number, number] | undefined;
  opacity?: number | undefined;
  radius?: number | [number, number, number, number] | undefined;
  transform?: Transform | undefined;
  grow?: boolean | undefined;
}

export interface TextNode extends Common, TypeOverrides {
  type: "text";
  words: string;
  colour?: TextColour | undefined;
  maxLines?: number | undefined;
}

export interface FieldNode extends Common, TypeOverrides {
  type: "field";
  fact: string;
  format?: FieldFormat | undefined;
  colour?: TextColour | undefined;
  /** For a markdown fact (a document's notes): its headings' and lists' styles, its bold and italic faces. */
  styles?: RichStyles | undefined;
}

export const FIELD_FORMATS = { money: ["symbol", "code", "plain"], date: ["short", "long", "numeric"] } as const;
export type FieldFormat = (typeof FIELD_FORMATS)["money" | "date"][number];

export interface RepeatNode extends Common {
  type: "repeat";
  /** A document's list; or, with `child`, decoration drawn `count` times or to `fill` the parent. */
  list?: string | undefined;
  header?: boolean | undefined;
  stripes?: Paint | undefined;
  rules?: { colour: string; width: number; dash?: [number, number] | undefined } | undefined;
  cells?: Cells | undefined;
  layout?: "table" | "stack" | "inline" | undefined;
  child?: Node | undefined;
  count?: number | undefined;
  fill?: "width" | "height" | undefined;
  step?: { x?: number | undefined; y?: number | undefined; rotate?: number | undefined } | undefined;
}

export interface Cells {
  header?: string | undefined;
  body?: string | undefined;
  figures?: string | undefined;
  /** Each entry's amount (a line's total): its own style, where it stands out from the other figures. */
  amount?: string | undefined;
  colour?: TextColour | undefined;
  padding?: Spacing | undefined;
  /** The header row's fill, behind its names. */
  headerFill?: Paint | undefined;
}

export interface SlotNode extends Common {
  type: "slot";
  slot: SlotName;
  align?: "start" | "centre" | "end" | undefined;
  styles?: RichStyles | undefined;
}

/** One of the template's own images (decoration), fitted inside its box keeping its proportions, or filling it. */
export interface ImageNode extends Common {
  type: "image";
  image: string;
  fit?: "contain" | "fill" | undefined;
}

export type Node = FrameNode | ShapeNode | TextNode | FieldNode | RepeatNode | SlotNode | ImageNode;

const point = z.tuple([z.number().min(-LIMITS.length).max(LIMITS.length), z.number().min(-LIMITS.length).max(LIMITS.length)]);
const dash = z.tuple([z.number().min(0).max(1000), z.number().min(0).max(1000)]);
const children = z.array(z.lazy((): z.ZodType<Node> => nodeSchema)).max(LIMITS.children);

const frameSchema = z.strictObject({
  type: z.literal("frame"),
  ...common,
  layout: z.enum(["free", "stack", "grid"]),
  direction: z.enum(["row", "column"]).optional(),
  gap: z.number().min(0).max(LIMITS.length).optional(),
  rowGap: z.number().min(0).max(LIMITS.length).optional(),
  columnGap: z.number().min(0).max(LIMITS.length).optional(),
  align: z.enum(["start", "centre", "end", "stretch", "baseline"]).optional(),
  justify: z.enum(["start", "centre", "end", "between", "around"]).optional(),
  wrap: z.boolean().optional(),
  columns: tracksSchema.optional(),
  rows: tracksSchema.optional(),
  padding: spacingSchema.optional(),
  fill: paintSchema.optional(),
  border: borderSchema.optional(),
  borders: bordersSchema.optional(),
  radius: radiusSchema.optional(),
  opacity: z.number().min(0).max(1).optional(),
  component: componentNameSchema.optional(),
  keepTogether: z.boolean().optional(),
  keepWithNext: z.boolean().optional(),
  break: z.enum(["slice", "clone"]).optional(),
  children,
});

const shapeSchema = z
  .strictObject({
    type: z.literal("shape"),
    ...common,
    shape: z.enum(["rect", "ellipse", "line", "polygon", "path"]),
    d: pathDataSchema.optional(),
    points: z.array(point).min(3).max(LIMITS.polygonPoints).optional(),
    viewBox: z.tuple([z.number().positive().max(LIMITS.length), z.number().positive().max(LIMITS.length)]).optional(),
    from: point.optional(),
    to: point.optional(),
    fill: paintSchema.optional(),
    stroke: colourSchema.optional(),
    strokeWidth: z.number().min(0).max(100).optional(),
    dash: dash.optional(),
    opacity: z.number().min(0).max(1).optional(),
    radius: radiusSchema.optional(),
    transform: transformSchema.optional(),
    grow: z.boolean().optional(),
  })
  .superRefine((shape, ctx) => {
    const say = (message: string, key: string) => {
      ctx.addIssue({ code: "custom", message, path: [key] });
    };
    if (shape.shape === "path" && shape.d === undefined) say("a path shape needs its path data", "d");
    if (shape.shape !== "path" && shape.d !== undefined) say("only a path shape has path data", "d");
    if (shape.shape === "polygon" && shape.points === undefined) say("a polygon needs its points", "points");
    if (shape.shape !== "polygon" && shape.points !== undefined) say("only a polygon has points", "points");
    if (shape.shape !== "line" && (shape.from !== undefined || shape.to !== undefined)) say("only a line has from and to", "from");
    if (shape.fill === undefined && shape.stroke === undefined) say("a shape is filled, stroked or both", "fill");
    if ((shape.stroke === undefined) !== (shape.strokeWidth === undefined)) say("stroke and strokeWidth come together", "strokeWidth");
  });

const textSchema = z.strictObject({
  type: z.literal("text"),
  ...common,
  ...typeOverrides,
  words: roleSchema,
  colour: textColourSchema.optional(),
  maxLines: z.int().min(1).max(100).optional(),
});

const fieldSchema = z.strictObject({
  type: z.literal("field"),
  ...common,
  ...typeOverrides,
  fact: z.string().min(1).max(64),
  format: z.enum([...FIELD_FORMATS.money, ...FIELD_FORMATS.date]).optional(),
  colour: textColourSchema.optional(),
  styles: richStylesSchema.optional(),
});

const repeatSchema = z
  .strictObject({
    type: z.literal("repeat"),
    ...common,
    list: z.string().min(1).max(64).optional(),
    header: z.boolean().optional(),
    stripes: paintSchema.optional(),
    rules: z.strictObject({ colour: colourSchema, width: z.number().min(0).max(20), dash: dash.optional() }).optional(),
    cells: z
      .strictObject({
        header: roleSchema.optional(),
        body: roleSchema.optional(),
        figures: roleSchema.optional(),
        amount: roleSchema.optional(),
        colour: textColourSchema.optional(),
        padding: spacingSchema.optional(),
        headerFill: paintSchema.optional(),
      })
      .optional(),
    layout: z.enum(["table", "stack", "inline"]).optional(),
    child: z.lazy((): z.ZodType<Node> => nodeSchema).optional(),
    count: z.int().min(1).max(LIMITS.repeatCount).optional(),
    fill: z.enum(["width", "height"]).optional(),
    step: z.strictObject({ x: z.number().optional(), y: z.number().optional(), rotate: z.number().min(-360).max(360).optional() }).optional(),
  })
  .superRefine((repeat, ctx) => {
    const say = (message: string, key: string) => {
      ctx.addIssue({ code: "custom", message, path: [key] });
    };
    const listParts = repeat.header ?? repeat.stripes ?? repeat.rules ?? repeat.cells ?? repeat.layout;
    const decorParts = repeat.count ?? repeat.fill ?? repeat.step;
    if ((repeat.list === undefined) === (repeat.child === undefined)) say("a repeat draws a document's list or a child, one of the two", "list");
    else if (repeat.list !== undefined && decorParts !== undefined) say("a list's repeat has no count, fill or step: its rows are the document's", "count");
    else if (repeat.child !== undefined && listParts !== undefined) say("a decorative repeat has no header, stripes, rules, cells or layout", "child");
    else if (repeat.child !== undefined && (repeat.count === undefined) === (repeat.fill === undefined))
      say("a decorative repeat has a count or a fill, one of the two", "count");
  });

const slotSchema = z.strictObject({
  type: z.literal("slot"),
  ...common,
  slot: z.enum(SLOT_NAMES),
  align: alignSchema.optional(),
  styles: richStylesSchema.optional(),
});

const imageSchema = z.strictObject({
  type: z.literal("image"),
  ...common,
  image: roleSchema,
  fit: z.enum(["contain", "fill"]).optional(),
});

export const nodeSchema: z.ZodType<Node> = z.discriminatedUnion("type", [
  frameSchema,
  shapeSchema,
  textSchema,
  fieldSchema,
  repeatSchema,
  slotSchema,
  imageSchema,
]);
