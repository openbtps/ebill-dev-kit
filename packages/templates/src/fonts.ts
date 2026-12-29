// eBill's font catalogue (Confluence 24248323, section 15.3): a ready-made set of faces, not a limit and not something
// a template names. A template carries its own fonts as BoundView glyph data in `template.fonts` (founder, 2026-12-29:
// any font BoundView can carry); the font tool (`scripts/build-fonts.mts`) makes that data from these faces for eBill's
// own templates, the samples and the test fixtures, and the dev kit may offer them to a developer. A face is one family
// at one weight and style, named `family/weight` or `family/weight/italic` here and in the tool, never in a template.
//
// Slice 1 listed the families and faces the 74 designs of the "eBill template designs" canvas use, real faces only
// (a weight the browser synthesised, such as DM Serif Display 700 or Lato 600, is not one). Slice 2 names each family's
// font file in google/fonts at one pinned commit (FONT_SOURCE_COMMIT); the tool fetches it and checks its SHA-256
// against `scripts/font-pins.json`. Every family is under the SIL Open Font License, which the tool checks. Adding a
// family or a face is a line here and a run of the tool with `--pin`, never code.

/** The google/fonts commit every `source` is read at. */
export const FONT_SOURCE_COMMIT = "d50d12f162efc7bde4ce60f64b03949c56c9f317";

export interface CatalogueFamily {
  /** The id a face is named by: `eb-garamond/400`. */
  id: string;
  name: string;
  /** Upright weights the catalogue holds. */
  weights: readonly number[];
  /** Italic weights the catalogue holds. */
  italics?: readonly number[];
  /**
   * The upright font file in google/fonts: a variable font (`Inter[opsz,wght].ttf`, its italic `Inter-Italic[…].ttf`),
   * or static files with `*` for the weight's name (`Lato-*.ttf`: `Lato-Bold.ttf`, `Lato-BoldItalic.ttf`).
   */
  source: string;
  /** Where the licence is, as `owner/repository/commit/path` on GitHub, when it is not beside the font files. */
  licence?: string;
}

export const FONT_CATALOGUE: readonly CatalogueFamily[] = [
  { id: "archivo", name: "Archivo", weights: [400, 600, 800], source: "ofl/archivo/Archivo[wdth,wght].ttf" },
  {
    id: "atkinson-hyperlegible-next",
    name: "Atkinson Hyperlegible Next",
    weights: [400, 700],
    source: "ofl/atkinsonhyperlegiblenext/AtkinsonHyperlegibleNext[wght].ttf",
  },
  { id: "barlow", name: "Barlow", weights: [400, 600], source: "ofl/barlow/Barlow-*.ttf" },
  { id: "barlow-condensed", name: "Barlow Condensed", weights: [600, 700], source: "ofl/barlowcondensed/BarlowCondensed-*.ttf" },
  { id: "bodoni-moda", name: "Bodoni Moda", weights: [400, 500, 600, 700], italics: [400], source: "ofl/bodonimoda/BodoniModa[opsz,wght].ttf" },
  { id: "bricolage-grotesque", name: "Bricolage Grotesque", weights: [500, 700, 800], source: "ofl/bricolagegrotesque/BricolageGrotesque[opsz,wdth,wght].ttf" },
  { id: "caveat-brush", name: "Caveat Brush", weights: [400], source: "ofl/caveatbrush/CaveatBrush-*.ttf" },
  {
    id: "cormorant-garamond",
    name: "Cormorant Garamond",
    weights: [500, 600, 700],
    italics: [500, 600],
    source: "ofl/cormorantgaramond/CormorantGaramond[wght].ttf",
  },
  { id: "cormorant-sc", name: "Cormorant SC", weights: [500, 600], source: "ofl/cormorantsc/CormorantSC-*.ttf" },
  { id: "crimson-pro", name: "Crimson Pro", weights: [400, 600, 700], italics: [400, 600], source: "ofl/crimsonpro/CrimsonPro[wght].ttf" },
  { id: "dm-sans", name: "DM Sans", weights: [400, 500, 700], source: "ofl/dmsans/DMSans[opsz,wght].ttf" },
  { id: "dm-serif-display", name: "DM Serif Display", weights: [400], source: "ofl/dmserifdisplay/DMSerifDisplay-*.ttf" },
  { id: "eb-garamond", name: "EB Garamond", weights: [400, 600, 700], italics: [400], source: "ofl/ebgaramond/EBGaramond[wght].ttf" },
  { id: "fraunces", name: "Fraunces", weights: [400, 600, 700], italics: [400, 600], source: "ofl/fraunces/Fraunces[SOFT,WONK,opsz,wght].ttf" },
  { id: "fredoka", name: "Fredoka", weights: [500, 600], source: "ofl/fredoka/Fredoka[wdth,wght].ttf" },
  { id: "geist", name: "Geist", weights: [400, 500, 600, 700], source: "ofl/geist/Geist[wght].ttf" },
  { id: "geist-mono", name: "Geist Mono", weights: [400, 600], source: "ofl/geistmono/GeistMono[wght].ttf" },
  { id: "gloock", name: "Gloock", weights: [400], source: "ofl/gloock/Gloock-*.ttf" },
  { id: "ibm-plex-mono", name: "IBM Plex Mono", weights: [400, 500], source: "ofl/ibmplexmono/IBMPlexMono-*.ttf" },
  { id: "ibm-plex-sans", name: "IBM Plex Sans", weights: [400, 500, 600], source: "ofl/ibmplexsans/IBMPlexSans[wdth,wght].ttf" },
  { id: "ibm-plex-serif", name: "IBM Plex Serif", weights: [400, 500, 600], source: "ofl/ibmplexserif/IBMPlexSerif-*.ttf" },
  { id: "instrument-sans", name: "Instrument Sans", weights: [400, 500, 600], source: "ofl/instrumentsans/InstrumentSans[wdth,wght].ttf" },
  { id: "inter", name: "Inter", weights: [300, 400, 500, 600, 700], source: "ofl/inter/Inter[opsz,wght].ttf" },
  { id: "inter-tight", name: "Inter Tight", weights: [300, 400, 500, 600, 700, 800], source: "ofl/intertight/InterTight[wght].ttf" },
  { id: "italiana", name: "Italiana", weights: [400], source: "ofl/italiana/Italiana-*.ttf" },
  { id: "jetbrains-mono", name: "JetBrains Mono", weights: [400, 600, 700], source: "ofl/jetbrainsmono/JetBrainsMono[wght].ttf" },
  { id: "jost", name: "Jost", weights: [300, 400, 500, 600], source: "ofl/jost/Jost[wght].ttf" },
  { id: "karla", name: "Karla", weights: [400, 500, 700], source: "ofl/karla/Karla[wght].ttf" },
  { id: "lato", name: "Lato", weights: [400, 700], source: "ofl/lato/Lato-*.ttf" },
  { id: "libre-baskerville", name: "Libre Baskerville", weights: [400, 700], source: "ofl/librebaskerville/LibreBaskerville[wght].ttf" },
  { id: "libre-caslon-text", name: "Libre Caslon Text", weights: [400, 700], italics: [400], source: "ofl/librecaslontext/LibreCaslonText[wght].ttf" },
  { id: "libre-franklin", name: "Libre Franklin", weights: [300, 400, 500, 600], source: "ofl/librefranklin/LibreFranklin[wght].ttf" },
  { id: "lora", name: "Lora", weights: [400, 600, 700], source: "ofl/lora/Lora[wght].ttf" },
  { id: "manrope", name: "Manrope", weights: [400, 500, 600, 700, 800], source: "ofl/manrope/Manrope[wght].ttf" },
  { id: "michroma", name: "Michroma", weights: [400], source: "ofl/michroma/Michroma-*.ttf" },
  { id: "montserrat", name: "Montserrat", weights: [400, 500], source: "ofl/montserrat/Montserrat[wght].ttf" },
  { id: "newsreader", name: "Newsreader", weights: [400, 500], source: "ofl/newsreader/Newsreader[opsz,wght].ttf" },
  { id: "nunito", name: "Nunito", weights: [400, 600, 700, 800], source: "ofl/nunito/Nunito[wght].ttf" },
  { id: "nunito-sans", name: "Nunito Sans", weights: [400, 600, 800], source: "ofl/nunitosans/NunitoSans[YTLC,opsz,wdth,wght].ttf" },
  { id: "outfit", name: "Outfit", weights: [400, 500, 700, 800], source: "ofl/outfit/Outfit[wght].ttf" },
  { id: "pinyon-script", name: "Pinyon Script", weights: [400], source: "ofl/pinyonscript/PinyonScript-*.ttf" },
  { id: "playfair-display", name: "Playfair Display", weights: [600, 700], italics: [500], source: "ofl/playfairdisplay/PlayfairDisplay[wght].ttf" },
  { id: "plus-jakarta-sans", name: "Plus Jakarta Sans", weights: [400, 600, 700, 800], source: "ofl/plusjakartasans/PlusJakartaSans[wght].ttf" },
  { id: "poppins", name: "Poppins", weights: [400, 500, 600], source: "ofl/poppins/Poppins-*.ttf" },
  { id: "public-sans", name: "Public Sans", weights: [400, 600, 700], source: "ofl/publicsans/PublicSans[wght].ttf" },
  { id: "source-sans-3", name: "Source Sans 3", weights: [400, 600, 700], source: "ofl/sourcesans3/SourceSans3[wght].ttf" },
  { id: "source-serif-4", name: "Source Serif 4", weights: [400, 600], source: "ofl/sourceserif4/SourceSerif4[opsz,wght].ttf" },
  { id: "space-grotesk", name: "Space Grotesk", weights: [400, 500, 700], source: "ofl/spacegrotesk/SpaceGrotesk[wght].ttf" },
  { id: "space-mono", name: "Space Mono", weights: [400, 700], source: "ofl/spacemono/SpaceMono-*.ttf" },
  {
    id: "tinos",
    name: "Tinos",
    weights: [400, 700],
    italics: [400],
    source: "ofl/tinos/Tinos-*.ttf",
    licence: "googlefonts/tinos/3b4482a99b80ea5fc75f187b1be3120a3f5905b3/OFL.txt",
  },
  { id: "work-sans", name: "Work Sans", weights: [400, 500, 600, 700], source: "ofl/worksans/WorkSans[wght].ttf" },
];

const FAMILIES = new Map(FONT_CATALOGUE.map((family) => [family.id, family]));
const FACE = /^([a-z0-9]+(?:-[a-z0-9]+)*)\/([1-9]00)(\/italic)?$/;

export interface Face {
  family: string;
  weight: number;
  italic: boolean;
}

/** `id` as a face, when it is written as one: `family/weight` or `family/weight/italic`. */
export function faceOf(id: string): Face | undefined {
  const match = FACE.exec(id);
  if (!match) return undefined;
  const [, family = "", weight = "", italic] = match;
  return { family, weight: Number(weight), italic: italic !== undefined };
}

/** Whether eBill's catalogue holds the face `id`. */
export function isCatalogueFace(id: string): boolean {
  const face = faceOf(id);
  const family = face && FAMILIES.get(face.family);
  if (!face || !family) return false;
  return (face.italic ? (family.italics ?? []) : family.weights).includes(face.weight);
}

/** The face id of `face`: `family/weight` or `family/weight/italic`. */
export function faceId(face: Face): string {
  return `${face.family}/${String(face.weight)}${face.italic ? "/italic" : ""}`;
}

/** Every face the catalogue holds, family by family, uprights before italics. */
export function catalogueFaces(): Face[] {
  return FONT_CATALOGUE.flatMap((family) => [
    ...family.weights.map((weight) => ({ family: family.id, weight, italic: false })),
    ...(family.italics ?? []).map((weight) => ({ family: family.id, weight, italic: true })),
  ]);
}

/** The catalogue's family `id`. */
export function catalogueFamily(id: string): CatalogueFamily | undefined {
  return FAMILIES.get(id);
}
