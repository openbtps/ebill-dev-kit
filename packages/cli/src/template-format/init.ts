// `ebill app init --template`: a template in the template format. A starter design in plain HTML and CSS written with
// eBill's sample invoice, the sample's logo beside it, two faces of eBill's font catalogue (fonts/, under their
// licence), and the template.json it compiles to, so the new folder passes `ebill app validate` before anything is
// changed.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { sampleImages } from "./sample-images.ts";

const STARTER = new URL("../../templates/template-format/", import.meta.url);
/** The starter's fonts, bundled with the CLI: what `design/fonts/` holds. */
export const FONTS_DIR = new URL("../../fonts/", import.meta.url);

/** The files the starter writes, beside ebill.app.toml and listing.toml: from the starter folder, by where they go. */
export const STARTER_FILES: Record<string, string> = {
  "README.md": "README.md",
  "template.json": "template.json",
  ".gitignore": "gitignore",
  "design/invoice.html": "design/invoice.html",
  "design/template.css": "design/template.css",
  "design/template.toml": "design/template.toml",
};

async function filesIn(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => (entry.isDirectory() ? filesIn(join(dir, entry.name)) : [join(dir, entry.name)])));
  return nested.flat();
}

/** The starter's fonts, as the design folder holds them. */
export const FONT_FILES = (await filesIn(fileURLToPath(FONTS_DIR)))
  .map((file) => relative(fileURLToPath(FONTS_DIR), file).split("\\").join("/"))
  .filter((file) => file !== "README.md")
  .sort()
  .map((file) => `design/fonts/${file}`);

/** Every file `writeStarter` writes. */
export const TEMPLATE_FORMAT_FILES = [...Object.keys(STARTER_FILES), ...Object.keys(sampleImages()).map((file) => `design/${file}`), ...FONT_FILES];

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
  for (const [file, bytes] of Object.entries(sampleImages())) await put(`design/${file}`, bytes);
  for (const file of FONT_FILES) await put(file, await readFile(new URL(file.slice("design/fonts/".length), FONTS_DIR)));
}
