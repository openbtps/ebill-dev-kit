// Paints (Confluence 24248323, section 4.2): a theme colour by its role name, a hex colour with optional transparency,
// or a linear or radial gradient of up to 8 stops. Text is drawn in one solid colour: a role, a hex colour, or
// `readableOn:<role>`, eBill's choice of dark or light text for whatever colour the business picks for that role.
import { z } from "zod";
import { LIMITS } from "./limits.ts";

export const ROLE = /^[a-z][a-zA-Z0-9]{0,23}$/;
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/;
const SOLID_HEX = /^#[0-9a-f]{6}$/;

export const roleSchema = z.string().regex(ROLE, { message: "must be a role name: a lower-case letter, then letters or digits (at most 24)" });
export const solidHexSchema = z.string().regex(SOLID_HEX, { message: 'must be a colour like "#1a2b3c", in lower case' });

/** A colour: a theme role or `#rrggbb`, or `#rrggbbaa` with transparency. */
export const colourSchema = z.union([z.string().regex(HEX, { message: 'must be "#rrggbb" or "#rrggbbaa", in lower case' }), roleSchema]);

const stopsSchema = z
  .array(z.tuple([z.number().min(0).max(1), colourSchema]))
  .min(2)
  .max(LIMITS.stops)
  .refine((stops) => stops.every(([offset], at) => at === 0 || offset >= (stops[at - 1]?.[0] ?? 0)), { message: "stops are in increasing order" });

export const paintSchema = z.union([
  colourSchema,
  z.strictObject({ linear: z.strictObject({ angle: z.number().min(0).max(360), stops: stopsSchema }) }),
  z.strictObject({
    radial: z.strictObject({
      /** The circle's centre, as fractions of the box: [0.5, 0.5] is its middle. */
      centre: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional(),
      /** The circle's radius, as a fraction of the box's larger side. */
      radius: z.number().min(0).max(2).optional(),
      stops: stopsSchema,
    }),
  }),
]);

/** The colour text is drawn in: solid, so a fact is checked against one colour. */
export const textColourSchema = z.union([
  solidHexSchema,
  roleSchema,
  z.string().regex(/^readableOn:[a-z][a-zA-Z0-9]{0,23}$/, { message: 'must be a role, "#rrggbb", or "readableOn:<role>"' }),
]);

export type Paint = z.infer<typeof paintSchema>;
export type TextColour = z.infer<typeof textColourSchema>;

/** The role names a paint or text colour uses, so each can be checked against the theme. */
export function rolesOf(paint: Paint | TextColour): string[] {
  if (typeof paint === "string") {
    if (paint.startsWith("#")) return [];
    return [paint.startsWith("readableOn:") ? paint.slice("readableOn:".length) : paint];
  }
  const stops = "linear" in paint ? paint.linear.stops : paint.radial.stops;
  return stops.map(([, colour]) => colour).filter((colour) => !colour.startsWith("#"));
}
