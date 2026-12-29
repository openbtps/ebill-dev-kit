// A template's fonts. A template carries its own: BoundView glyph data in `template.fonts`, made here from the design's own
// font files with eBill's font tool (@ebilladdress/templates/fonts), as eBill makes its own templates' fonts. eBill never
// receives a font file. A design names its fonts with @font-face, each from a file in its folder (.ttf, .otf or .woff);
// any font BoundView can carry may be used, and eBill's catalogue of ready-made faces is a command away
// (`ebill app fonts`): each fetched from google/fonts at the commit eBill pins, and refused unless its SHA-256 is the one
// eBill recorded.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import type { FontData } from "@ebilladdress/templates";
import { buildFace, catalogueFaces, catalogueFamily, faceId, faceSource, templateFont, type OpenTypeFont } from "@ebilladdress/templates/fonts";
import pins from "@ebilladdress/templates/font-pins.json" with { type: "json" };
import type { CapturedFontFace } from "./capture.ts";
import type { FaceWanted } from "./compile.ts";

/** The fonts folder of a design, and the stylesheet naming its faces. */
export const FONTS_FOLDER = "fonts";
export const FONTS_CSS = "fonts/fonts.css";

type ParsedFont = OpenTypeFont & { tables: { os2?: { usWeightClass: number; fsSelection: number } } };

/** opentype.js, loaded once: its main file is a UMD build, which Node gives as the default export. */
let loaded: Promise<(bytes: Uint8Array) => ParsedFont> | undefined;
async function opentype(): Promise<(bytes: Uint8Array) => ParsedFont> {
  loaded ??= (async () => {
    // opentype.js 2.0 ships no types: its module is read as unknown, named by a variable so no declaration is needed.
    const name = "opentype.js";
    const module: unknown = await import(name);
    const parse: unknown = Reflect.get(Reflect.get(module as object, "default") as object, "parse");
    if (typeof parse !== "function") throw new Error("opentype.js has no parse");
    return (bytes: Uint8Array) =>
      (parse as (buffer: ArrayBuffer) => ParsedFont)(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  })();
  return loaded;
}

/** Whether an @font-face's weight (`400`, `100 900`, `bold`) draws `weight`. */
function drawsWeight(declared: string, weight: number): boolean {
  const named: Record<string, number> = { normal: 400, bold: 700 };
  const [low = 400, high = low] = declared
    .trim()
    .split(/\s+/)
    .map((part) => named[part] ?? Number(part));
  return weight >= low && weight <= high;
}

/** The @font-face that draws `face`, as the browser would choose it, or undefined when none does. */
export function fontFaceFor(face: Pick<FaceWanted, "family" | "weight" | "italic">, fontFaces: readonly CapturedFontFace[]): CapturedFontFace | undefined {
  const family = face.family.toLowerCase();
  return fontFaces.find(
    (rule) =>
      rule.family.toLowerCase() === family && (rule.style !== "normal") === face.italic && drawsWeight(rule.weight, face.weight) && rule.url !== undefined,
  );
}

/** A font file's bytes: a data URL's, or a file of the design's folder by its address there. */
async function bytesOf(url: string, served: string, designDir: string): Promise<{ bytes: Uint8Array; file: string } | { refused: string }> {
  if (url.startsWith("data:")) {
    const match = /^data:[^;,]*(;base64)?,(.*)$/s.exec(url);
    if (!match) return { refused: "its data URL cannot be read" };
    return { bytes: match[1] ? Buffer.from(match[2] ?? "", "base64") : Buffer.from(decodeURIComponent(match[2] ?? "")), file: "a data URL" };
  }
  if (!url.startsWith(served)) return { refused: `${url} is not a file of the design's folder` };
  const file = join(designDir, decodeURIComponent(new URL(url).pathname));
  try {
    return { bytes: await readFile(file), file: relative(dirname(designDir), file).split(sep).join("/") };
  } catch {
    return { refused: `${relative(dirname(designDir), file)} cannot be read` };
  }
}

/** Why a font file cannot draw `face`, if it cannot: a static font of another weight or style. */
function refusal(font: ParsedFont, face: FaceWanted): string | undefined {
  const axis = font.tables.fvar?.axes.find(({ tag }) => tag === "wght");
  if (axis)
    return face.weight >= axis.minValue && face.weight <= axis.maxValue
      ? undefined
      : `its weight axis runs from ${String(axis.minValue)} to ${String(axis.maxValue)}, not ${String(face.weight)}`;
  const os2 = font.tables.os2;
  if (os2 && Math.abs(os2.usWeightClass - face.weight) > 50)
    return `it is weight ${String(os2.usWeightClass)}, not ${String(face.weight)}: the browser would make it bolder or lighter, eBill cannot`;
  if (os2 && Boolean(os2.fsSelection & 1) !== face.italic) return face.italic ? "it is not italic: the browser would slant it, eBill cannot" : "it is italic";
  return undefined;
}

export interface FontProblem {
  face: FaceWanted;
  reason: string;
}

/**
 * The fonts a template carries for `faces`, made from the design's @font-face files: each face's glyph data, with
 * tabular figures baked in where the design asks for them. A face no file draws is a problem, named where it is used.
 */
export async function templateFonts(
  faces: readonly FaceWanted[],
  fontFaces: readonly CapturedFontFace[],
  served: string,
  designDir: string,
): Promise<{ fonts: Record<string, FontData>; problems: FontProblem[] }> {
  const parse = await opentype();
  const fonts: Record<string, FontData> = {};
  const problems: FontProblem[] = [];
  const name = (face: FaceWanted) => `${face.family} ${String(face.weight)}${face.italic ? " italic" : ""}`;
  for (const face of faces) {
    const rule = fontFaceFor(face, fontFaces);
    if (!rule?.url) {
      problems.push({
        face,
        reason: `no @font-face draws ${name(face)}: a template carries its fonts, so each face comes from a font file in the design's folder ("ebill app fonts" adds eBill's catalogue's)`,
      });
      continue;
    }
    const source = await bytesOf(rule.url, served, designDir);
    if ("refused" in source) {
      problems.push({ face, reason: `the font for ${name(face)}: ${source.refused}` });
      continue;
    }
    if (Buffer.from(source.bytes.subarray(0, 4)).toString("latin1").startsWith("wOF2")) {
      problems.push({ face, reason: `${source.file} is WOFF2, which the kit cannot read: use the font's .ttf, .otf or .woff file` });
      continue;
    }
    let font: ParsedFont;
    try {
      font = parse(source.bytes);
    } catch (error) {
      problems.push({ face, reason: `${source.file} is not a font the kit can read: ${error instanceof Error ? error.message : String(error)}` });
      continue;
    }
    const refused = refusal(font, face);
    if (refused) {
      problems.push({ face, reason: `${source.file} cannot draw ${name(face)}: ${refused}` });
      continue;
    }
    const made = templateFont(buildFace(font, { weight: face.weight, italic: face.italic }), face.tabular ? { variant: "tabular" } : {});
    if ("refused" in made) problems.push({ face, reason: `${source.file} as ${name(face)} ${made.refused}` });
    else fonts[face.key] = made.font;
  }
  return { fonts, problems };
}

// ---- eBill's catalogue ----

/** Every face of eBill's catalogue, by id (`geist/400`, `eb-garamond/400/italic`). */
export function catalogueIds(): string[] {
  return catalogueFaces().map(faceId);
}

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const PINS: Readonly<Record<string, string>> = (pins as { files: Record<string, string> }).files;

/** A file of google/fonts at the pinned commit, refused unless its SHA-256 is the one eBill recorded. */
async function pinned(file: string, fetcher: typeof fetch): Promise<Uint8Array> {
  const recorded = PINS[file];
  if (recorded === undefined) throw new Error(`${file}: eBill records no SHA-256 for it`);
  const response = await fetcher(`https://raw.githubusercontent.com/${file.split("/").map(encodeURIComponent).join("/")}`);
  if (!response.ok) throw new Error(`${file}: ${String(response.status)} from GitHub`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const hash = sha256(bytes);
  if (hash !== recorded) throw new Error(`${file}: its SHA-256 is ${hash}, not the ${recorded} eBill recorded: it was not written`);
  return bytes;
}

/** A catalogue face's file, licence and @font-face rule, as a design's fonts folder holds them. */
export interface CatalogueFiles {
  /** The face, by id. */
  id: string;
  /** Paths under the design folder, and their bytes. */
  files: Record<string, Uint8Array>;
  /** Its @font-face rule, naming its file from fonts/fonts.css. */
  css: string;
}

/** The files a design needs to draw the catalogue face `id`: fetched, checked against eBill's pins. */
export async function catalogueFace(id: string, fetcher: typeof fetch = fetch): Promise<CatalogueFiles> {
  const [familyId = "", weightText = "", italic] = id.split("/");
  const face = { family: familyId, weight: Number(weightText), italic: italic === "italic" };
  const family = catalogueFamily(face.family);
  const source = faceSource(face);
  if (!family || "refused" in source) throw new Error(`${id} is not a face of eBill's catalogue: "ebill app fonts" lists them`);
  const local = (file: string) => `${FONTS_FOLDER}/${family.id}/${file.slice(file.lastIndexOf("/") + 1)}`;
  const font = local(source.file);
  const licence = `${FONTS_FOLDER}/${family.id}/${source.licence.slice(source.licence.lastIndexOf("/") + 1)}`;
  const files = { [font]: await pinned(source.file, fetcher), [licence]: await pinned(source.licence, fetcher) };
  const weight = source.variable
    ? `${String(Math.min(...family.weights, ...(family.italics ?? [])))} ${String(Math.max(...family.weights, ...(family.italics ?? [])))}`
    : String(face.weight);
  const css = `@font-face {\n  font-family: "${family.name}";\n  src: url("${font.slice(FONTS_FOLDER.length + 1)}");\n  font-weight: ${weight};\n  font-style: ${face.italic ? "italic" : "normal"};\n}\n`;
  return { id, files, css };
}

/** Adds catalogue faces to a design folder: their files, and their rules in fonts/fonts.css (a rule already there is kept). */
export async function addCatalogueFaces(designDir: string, ids: readonly string[], fetcher: typeof fetch = fetch): Promise<string[]> {
  const cssPath = join(designDir, FONTS_CSS);
  let css: string;
  try {
    css = await readFile(cssPath, "utf8");
  } catch {
    css = "/* The design's fonts. Each file's licence is beside it. */\n";
  }
  const written: string[] = [];
  for (const id of ids) {
    const face = await catalogueFace(id, fetcher);
    for (const [path, bytes] of Object.entries(face.files)) {
      await mkdir(dirname(join(designDir, path)), { recursive: true });
      await writeFile(join(designDir, path), bytes);
      written.push(path);
    }
    if (!css.includes(face.css)) css += `\n${face.css}`;
  }
  await mkdir(dirname(cssPath), { recursive: true });
  await writeFile(cssPath, css);
  return [...new Set(written), FONTS_CSS];
}
