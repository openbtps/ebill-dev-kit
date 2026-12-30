// The template format's limits. Every one is checked statically at push and by the dev kit's `validate`; those that
// depend on a real document (glyphs per face, the BoundView's size) are checked again when a document is compiled.
// BoundView is the rule: where a limit is about what a BoundView carries (fonts, glyphs, images, paths, its size and
// height), it is BoundView's own, read from `BTPS_FIELD_LIMITS.boundView` (the numbers every receiver checks against,
// BTPS 1.2.0-rc.3.8) and never copied, and eBill adds none of its own. The rest are eBill's, about the template itself:
// its JSON, its tree, its words, its decoration. `limits.unit.test.ts` fails if one of BoundView's numbers is written
// out anywhere in this package's source.
import { BTPS_FIELD_LIMITS } from "@btps/sdk/boundview";

/** BoundView's own limits, as a receiver holds a BoundView to them. */
const BOUND_VIEW = BTPS_FIELD_LIMITS.boundView;

/** The only `format` a template may have today. It exists so the format can grow without breaking released templates. */
export const TEMPLATE_FORMAT = 1;

export const LIMITS = {
  /**
   * A template's JSON, in bytes, its fonts and images included (eBill's: at most 2 MB). A font a template carries is a
   * whole BoundView font (up to its glyphs, about 160 KiB for a face of eBill's catalogue); a document's BoundView
   * carries only the glyphs its text draws, and is held to BoundView's own size when compiled.
   */
  json: 2 * 1024 * 1024,
  /** Nodes in the whole template: layouts, components, page regions, page art and theme art. */
  nodes: 1500,
  /** How deep a tree may nest: bounds every walk over it. */
  depth: 40,
  /** Distinct fonts (BoundView's own: a face is one family at one weight and style). */
  faces: BOUND_VIEW.fonts,
  /** Characters one font holds (BoundView's glyph table), its kerning pairs, and one glyph's outline in characters. */
  glyphsPerFace: BOUND_VIEW.glyphs,
  kerning: BOUND_VIEW.kerning,
  glyphPath: BOUND_VIEW.glyphPath,
  /** Images a BoundView carries, the logo among them, and the pixels of all of them together. */
  images: BOUND_VIEW.images,
  imagePixels: BOUND_VIEW.imagePixels,
  /** One image's side in pixels, and its data in base64 characters. */
  imageSide: BOUND_VIEW.imageSide,
  imageData: BOUND_VIEW.imageData,
  /** Characters of one path's data, as written in the template (BoundView's for one path element). */
  path: BOUND_VIEW.path,
  /** Points of one polygon (eBill's: BoundView has no polygon; eBill writes one as a path, held to `path`). */
  polygonPoints: 1000,
  /** Stops of one gradient. */
  stops: BOUND_VIEW.stops,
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
  /** The designer's font sets a business may choose between. */
  fontSets: 4,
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
  /** The largest length in px anywhere in a template: BoundView's bound on every coordinate and size. */
  length: BOUND_VIEW.position,
  /** The widest page, in px. */
  pageWidth: BOUND_VIEW.pageWidth,
} as const;

/** BoundView's own limits on a compiled document, as eBill holds a compile to them. */
export const COMPILED = {
  /**
   * The business's logo, scaled down to fit: its pixels are BoundView's; its bytes are eBill's (a logo is shown small,
   * and 64 KiB keeps it a small part of the BoundView), stricter than BoundView's `imageData`.
   */
  logoBytes: 64 * 1024,
  logoPixels: BOUND_VIEW.imagePixels,
  /** Its height (every page of it), its elements, its text elements, its path characters, and its size as JSON. */
  pageHeight: BOUND_VIEW.pageHeight,
  elements: BOUND_VIEW.elements,
  textElements: BOUND_VIEW.textElements,
  pathCharacters: BOUND_VIEW.paths,
  bytes: BOUND_VIEW.json,
} as const;
