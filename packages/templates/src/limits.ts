// The template format's limits (Confluence 24248323, sections 8 and 10). Every one is checked statically at push and by
// the dev kit's `validate`; those that depend on a real document (glyphs per face, the BoundView's size) are checked
// again when a document is compiled. BoundView is the rule (founder, 2026-12-29): where a limit is about what a
// BoundView carries (fonts, glyphs, images, its size), it is BoundView's own, and eBill adds none of its own.

/** The only `format` a template may have today. It exists so the format can grow without breaking released templates. */
export const TEMPLATE_FORMAT = 1;

export const LIMITS = {
  /**
   * A template's JSON, in bytes, its fonts and images included (founder, 2026-12-29: at most 2 MB). A font a template
   * carries is a whole BoundView font (up to 256 glyphs, about 160 KiB for a face of eBill's catalogue); a document's
   * BoundView carries only the glyphs its text draws, and is held to BoundView's own size when it is compiled.
   */
  json: 2 * 1024 * 1024,
  /** Nodes in the whole template: layouts, components, page regions, page art and theme art. */
  nodes: 1500,
  /** How deep a tree may nest: bounds every walk over it. */
  depth: 40,
  /** Distinct fonts (BoundView's own: a face is one family at one weight and style). Slice 0 measured what they cost. */
  faces: 8,
  /** Characters one font holds (BoundView's glyph table), its kerning pairs, and one glyph's outline in characters. */
  glyphsPerFace: 256,
  kerning: 4096,
  glyphPath: 4000,
  /** Images a BoundView carries, the logo among them, and the pixels of all of them together. */
  images: 8,
  imagePixels: 262_144,
  /** Characters of one path's data, as written in the template. */
  path: 20_000,
  /** Points of one polygon. */
  polygonPoints: 1000,
  /** Stops of one gradient. */
  stops: 8,
  /** Decoration elements per page, counted per kind over everything that kind can draw. */
  decorationElements: 500,
  /** Characters of path data per page, counted the same way. */
  decorationPath: 30_000,
  /** Pieces of fixed words per page, counted the same way. */
  wordPieces: 150,
  /** Characters of one piece of fixed words. */
  wordPiece: 500,
  /** A label (any piece of words that is not terms or a footer). */
  label: 40,
  /** Terms: words whose key is `terms` or starts with `terms`. */
  terms: 2000,
  /** A footer: words whose key is `footer` or starts with `footer`. */
  footer: 300,
  /** Entries in the words table. */
  words: 200,
  /** Colours in the theme. */
  colours: 24,
  /** Named type styles, spacings, art pieces. */
  styles: 32,
  spacing: 16,
  art: 16,
  /** Page header and footer regions; page art nodes. */
  regions: 8,
  pageArt: 32,
  /** Children of one frame. */
  children: 200,
  /** Times a decorative repeat draws its child. */
  repeatCount: 500,
  /** The largest length in px anywhere in a template. */
  length: 20_000,
} as const;

/** BoundView's own limits on a compiled document, as eBill holds a compile to them (section 6). */
export const COMPILED = {
  /** The business's logo, scaled down to fit. */
  logoBytes: 64 * 1024,
  logoPixels: 262_144,
  /** About 17 A4 pages, its elements, its text elements and its path characters. */
  pageHeight: 20_000,
  elements: 2000,
  textElements: 1000,
  pathCharacters: 100_000,
} as const;
