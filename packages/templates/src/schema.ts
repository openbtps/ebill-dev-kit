// The template JSON: `format`, `theme`, `words`, optional `layouts`, and `page`. The schema refuses any key it does not
// know. What a schema cannot say (the words' rules, the fonts, the facts, placed nodes, the limits that add up over a
// whole template) is said by checks.ts.
import { z } from "zod";
import { fontDataSchema, imageDataSchema } from "./carried.ts";
import { COMPILED, LIMITS, TEMPLATE_FORMAT } from "./limits.ts";
import { bordersSchema, borderSchema, COMPONENT_NAMES, length, radiusSchema, spacingSchema } from "./node-parts.ts";
import { nodeSchema } from "./nodes.ts";
import { colourSchema, paintSchema, roleSchema, solidHexSchema, textColourSchema } from "./paint.ts";

const bounded = <T extends z.ZodType>(schema: T, max: number, what: string) =>
  schema.refine((value) => Object.keys(value as object).length <= max, { message: `has at most ${String(max)} ${what}` });

const needs = (keys: readonly string[], what: string) =>
  [(value: object) => keys.every((key) => Object.hasOwn(value, key)), { message: `must name ${what}` }] as const;

/** A colour the template uses: its value, and whether the business may change it, with the name it is shown by. */
const colourEntry = z.union([
  solidHexSchema,
  z.strictObject({ value: solidHexSchema, editable: z.boolean().optional(), label: z.string().min(1).max(LIMITS.label).optional() }),
]);

export const REQUIRED_COLOURS = ["text", "page"] as const;
/** The type styles every theme has: what eBill's lists, tables and rich text are set in when a node names no other. */
export const REQUIRED_STYLES = ["heading", "body", "figures", "small"] as const;

const styleSchema = z.strictObject({
  face: roleSchema,
  size: z.number().min(6).max(96),
  lineHeight: z.number().min(0.5).max(4).optional(),
  letterSpacing: z.number().min(-10).max(50).optional(),
  case: z.enum(["upper", "lower", "none"]).optional(),
  colour: textColourSchema.optional(),
});

const ruleSchema = z.strictObject({ colour: colourSchema, width: z.number().min(0).max(20), dash: z.tuple([z.number().min(0), z.number().min(0)]).optional() });

/** A named component's look in this theme, which a frame takes by naming it (`component`). */
const componentStyle = z.strictObject({
  fill: paintSchema.optional(),
  border: borderSchema.optional(),
  borders: bordersSchema.optional(),
  radius: radiusSchema.optional(),
  padding: spacingSchema.optional(),
  style: roleSchema.optional(),
  labelStyle: roleSchema.optional(),
  colour: textColourSchema.optional(),
  stripes: paintSchema.optional(),
  rule: ruleSchema.optional(),
});

/**
 * One of the designer's font sets: a name the business chooses it by, a line saying what it is, and the faces it
 * changes, each a face role of `faces` given another font the template carries. Chosen, it is laid over `faces`.
 */
const fontSetSchema = z.strictObject({
  label: z.string().min(1).max(LIMITS.label),
  about: z.string().min(1).max(LIMITS.label).optional(),
  faces: bounded(z.record(roleSchema, z.string().min(1).max(64)), LIMITS.faces, "faces"),
});

const themeSchema = z.strictObject({
  colours: bounded(z.record(roleSchema, colourEntry), LIMITS.colours, "colours").refine(...needs(REQUIRED_COLOURS, 'the colours "text" and "page"')),
  faces: z.record(roleSchema, z.string().min(1).max(64)).refine(...needs(["body"], 'a "body" face')),
  styles: bounded(z.record(roleSchema, styleSchema), LIMITS.styles, "styles").refine(...needs(REQUIRED_STYLES, "the styles heading, body, figures and small")),
  spacing: bounded(z.record(roleSchema, length), LIMITS.spacing, "spacings").optional(),
  components: z.partialRecord(z.enum(COMPONENT_NAMES), componentStyle).optional(),
  art: bounded(z.record(roleSchema, nodeSchema), LIMITS.art, "pieces of art").optional(),
  fontSets: bounded(z.record(roleSchema, fontSetSchema), LIMITS.fontSets, "font sets").optional(),
});

const layoutsSchema = z.strictObject({
  invoice: nodeSchema.optional(),
  receipt: nodeSchema.optional(),
  payslip: nodeSchema.optional(),
  letter: nodeSchema.optional(),
  agreement: nodeSchema.optional(),
});

export const PAGE_SIZES = { a4: { width: 794, height: 1123 }, letter: { width: 816, height: 1056 } } as const;

/** How many A4 pages BoundView's height holds, in words ("about 35 A4 pages"), from the number, never written out. */
export const A4_PAGES = `about ${String(Math.floor(COMPILED.pageHeight / PAGE_SIZES.a4.height))} A4 pages`;

const regionSchema = z.strictObject({
  area: z.enum(["header", "footer"]),
  on: z.enum(["every", "first", "rest", "last"]),
  height: length.optional(),
  node: nodeSchema,
});

const pageSchema = z.strictObject({
  size: z.union([
    z.enum(["a4", "letter"]),
    z.strictObject({ width: z.number().min(200).max(LIMITS.pageWidth), height: z.number().min(200).max(LIMITS.length) }),
  ]),
  margin: spacingSchema,
  background: paintSchema.optional(),
  regions: z.array(regionSchema).max(LIMITS.regions).optional(),
  art: z.array(nodeSchema).max(LIMITS.pageArt).optional(),
});

export const templateSchema = z.strictObject({
  format: z.literal(TEMPLATE_FORMAT),
  theme: themeSchema,
  words: bounded(z.record(roleSchema, z.string()), LIMITS.words, "pieces of words"),
  layouts: layoutsSchema.optional(),
  page: pageSchema,
  /** Its fonts, as BoundView glyph data, by the name `theme.faces` gives each (any font BoundView can carry). */
  fonts: bounded(z.record(z.string().min(1).max(64), fontDataSchema), LIMITS.faces, "fonts").optional(),
  /** Its images, as BoundView images, by name: at most one fewer than BoundView carries, so the logo always fits. */
  images: bounded(z.record(roleSchema, imageDataSchema), LIMITS.images - 1, "images").optional(),
});

export type Template = z.infer<typeof templateSchema>;
export type Theme = Template["theme"];
export type FontSet = NonNullable<Theme["fontSets"]>[string];
export type PageRegion = NonNullable<Template["page"]["regions"]>[number];
