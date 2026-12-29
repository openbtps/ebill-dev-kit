// What a template carries for BoundView itself (founder, 2026-12-29; Confluence 24248323, sections 8.6 and 10): its
// fonts as BoundView glyph data, and its images as BoundView images. eBill never parses a font file or an image file:
// the dev kit converts them, and eBill reads only data BoundView carries as it is, held to BoundView's own limits.
import { isPathData } from "@btps/sdk/boundview";
import { z } from "zod";
import { LIMITS } from "./limits.ts";

const twoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
const decimal = (min: number, max: number) => z.number().min(min).max(max).refine(twoDecimals, { message: "has at most two decimal places" });
const bounded = <T extends z.ZodType>(schema: T, max: number, what: string) =>
  schema.refine((value) => Object.keys(value as object).length <= max, { message: `has at most ${String(max)} ${what}` });

const glyphSchema = z.strictObject({
  advance: decimal(0, 65535),
  path: z.string().min(1).max(LIMITS.glyphPath).refine(isPathData, { message: "must be M, L, H, V, Q, C and Z commands" }).optional(),
});

/** A font as BoundView carries one: its units, its extent, a glyph a character, the kerning of pairs of them. */
export const fontDataSchema = z.strictObject({
  unitsPerEm: z.int().min(16).max(16384),
  ascent: decimal(0, 65535),
  descent: decimal(0, 65535),
  glyphs: bounded(z.record(z.string().regex(/^.$/su, { message: "is one character" }), glyphSchema), LIMITS.glyphsPerFace, "glyphs"),
  kerning: bounded(
    z.record(z.string().regex(/^.{2}$/su, { message: "is two characters" }), decimal(-65535, 65535)),
    LIMITS.kerning,
    "kerning pairs",
  ).optional(),
});

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/** An image as BoundView carries one: RGBA pixels, deflated (zlib), in base64. */
export const imageDataSchema = z
  .strictObject({
    width: z.int().min(1).max(1024),
    height: z.int().min(1).max(1024),
    encoding: z.literal("rgba8-deflate"),
    data: z.string().min(1).max(LIMITS.imagePixels).regex(BASE64, { message: "must be base64" }),
  })
  .refine((image) => image.width * image.height <= LIMITS.imagePixels, { message: `an image has at most ${String(LIMITS.imagePixels)} pixels` });

export type FontData = z.infer<typeof fontDataSchema>;
export type ImageData = z.infer<typeof imageDataSchema>;
