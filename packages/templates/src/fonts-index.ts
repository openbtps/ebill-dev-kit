// `@ebill-sass/domain-templates/fonts`: the font tool's parts (slice 2; founder, 2026-12-29), turning a font into the glyph
// data a template carries in `template.fonts`. eBill's own `scripts/build-fonts.mts` uses them on the catalogue's faces;
// the dev kit can use them on a developer's own font (it parses the file, these read it). Its own entry, so nothing that
// only checks or compiles a template loads them.
export { buildFace, type FaceRequest } from "./face-build.ts";
export { faceSource, licenceOf, type FaceSource } from "./font-sources.ts";
export { catalogueFaces, catalogueFamily, faceId, FONT_SOURCE_COMMIT } from "./fonts.ts";
export {
  ALWAYS,
  TEMPLATE_CHARACTERS,
  TEXT_AXES,
  VARIANTS,
  coordinatesOf,
  drawsWeight,
  type FaceTable,
  type Glyph,
  type OpenTypeFont,
  type OpenTypeGlyph,
  type Variant,
  type VariantTable,
} from "./glyph-table.ts";
export { templateFont, type TemplateFont, type TemplateFontOptions } from "./template-font.ts";
