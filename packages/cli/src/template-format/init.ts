// `ebill app init --template`: a template in the template format. A starter design in plain HTML and CSS written with
// the sample invoice's values, eBill's fonts beside it, and the template.json it compiles to, so the new folder passes
// `ebill app validate` before anything is changed.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { CATALOGUE, FONTS_DIR, fontFaceCssFor } from "./fonts.ts";

const STARTER = new URL("../../templates/template-format/", import.meta.url);

/** The files the starter writes, beside ebill.app.toml and listing.toml: from the starter folder, by where they go. */
export const STARTER_FILES: Record<string, string> = {
  "README.md": "README.md",
  "template.json": "template.json",
  ".gitignore": "gitignore",
  "design/invoice.html": "design/invoice.html",
  "design/template.css": "design/template.css",
  "design/template.toml": "design/template.toml",
  "design/sample-logo.svg": "design/sample-logo.svg",
  "design/sample-signature.svg": "design/sample-signature.svg",
};

/** The catalogue's fonts, as the design folder holds them: each family's file and licence, and fonts.css naming them. */
export const FONT_FILES = [
  ...CATALOGUE.flatMap((family) => [`design/fonts/${family.file}`, `design/fonts/${dirname(family.file)}/OFL.txt`]),
  "design/fonts/fonts.css",
];

/** Every file `writeStarter` writes. */
export const TEMPLATE_FORMAT_FILES = [...Object.keys(STARTER_FILES), ...FONT_FILES];

/** Writes the starter into `target` (which holds none of its files), filling `{{key}}` from `values`. */
export async function writeStarter(target: string, values: Record<string, string>): Promise<void> {
  const put = async (path: string, content: string | Buffer): Promise<void> => {
    await mkdir(dirname(join(target, path)), { recursive: true });
    await writeFile(join(target, path), content, { flag: "wx" });
  };
  for (const [to, from] of Object.entries(STARTER_FILES)) {
    const text = await readFile(new URL(from, STARTER), "utf8");
    await put(
      to,
      text.replace(/\{\{(\w+)\}\}/g, (match, key: string) => values[key] ?? match),
    );
  }
  for (const family of CATALOGUE) {
    await put(`design/fonts/${family.file}`, await readFile(new URL(family.file, FONTS_DIR)));
    await put(`design/fonts/${dirname(family.file)}/OFL.txt`, await readFile(new URL(`${dirname(family.file)}/OFL.txt`, FONTS_DIR)));
  }
  await put(
    "design/fonts/fonts.css",
    `/* eBill's font catalogue, bundled: nothing is fetched. Each family is under the SIL Open Font License beside it. */\n${fontFaceCssFor("")}`,
  );
}
