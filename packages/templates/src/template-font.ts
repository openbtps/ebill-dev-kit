// A face's glyph table as a template carries it (Confluence 24248323, section 15.3; founder, 2026-12-29): BoundView
// glyph data in `template.fonts`, once per template, every kind it covers naming it through `theme.faces`. One glyph a
// character, at most BoundView's 256; the kerning of its pairs, at most BoundView's 4,096, the strongest kept when a
// font kerns more (a pair left out is measured unkerned by eBill and the receiver alike). A variant (tabular figures,
// say) is baked in: its glyphs take the plain ones' places. The engine cuts it again to what one document draws.
import { fontDataSchema, type FontData } from "./carried.ts";
import type { FaceTable, Variant } from "./glyph-table.ts";
import { LIMITS } from "./limits.ts";

export interface TemplateFontOptions {
  /** A variant to bake in; one the face does not have leaves the plain glyphs, as a browser would draw them. */
  variant?: Variant;
}

export type TemplateFont = { font: FontData; missing: string[]; kerningLeftOut: number } | { refused: string };

/** Every pair's kerning with `variant`'s glyphs in place: a pair with a changed character takes the variant's value. */
function kerningWith(table: FaceTable, variant: Variant | undefined): Record<string, number> {
  const changed = variant ? table.variants[variant] : undefined;
  if (!changed) return table.kerning;
  const kerning: Record<string, number> = {};
  for (const [pair, value] of Object.entries(table.kerning)) {
    if (!Array.from(pair).some((char) => Object.hasOwn(changed.glyphs, char))) kerning[pair] = value;
  }
  return { ...kerning, ...changed.kerning };
}

/** The strongest `limit` pairs, by size and then by pair, written in pair order. */
function strongest(kerning: Record<string, number>, limit: number): Record<string, number> {
  const kept = Object.entries(kerning)
    .filter(([, value]) => value !== 0)
    .sort(([a, x], [b, y]) => Math.abs(y) - Math.abs(x) || (a < b ? -1 : 1))
    .slice(0, limit);
  return Object.fromEntries(kept.sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** The font a template carries for `table`, or why it cannot carry it. */
export function templateFont(table: FaceTable, options: TemplateFontOptions = {}): TemplateFont {
  const glyphs = { ...table.glyphs, ...(options.variant ? table.variants[options.variant]?.glyphs : undefined) };
  const count = Object.keys(glyphs).length;
  if (count > LIMITS.glyphsPerFace) return { refused: `draws ${String(count)} characters; a BoundView font carries at most ${String(LIMITS.glyphsPerFace)}` };
  const all = Object.entries(kerningWith(table, options.variant)).filter(([, value]) => value !== 0);
  const kerning = strongest(Object.fromEntries(all), LIMITS.kerning);
  const font = {
    unitsPerEm: table.unitsPerEm,
    ascent: table.ascent,
    descent: table.descent,
    glyphs,
    ...(Object.keys(kerning).length > 0 && { kerning }),
  };
  const parsed = fontDataSchema.safeParse(font);
  if (!parsed.success)
    return { refused: `is not BoundView font data: ${parsed.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ")}` };
  return { font: parsed.data, missing: table.missing, kerningLeftOut: all.length - Object.keys(kerning).length };
}
