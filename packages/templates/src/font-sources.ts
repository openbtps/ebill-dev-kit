// Where each catalogue face's outlines come from (slice 2): its font file and licence on GitHub, at a pinned commit, as
// `owner/repository/commit/path` (raw.githubusercontent.com serves each). Only the font tool (`scripts/build-fonts.mts`)
// fetches them, and checks each against the SHA-256 recorded in `scripts/font-pins.json`; nothing at run time does.
import { FONT_SOURCE_COMMIT, catalogueFamily, faceId, type CatalogueFamily, type Face } from "./fonts.ts";

/** A static font file's name for each weight, as google/fonts names them. */
const WEIGHT_NAMES: Record<number, string> = {
  100: "Thin",
  200: "ExtraLight",
  300: "Light",
  400: "Regular",
  500: "Medium",
  600: "SemiBold",
  700: "Bold",
  800: "ExtraBold",
  900: "Black",
};

export interface FaceSource {
  /** The font file: `google/fonts/<commit>/ofl/lato/Lato-Bold.ttf`. */
  file: string;
  /** Whether the file is a variable font, read at the face's weight, or a static font of that one weight. */
  variable: boolean;
  licence: string;
}

const atCommit = (path: string) => `google/fonts/${FONT_SOURCE_COMMIT}/${path}`;

function fileOf(family: CatalogueFamily, face: Face): string {
  if (family.source.includes("*")) {
    const name = WEIGHT_NAMES[face.weight] ?? "";
    const style = face.italic ? (face.weight === 400 ? "Italic" : `${name}Italic`) : name;
    return family.source.replace("*", style);
  }
  return face.italic ? family.source.replace("[", "-Italic[") : family.source;
}

/** The licence file of `family`: its own when named, else the OFL beside its fonts. */
export function licenceOf(family: CatalogueFamily): string {
  return family.licence ?? atCommit(`${family.source.slice(0, family.source.lastIndexOf("/"))}/OFL.txt`);
}

/** Where `face`'s outlines come from, or why the catalogue holds no such face. */
export function faceSource(face: Face): FaceSource | { refused: string } {
  const family = catalogueFamily(face.family);
  if (!family) return { refused: `${faceId(face)}: no family "${face.family}" in the catalogue` };
  const weights = face.italic ? (family.italics ?? []) : family.weights;
  if (!weights.includes(face.weight))
    return { refused: `${faceId(face)}: ${family.name} has no ${face.italic ? "italic " : ""}${String(face.weight)} in the catalogue` };
  return { file: atCommit(fileOf(family, face)), variable: !family.source.includes("*"), licence: licenceOf(family) };
}
