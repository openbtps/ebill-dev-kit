// A font's glyph table as BoundView draws it (Confluence 24248323, section 15.3; slice 2): every character of
// TEMPLATE_CHARACTERS the font draws (its advance and outline, in font units with y down), the kerning between every two
// of them, and what each variant the font can bake in (tabular or old-style figures, small caps) puts in their place.
// Read from a font file by the font tool (`scripts/build-fonts.mts`, and later the dev kit); what a template carries is
// made from it by `template-font.ts`. eBill never reads a font file at send or render: a template carries the result.
//
// The outline and kerning are read as @btps/boundview's own `glyphTable` reads them (its snapshot/fonts.ts,
// 1.2.0-rc.3.5): absolute M, L, Q, C and Z commands in font units with y down, advances and kerning to two decimals.
// That function is not in the package's exports, so it is repeated here rather than imported from a path inside it.
// What differs: the glyphs are read once per face and kept, with the variants beside them; and an outline is written in
// whole font units, not two decimals. A variable font read at a weight between its masters has fractional points, and
// whole units make those glyphs up to 40% smaller (Inter 641 to 410 bytes, Crimson Pro 784 to 468) for a difference
// under a fortieth of a pixel at 48 px. Advances keep two decimals: they add up along a line.
import type { BTPBoundViewFont } from "@btps/sdk/boundview";
import { LIMITS } from "./limits.ts";

/** The parts of an opentype.js font a glyph table is read from (as @btps/boundview types them). */
export interface OpenTypeFont {
  unitsPerEm: number;
  charToGlyph(char: string): OpenTypeGlyph;
  getKerningValue(left: OpenTypeGlyph, right: OpenTypeGlyph): number;
  glyphs: { get(index: number): OpenTypeGlyph };
  substitution?: { getSingle(feature: string, script: string, language: string): { sub: number; by: number }[] | undefined };
  tables: { fvar?: { axes: { tag: string; minValue: number; defaultValue: number; maxValue: number }[] } };
  variation?: { getTransform(glyph: OpenTypeGlyph, coords: Record<string, number>): OpenTypeGlyph };
}

export interface OpenTypeGlyph {
  index: number;
  advanceWidth?: number;
  getPath(x: number, y: number, size: number): { commands: PathCommand[] };
}

type PathCommand =
  | { type: "M" | "L"; x: number; y: number }
  | { type: "Q"; x1: number; y1: number; x: number; y: number }
  | { type: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: "Z" };

export type Glyph = NonNullable<BTPBoundViewFont["glyphs"]>[string];

/** The variants a face may bake in, each an OpenType single substitution: tabular and old-style figures, small caps. */
export const VARIANTS = { tabular: "tnum", oldstyle: "onum", smallCaps: "smcp" } as const;
export type Variant = keyof typeof VARIANTS;

/** What a variant puts in place of the plain glyphs: the characters it changes, and kerning of every pair with one. */
export interface VariantTable {
  glyphs: Record<string, Glyph>;
  kerning: Record<string, number>;
}

export interface FaceTable {
  unitsPerEm: number;
  ascent: number;
  descent: number;
  glyphs: Record<string, Glyph>;
  kerning: Record<string, number>;
  variants: Partial<Record<Variant, VariantTable>>;
  /** Characters asked for that the font has no glyph for. */
  missing: string[];
}

/** The characters every template font must draw, so any amount or date a fact names can be drawn: checked by `font-digits.ts`. */
export const ALWAYS = "0123456789.,-+%$€£¥/: ";

/** Latin Extended-A's letters a template font carries, by language: what the stress documents' names need. */
const EXTENDED = [
  "ąćęłńśźżĄĆĘŁŃŚŹŻ", // Polish
  "čďěňřšťůžČĎĚŇŘŠŤŮŽ", // Czech and Slovak
  "őűŐŰ", // Hungarian
  "şğıŞĞİ", // Turkish
  "ăĂ", // Romanian
  "œŒ", // French
].join("");

/**
 * The characters a template's font is made for, within BoundView's 256 glyphs a font: Basic Latin, Latin-1, the general
 * punctuation documents use, the euro and the trade mark (what eBill's bundled web fonts cover,
 * packages/design-tokens/fonts/README.md), and the Latin Extended-A letters of EXTENDED. Every one of ALWAYS is among them.
 */
export const TEMPLATE_CHARACTERS: readonly string[] = [
  ...[...range(0x20, 0x7e), ...range(0xa0, 0xff).filter((code) => code !== 0xad)].map((code) => String.fromCodePoint(code)),
  ...Array.from(EXTENDED),
  ...[0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c, 0x201d, 0x201e, 0x2020, 0x2021, 0x2022, 0x2026, 0x2030, 0x2039, 0x203a, 0x20ac, 0x2122, 0x2212].map(
    (code) => String.fromCodePoint(code),
  ),
];

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, at) => from + at);
}

const round = (value: number, places: number) => {
  const rounded = Math.round(value * 10 ** places) / 10 ** places;
  return Object.is(rounded, -0) ? 0 : rounded;
};

/** An outline as absolute commands in whole font units, y down. */
function outline(commands: PathCommand[]): string {
  const r = (value: number) => String(round(value, 0));
  return commands
    .map((c) => {
      if (c.type === "M" || c.type === "L") return `${c.type}${r(c.x)} ${r(c.y)}`;
      if (c.type === "Q") return `Q${r(c.x1)} ${r(c.y1)} ${r(c.x)} ${r(c.y)}`;
      if (c.type === "C") return `C${r(c.x1)} ${r(c.y1)} ${r(c.x2)} ${r(c.y2)} ${r(c.x)} ${r(c.y)}`;
      return "Z";
    })
    .join("");
}

/** How far up and down a glyph's outline reaches. */
function reach(commands: PathCommand[]): { ascent: number; descent: number } {
  let ascent = 0;
  let descent = 0;
  for (const command of commands) {
    if (command.type === "Z") continue;
    const ys = command.type === "C" ? [command.y1, command.y2, command.y] : command.type === "Q" ? [command.y1, command.y] : [command.y];
    for (const y of ys) {
      ascent = Math.max(ascent, -y);
      descent = Math.max(descent, y);
    }
  }
  return { ascent, descent };
}

/** A glyph as BoundView carries it, or undefined when its outline is over BoundView's limit. */
export function glyphOf(glyph: OpenTypeGlyph, unitsPerEm: number): { glyph: Glyph; ascent: number; descent: number } | undefined {
  const { commands } = glyph.getPath(0, 0, unitsPerEm);
  const path = commands.length > 0 ? outline(commands) : undefined;
  if (path !== undefined && path.length > LIMITS.glyphPath) return undefined;
  return { glyph: { advance: round(glyph.advanceWidth ?? 0, 2), ...(path && { path }) }, ...reach(commands) };
}

/**
 * The design coordinates a face is read at besides its weight and style. One table serves every size a face is drawn
 * at, so an optical-size axis is read at 12 px, a document's text, as a browser's automatic optical sizing would at
 * that size. Every other axis keeps the font's own default, as a browser draws it.
 */
export const TEXT_AXES: Readonly<Record<string, number>> = { opsz: 12 };

/** A face's design coordinates: its weight, italic where the font has that axis, the rest as `axes` says or the font's default. */
export function coordinatesOf(font: OpenTypeFont, weight: number, italic: boolean, axes: Record<string, number> = {}): Record<string, number> | undefined {
  const fvar = font.tables.fvar?.axes;
  if (!fvar || fvar.length === 0 || font.variation === undefined) return undefined;
  const coords: Record<string, number> = {};
  for (const { tag, minValue, defaultValue, maxValue } of fvar) {
    const wanted = tag === "wght" ? weight : tag === "ital" ? (italic ? 1 : 0) : (axes[tag] ?? defaultValue);
    coords[tag] = Math.min(maxValue, Math.max(minValue, wanted));
  }
  return coords;
}

/** Whether a font file can draw `weight`: a variable font's weight axis reaches it; a static font is its one weight. */
export function drawsWeight(font: OpenTypeFont, weight: number): boolean {
  const axis = font.tables.fvar?.axes.find(({ tag }) => tag === "wght");
  return axis === undefined || (weight >= axis.minValue && weight <= axis.maxValue);
}
