import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { APP_FILE, LISTING_FILE } from "./manifest.ts";
import { TEMPLATE_FORMAT_FILES, writeStarter } from "./template-format/init.ts";
import { TEMPLATE_FILE, TEMPLATE_FORMATS } from "./template.ts";

export const INIT_FILES = [APP_FILE, LISTING_FILE, "server.ts", "README.md"] as const;
/** A template app's in an early format: no server, and its template.json. */
export const TEMPLATE_INIT_FILES = [APP_FILE, LISTING_FILE, TEMPLATE_FILE, "README.md"] as const;

const TEMPLATES = new URL("../templates/", import.meta.url);
const TEMPLATE_APP_FILE = "template.ebill.app.toml";
/** The kinds of template `init --template` starts: an invoice's (and receipt's), a payslip's, a letter's (and agreement's). */
export const STARTER_KINDS = ["invoice", "payslip", "letter"] as const;
export type StarterKind = (typeof STARTER_KINDS)[number];
export type StarterFormat = (typeof TEMPLATE_FORMATS)[number];
/** The starter template.json of each kind, in templates/. Payslips and letters are format 2 only. */
const STARTER_FILES: Record<StarterKind, string> = { invoice: TEMPLATE_FILE, payslip: "template.payslip.json", letter: "template.letter.json" };
const HANDLE = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/;

export class InitConflictError extends Error {
  override readonly name = "InitConflictError";
  readonly existing: string[];

  constructor(existing: string[]) {
    super(`Not overwriting existing files: ${existing.join(", ")}`);
    this.existing = existing;
  }
}

/** A valid handle from a folder name, or `my-app` when nothing usable is left. */
export function handleFromName(name: string): string {
  const handle = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/, "");
  return HANDLE.test(handle) ? handle : "my-app";
}

function displayName(handle: string): string {
  return handle
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
    .slice(0, 40)
    .trim();
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export interface InitOptions {
  handle?: string;
  /**
   * A template app: in the template format, a starter design (design/) and the template.json it compiles to. With
   * `format` or `kind`, an early format's template.json instead (formats 1 and 2, removed before launch).
   */
  template?: boolean;
  /** An early format: 1 (the default for an invoice's) or 2 (BTPS 1.2; the only one for a payslip's or a letter's). */
  format?: number;
  /** An early format's kind: an invoice (and receipt, the default), a payslip, or a letter (and agreement). */
  kind?: string;
}

/** The format and kind a template starts as, or why it cannot: a payslip and a letter are format 2's, and only a template has either. */
function starterOf(options: InitOptions): { format: StarterFormat; kind: StarterKind } {
  const kind = options.kind ?? "invoice";
  if (!STARTER_KINDS.some((known) => known === kind)) throw new TypeError(`"${kind}" is not a kind of template: use ${STARTER_KINDS.join(", ")}.`);
  const format = options.format ?? (kind === "invoice" ? 1 : 2);
  if (!TEMPLATE_FORMATS.some((known) => known === format))
    throw new TypeError(`Format ${String(format)} is not one eBill draws: use ${TEMPLATE_FORMATS.join(" or ")}.`);
  if (options.template !== true && (options.format !== undefined || options.kind !== undefined))
    throw new TypeError("--format and --kind are for a template: add --template.");
  if (kind !== "invoice" && format !== 2) throw new TypeError(`A ${kind}'s template is format 2: it needs BTPS 1.2.`);
  return { format: format as StarterFormat, kind: kind as StarterKind };
}

/** Write the starter files into `dir`. Writes nothing if any of them already exists. */
export async function initApp(dir: string, options: InitOptions = {}): Promise<{ dir: string; files: string[] }> {
  const target = resolve(dir);
  const handle = options.handle ?? handleFromName(basename(target));
  if (!HANDLE.test(handle)) throw new TypeError(`"${handle}" is not a valid handle: use 3 to 50 lowercase letters, digits or hyphens.`);

  const starter = starterOf(options);
  const templateFormat = options.template === true && options.format === undefined && options.kind === undefined;
  const files: readonly string[] = templateFormat
    ? [APP_FILE, LISTING_FILE, ...TEMPLATE_FORMAT_FILES]
    : options.template === true
      ? TEMPLATE_INIT_FILES
      : INIT_FILES;
  const existing: string[] = [];
  for (const file of files) if (await exists(join(target, file))) existing.push(file);
  if (existing.length > 0) throw new InitConflictError(existing);

  await mkdir(target, { recursive: true });
  const values: Record<string, string> = {
    handle,
    name: displayName(handle),
    kind: options.template === true ? "template" : "integration",
  };
  if (templateFormat) {
    for (const file of [APP_FILE, LISTING_FILE]) {
      const template = await readFile(new URL(file === APP_FILE ? TEMPLATE_APP_FILE : file, TEMPLATES), "utf8");
      await writeFile(
        join(target, file),
        template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => values[key] ?? match),
        { flag: "wx" },
      );
    }
    await writeStarter(target, values);
    return { dir: target, files: [...files] };
  }
  for (const file of files) {
    // A template's manifest asks for nothing (template.ebill.app.toml); an integration's starts with an example of each.
    // A template's template.json is the starter of its kind (templates/template.<kind>.json).
    const source = options.template === true && file === APP_FILE ? TEMPLATE_APP_FILE : file === TEMPLATE_FILE ? STARTER_FILES[starter.kind] : file;
    const template = await readFile(new URL(source, TEMPLATES), "utf8");
    // The invoice starter is written in format 1; format 2's is the same word for word but for its number.
    const text = file === TEMPLATE_FILE && starter.kind === "invoice" ? template.replace('"format": 1,', `"format": ${String(starter.format)},`) : template;
    const content = text.replace(/\{\{(\w+)\}\}/g, (match, key: string) => values[key] ?? match);
    await writeFile(join(target, file), content, { flag: "wx" });
  }
  return { dir: target, files: [...files] };
}
