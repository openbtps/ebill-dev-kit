// The parts every node type shares (Confluence 24248323, sections 4.1, 4.3 and 5): sizes, spacing, borders, placement,
// a grid cell, and the fixed list of conditions a node may be shown under. A template cannot write its own logic.
import { z } from "zod";
import { KINDS, isFactName, isListName, SLOT_NAMES } from "./facts.ts";
import { LIMITS } from "./limits.ts";
import { colourSchema, roleSchema } from "./paint.ts";

export const length = z.number().min(0).max(LIMITS.length);
const offset = z.number().min(-LIMITS.length).max(LIMITS.length);
const percent = z.string().regex(/^(?:100|\d{1,2})(?:\.\d{1,2})?%$/, { message: 'must be a percentage such as "50%"' });

/** A length, a share of the parent, its content's size (`hug`) or the room that is left (`fill`). */
export const sizeValue = z.union([length, percent, z.literal("hug"), z.literal("fill")]);
export const sizeSchema = z.strictObject({
  width: sizeValue.optional(),
  height: sizeValue.optional(),
  minWidth: length.optional(),
  maxWidth: length.optional(),
  minHeight: length.optional(),
  maxHeight: length.optional(),
});

/** Space around or between: one length, four (top, right, bottom, left), or a theme spacing by name. */
export const spacingSchema = z.union([length, z.tuple([length, length, length, length]), roleSchema]);

export const borderSchema = z.strictObject({
  width: z.number().min(0).max(50),
  style: z.enum(["solid", "dashed", "dotted", "double"]),
  colour: colourSchema,
});
export const bordersSchema = z.strictObject({
  top: borderSchema.optional(),
  right: borderSchema.optional(),
  bottom: borderSchema.optional(),
  left: borderSchema.optional(),
});
export const radiusSchema = z.union([length, z.tuple([length, length, length, length])]);

/** A grid track: px, a percentage, a share of what is left (`1fr`), `auto`, or `minmax`. */
const trackValue = z.union([length, percent, z.string().regex(/^\d{1,3}(?:\.\d{1,2})?fr$/, { message: 'must be a share such as "1fr"' }), z.literal("auto")]);
export const trackSchema = z.union([trackValue, z.strictObject({ min: trackValue, max: trackValue })]);
export const tracksSchema = z.array(trackSchema).min(1).max(24);

export const ID = /^[a-z][a-zA-Z0-9-]{0,39}$/;
export const idSchema = z.string().regex(ID, { message: "must be an id: a lower-case letter, then letters, digits or hyphens (at most 40)" });

/**
 * Placement anywhere: pinned to the parent, a page, the whole document or another node by `#id`. A placed node never
 * moves anything else, and holds only decoration and fixed words, never a fact (static checks).
 */
export const placeSchema = z.strictObject({
  to: z.union([z.enum(["parent", "page", "first-page", "last-page", "document"]), z.string().regex(/^#[a-z][a-zA-Z0-9-]{0,39}$/)]),
  top: offset.optional(),
  right: offset.optional(),
  bottom: offset.optional(),
  left: offset.optional(),
  width: z.union([length, percent]).optional(),
  height: z.union([length, percent]).optional(),
});

/** Where a node sits in a `free` frame, from the frame's top left; it still takes its room, so it moves what follows. */
export const atSchema = z.strictObject({ x: offset, y: offset });
/** Which grid cell a node takes, from 1, and how many it spans. */
export const cellSchema = z.strictObject({
  column: z.int().min(1).max(24).optional(),
  row: z.int().min(1).max(1000).optional(),
  columnSpan: z.int().min(1).max(24).optional(),
  rowSpan: z.int().min(1).max(1000).optional(),
});

const FIXED_CONDITIONS = ["lines:discounted", "invoice:discounted", "document:taxed", "document:email-recipient", "page:first", "page:last", "page:rest"];

/** Whether `condition` is one eBill knows: a fixed one, `kind:<kind>`, or `has:<fact, list or slot>`. */
export function isCondition(condition: string): boolean {
  if (FIXED_CONDITIONS.includes(condition)) return true;
  const [prefix, name = "", ...rest] = condition.split(":");
  if (rest.length > 0) return false;
  if (prefix === "kind") return (KINDS as readonly string[]).includes(name);
  if (prefix === "has") return isFactName(name) || isListName(name) || (SLOT_NAMES as readonly string[]).includes(name);
  return false;
}

export const whenSchema = z.string().refine(isCondition, {
  message:
    "must be one of eBill's conditions: has:<fact>, kind:<kind>, lines:discounted, invoice:discounted, document:taxed, document:email-recipient, page:first, page:last, page:rest",
  params: { check: "conditions" },
});

/** What every node may have. */
export const common = {
  id: idSchema.optional(),
  when: whenSchema.optional(),
  place: placeSchema.optional(),
  at: atSchema.optional(),
  cell: cellSchema.optional(),
  size: sizeSchema.optional(),
};

export const alignSchema = z.enum(["start", "centre", "end"]);
export const caseSchema = z.enum(["upper", "lower", "none"]);
export const COMPONENT_NAMES = ["panel", "rule", "heading", "factBox", "table", "totals"] as const;
export const componentNameSchema = z.enum(COMPONENT_NAMES);
export type ComponentName = (typeof COMPONENT_NAMES)[number];

/** How a piece of text is set, beyond its type style: the same for fixed words and for facts. */
export const typeOverrides = {
  style: roleSchema.optional(),
  face: roleSchema.optional(),
  fontSize: z.number().min(6).max(400).optional(),
  letterSpacing: z.number().min(-10).max(50).optional(),
  case: caseSchema.optional(),
  lineHeight: z.number().min(0.5).max(4).optional(),
  align: alignSchema.optional(),
};

/** Rotate, scale, skew and flip, worked into a shape's coordinates about its centre. */
export const transformSchema = z.strictObject({
  rotate: z.number().min(-360).max(360).optional(),
  scaleX: z.number().min(-20).max(20).optional(),
  scaleY: z.number().min(-20).max(20).optional(),
  skewX: z.number().min(-89).max(89).optional(),
  skewY: z.number().min(-89).max(89).optional(),
  flipX: z.boolean().optional(),
  flipY: z.boolean().optional(),
});

export interface Transform {
  rotate?: number | undefined;
  scaleX?: number | undefined;
  scaleY?: number | undefined;
  skewX?: number | undefined;
  skewY?: number | undefined;
  flipX?: boolean | undefined;
  flipY?: boolean | undefined;
}

export type Size = z.infer<typeof sizeSchema>;
export type Spacing = z.infer<typeof spacingSchema>;
export type Border = z.infer<typeof borderSchema>;
export type Borders = z.infer<typeof bordersSchema>;
export type Track = z.infer<typeof trackSchema>;
export type Place = z.infer<typeof placeSchema>;
export type Cell = z.infer<typeof cellSchema>;

/** Rich text's styles: type styles for its paragraphs, headings and lists, and the faces of its bold and italic words. */
export const richStylesSchema = z.strictObject({
  paragraph: roleSchema.optional(),
  heading: roleSchema.optional(),
  list: roleSchema.optional(),
  bold: roleSchema.optional(),
  italic: roleSchema.optional(),
});
export type RichStyles = z.infer<typeof richStylesSchema>;
