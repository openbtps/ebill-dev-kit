// eBill's font catalogue, as the kit carries it: every family a template may draw in, bundled with the CLI (fonts/), so
// a design is made with exactly the faces eBill draws and nothing is fetched from anyone at any time (spec 3.6, 8.6).
//
// INTERIM (EBA-595). eBill's catalogue pipeline is ebill-sass slice 2 ("adding a font is data, not code"). Until it is
// published, the catalogue is the four families eBill bundles today, the same files (subset to Latin, Latin-1 and Latin
// Extended-A), each under the SIL Open Font License beside it. When the shared catalogue lands, this list and the files
// are replaced by it.
import { readFile } from "node:fs/promises";

export interface CatalogueFamily {
  /** The id a face is named by in the JSON: `<id>/<weight>`. */
  id: string;
  /** The name CSS uses: `font-family: "Geist"`. */
  css: string;
  /** The weights the family draws, lightest and heaviest (a variable font draws every hundred between). */
  weights: [number, number];
  /** The file, under fonts/. */
  file: string;
}

export const CATALOGUE: readonly CatalogueFamily[] = [
  { id: "geist", css: "Geist", weights: [100, 900], file: "geist/Geist-Variable-latin.woff2" },
  { id: "geist-mono", css: "Geist Mono", weights: [100, 900], file: "geist-mono/GeistMono-Variable-latin.woff2" },
  { id: "source-serif-4", css: "Source Serif 4", weights: [200, 900], file: "source-serif-4/SourceSerif4-Variable-latin.woff2" },
  {
    id: "atkinson-hyperlegible-next",
    css: "Atkinson Hyperlegible Next",
    weights: [200, 800],
    file: "atkinson-hyperlegible-next/AtkinsonHyperlegibleNext-Variable-latin.woff2",
  },
];

/** At most this many faces (a family at one weight) in one template. */
export const MAX_FACES = 7;

/** The folder the catalogue's files are in: packages/cli/fonts, from src/ and from dist/ alike. */
export const FONTS_DIR = new URL("../../fonts/", import.meta.url);

/** The family `name` (as CSS writes it, quoted or not, any case) is, in the catalogue; undefined when it is not one. */
export function familyOf(name: string): CatalogueFamily | undefined {
  const plain = name
    .trim()
    .replace(/^["']|["']$/g, "")
    .toLowerCase();
  return CATALOGUE.find((family) => family.css.toLowerCase() === plain || family.id === plain);
}

/** A face's id: `geist/400`. */
export const faceId = (family: CatalogueFamily, weight: number): string => `${family.id}/${String(weight)}`;

/** Whether `id` is a face the catalogue draws: a family it has, at a weight in its range, in hundreds. */
export function isFace(id: string): boolean {
  const [name, weightText] = id.split("/");
  const family = CATALOGUE.find((one) => one.id === name);
  const weight = Number(weightText);
  return family !== undefined && Number.isInteger(weight) && weight % 100 === 0 && weight >= family.weights[0] && weight <= family.weights[1];
}

/** The catalogue as `@font-face` rules, each file inline as a data URL: a page that loads it fetches nothing. */
export async function fontFaceCss(): Promise<string> {
  const rules = await Promise.all(
    CATALOGUE.map(async (family) => {
      const data = (await readFile(new URL(family.file, FONTS_DIR))).toString("base64");
      return `@font-face { font-family: "${family.css}"; src: url(data:font/woff2;base64,${data}) format("woff2"); font-weight: ${String(family.weights[0])} ${String(family.weights[1])}; font-style: normal; font-display: block; }`;
    }),
  );
  return rules.join("\n");
}

/** The catalogue as `@font-face` rules for a design's own folder, each naming its file there (`ebill app init` copies them). */
export function fontFaceCssFor(folder: string): string {
  return CATALOGUE.map(
    (family) =>
      `@font-face {\n  font-family: "${family.css}";\n  src: url("${folder}${family.file}") format("woff2");\n  font-weight: ${String(family.weights[0])} ${String(family.weights[1])};\n  font-style: normal;\n}\n`,
  ).join("\n");
}
