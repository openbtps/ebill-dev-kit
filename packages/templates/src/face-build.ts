// Instancing one face from its font file (slice 2): the font read at the face's weight and style, the glyph of every
// character asked for (TEMPLATE_CHARACTERS unless the caller names others), the kerning of every pair of them, and each
// variant the font has. Pure: the caller parses the file (opentype.js) and keeps what `template-font.ts` makes of the
// table; `scripts/build-fonts.mts` does both, and the dev kit can do the same with a developer's own font.
import {
  ALWAYS,
  TEMPLATE_CHARACTERS,
  TEXT_AXES,
  VARIANTS,
  coordinatesOf,
  glyphOf,
  type FaceTable,
  type Glyph,
  type OpenTypeFont,
  type OpenTypeGlyph,
  type Variant,
  type VariantTable,
} from "./glyph-table.ts";

export interface FaceRequest {
  weight: number;
  italic: boolean;
  /** Design coordinates for the font's other axes, over TEXT_AXES; an axis named in neither keeps its default. */
  axes?: Record<string, number>;
  /** The characters to read; TEMPLATE_CHARACTERS when not given. ALWAYS is read whatever is asked. */
  characters?: readonly string[];
}

/** A single substitution feature's map from glyph index to glyph index, over the scripts Latin text is set in. */
function substitutions(font: OpenTypeFont, feature: string): Map<number, number> {
  const swap = new Map<number, number>();
  for (const script of ["DFLT", "latn"]) {
    try {
      for (const { sub, by } of font.substitution?.getSingle(feature, script, "dflt") ?? []) swap.set(sub, by);
    } catch {
      // The font has no such script.
    }
  }
  return swap;
}

/** Reads glyphs at the face's coordinates, once each. */
function glyphReader(font: OpenTypeFont, request: FaceRequest) {
  const coords = coordinatesOf(font, request.weight, request.italic, { ...TEXT_AXES, ...request.axes });
  const cache = new Map<number, OpenTypeGlyph>();
  return (glyph: OpenTypeGlyph): OpenTypeGlyph => {
    const known = cache.get(glyph.index);
    if (known) return known;
    const read = coords && font.variation ? font.variation.getTransform(glyph, coords) : glyph;
    cache.set(glyph.index, read);
    return read;
  };
}

interface Drawn {
  glyphs: Record<string, Glyph>;
  sources: Map<string, OpenTypeGlyph>;
  ascent: number;
  descent: number;
  missing: string[];
}

function drawAll(font: OpenTypeFont, at: (glyph: OpenTypeGlyph) => OpenTypeGlyph, characters: Iterable<string>, swap?: Map<number, number>): Drawn {
  const drawn: Drawn = { glyphs: {}, sources: new Map(), ascent: 0, descent: 0, missing: [] };
  for (const char of characters) {
    const plain = font.charToGlyph(char);
    if (plain.index === 0 && char !== " ") {
      drawn.missing.push(char);
      continue;
    }
    const swapped = swap?.get(plain.index);
    if (swap && swapped === undefined) continue;
    const source = at(swapped === undefined ? plain : font.glyphs.get(swapped));
    const made = glyphOf(source, font.unitsPerEm);
    // No real glyph reaches two ems from the baseline: one that does was read wrongly (opentype.js 2.0 reads some
    // variable fonts' composite and other glyphs so between masters), and is left out as one the font cannot draw.
    if (!made || Math.max(made.ascent, made.descent) > 2 * font.unitsPerEm) {
      drawn.missing.push(char);
      continue;
    }
    drawn.glyphs[char] = made.glyph;
    drawn.sources.set(char, source);
    drawn.ascent = Math.max(drawn.ascent, made.ascent);
    drawn.descent = Math.max(drawn.descent, made.descent);
  }
  return drawn;
}

/** The kerning of every pair of `left` and `right` characters, by the glyphs `sourceOf` names; zero is left out. */
function kerningOf(
  font: OpenTypeFont,
  left: Iterable<string>,
  right: readonly string[],
  sourceOf: (char: string) => OpenTypeGlyph | undefined,
): Record<string, number> {
  const kerning: Record<string, number> = {};
  for (const a of left) {
    const first = sourceOf(a);
    if (!first) continue;
    for (const b of right) {
      const second = sourceOf(b);
      const value = second ? font.getKerningValue(first, second) : 0;
      if (value) kerning[a + b] = Math.round(value * 100) / 100;
    }
  }
  return kerning;
}

function variantOf(
  font: OpenTypeFont,
  at: (glyph: OpenTypeGlyph) => OpenTypeGlyph,
  base: Drawn,
  variant: Variant,
): (VariantTable & { reach: number[] }) | undefined {
  const swap = substitutions(font, VARIANTS[variant]);
  if (swap.size === 0) return undefined;
  const changed = drawAll(font, at, base.sources.keys(), swap);
  const chars = Object.keys(changed.glyphs);
  if (chars.length === 0) return undefined;
  const sourceOf = (char: string) => changed.sources.get(char) ?? base.sources.get(char);
  const all = [...base.sources.keys()];
  // Every pair with a changed character on either side, read with the changed glyph.
  const kerning = { ...kerningOf(font, chars, all, sourceOf), ...kerningOf(font, all, chars, sourceOf) };
  return { glyphs: changed.glyphs, kerning, reach: [changed.ascent, changed.descent] };
}

/** The face's glyph table: every character asked for that the font draws, their kerning, and its variants. */
export function buildFace(font: OpenTypeFont, request: FaceRequest): FaceTable {
  const at = glyphReader(font, request);
  const base = drawAll(font, at, new Set([...Array.from(ALWAYS), ...(request.characters ?? TEMPLATE_CHARACTERS)]));
  const all = [...base.sources.keys()];
  const kerning = kerningOf(font, all, all, (char) => base.sources.get(char));
  const variants: FaceTable["variants"] = {};
  let [ascent, descent] = [base.ascent, base.descent];
  for (const variant of Object.keys(VARIANTS) as Variant[]) {
    const made = variantOf(font, at, base, variant);
    if (!made) continue;
    variants[variant] = { glyphs: made.glyphs, kerning: made.kerning };
    ascent = Math.max(ascent, made.reach[0] ?? 0);
    descent = Math.max(descent, made.reach[1] ?? 0);
  }
  // As far as any glyph of the face reaches, so a line's height never depends on which letters it holds.
  return {
    unitsPerEm: font.unitsPerEm,
    ascent: Math.ceil(ascent),
    descent: Math.ceil(descent),
    glyphs: base.glyphs,
    kerning,
    variants,
    missing: base.missing,
  };
}
