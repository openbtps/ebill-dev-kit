// A template project: the developer's design (design/<kind>.html, its CSS, design/template.toml) beside the app's files.
// Only template.json, which `ebill app compile` writes from the design, is pushed; the design never leaves the machine.
import { access, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import type { Browser } from "playwright-core";
import { parse } from "smol-toml";
import { TEMPLATE_FILE } from "../template.ts";
import { KINDS, LIMITS, PAGE_SIZES, type Kind } from "@ebilladdress/templates";
import { capture, loadDesign, newPage, openBrowser, serveFolder } from "./browser.ts";
import type { CapturedFontFace } from "./capture.ts";
import { compileDesigns, type Compiled, type DesignConfig, type KindInput } from "./compile.ts";
import { templateFonts } from "./fonts.ts";
import { fullSample } from "./sample-data.ts";

export const DESIGN_DIR = "design";
export const DESIGN_CONFIG = "template.toml";

export interface Design {
  dir: string;
  kinds: { kind: Kind; file: string }[];
  config: DesignConfig;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export class DesignError extends Error {
  override readonly name = "DesignError";
}

/** The design in `dir`'s design/ folder: which kinds it draws, and its template.toml. */
export async function readDesign(dir: string): Promise<Design> {
  const folder = join(dir, DESIGN_DIR);
  const kinds: Design["kinds"] = [];
  for (const kind of KINDS) {
    const file = join(folder, `${kind}.html`);
    if (await exists(file)) kinds.push({ kind, file });
  }
  if (kinds.length === 0)
    throw new DesignError(
      `No design in ${join(relative(process.cwd(), dir) || ".", DESIGN_DIR)}: add ${KINDS.map((kind) => `${kind}.html`).join(", ")} (any of them). "ebill app init --template" writes a starter.`,
    );
  const config: DesignConfig = { size: "a4", editable: {}, fontSets: {} };
  const configFile = join(folder, DESIGN_CONFIG);
  if (await exists(configFile)) {
    let raw: unknown;
    try {
      raw = parse(await readFile(configFile, "utf8"));
    } catch (error) {
      throw new DesignError(`${DESIGN_DIR}/${DESIGN_CONFIG} cannot be read: ${error instanceof Error ? error.message : String(error)}`);
    }
    const table = raw as { size?: unknown; colours?: Record<string, { label?: unknown; editable?: unknown }>; fontSets?: unknown };
    if (table.size !== undefined) {
      if (table.size !== "a4" && table.size !== "letter") throw new DesignError(`${DESIGN_DIR}/${DESIGN_CONFIG}: size must be "a4" or "letter"`);
      config.size = table.size;
    }
    for (const [role, colour] of Object.entries(table.colours ?? {})) {
      if (!/^[a-z][a-zA-Z0-9]{0,31}$/.test(role))
        throw new DesignError(`${DESIGN_DIR}/${DESIGN_CONFIG}: "${role}" is not a colour's role name (letters and digits, starting lowercase)`);
      if (colour.editable === false) continue;
      if (colour.label !== undefined && (typeof colour.label !== "string" || colour.label.length > 40))
        throw new DesignError(`${DESIGN_DIR}/${DESIGN_CONFIG}: colours.${role}.label must be text of at most 40 characters`);
      config.editable[role] = typeof colour.label === "string" ? { label: colour.label } : {};
    }
    config.fontSets = fontSetsOf(table.fontSets);
  }
  return { dir, kinds, config };
}

const isTable = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * template.toml's font sets: other fonts a business may choose for the template, at most LIMITS.fontSets. Each has a
 * label (what the business chooses it by), an optional line saying what it is, and `families`: a family the design
 * draws in, and the family the set draws it in instead, at the same weights and styles. Each family is one the design's
 * @font-face rules name, so the template can carry it.
 */
function fontSetsOf(raw: unknown): DesignConfig["fontSets"] {
  const at = `${DESIGN_DIR}/${DESIGN_CONFIG}`;
  if (raw === undefined) return {};
  if (!isTable(raw)) throw new DesignError(`${at}: fontSets must be a table of font sets, each [fontSets.<name>]`);
  const names = Object.keys(raw);
  if (names.length > LIMITS.fontSets) throw new DesignError(`${at}: ${String(names.length)} font sets; a template offers at most ${String(LIMITS.fontSets)}`);
  const sets: DesignConfig["fontSets"] = {};
  for (const [name, set] of Object.entries(raw)) {
    if (!/^[a-z][a-zA-Z0-9]{0,31}$/.test(name)) throw new DesignError(`${at}: "${name}" is not a font set's name (letters and digits, starting lowercase)`);
    if (!isTable(set)) throw new DesignError(`${at}: fontSets.${name} must be a table with label and families`);
    const { label, about, families } = set;
    if (typeof label !== "string" || label.trim() === "" || label.length > LIMITS.label)
      throw new DesignError(`${at}: fontSets.${name}.label must be text of 1 to ${String(LIMITS.label)} characters: the business chooses the set by it`);
    if (about !== undefined && (typeof about !== "string" || about.trim() === "" || about.length > LIMITS.label))
      throw new DesignError(`${at}: fontSets.${name}.about must be text of 1 to ${String(LIMITS.label)} characters`);
    if (!isTable(families) || Object.keys(families).length === 0)
      throw new DesignError(`${at}: fontSets.${name}.families must name at least one family to swap, as { "Design family" = "Set's family" }`);
    const swaps: Record<string, string> = {};
    for (const [from, to] of Object.entries(families)) {
      if (typeof to !== "string" || to.trim() === "") throw new DesignError(`${at}: fontSets.${name}.families."${from}" must be a font family's name`);
      swaps[from] = to.trim();
    }
    sets[name] = { label, ...(about !== undefined && { about }), families: swaps };
  }
  return sets;
}

/** Each kind's design read in `browser` with its full sample. */
/**
 * How the browser draws the page, changed: a pixel density and CSS that changes how text is rendered and measured
 * (kerning, hinting). The compiled JSON never depends on either, and the tests hold it to that.
 */
export interface Rendering {
  deviceScaleFactor?: number;
  css?: string;
}

export async function captureDesign(design: Design, browser: Browser, rendering: Rendering = {}): Promise<{ inputs: KindInput[]; served: string }> {
  const size = PAGE_SIZES[design.config.size];
  const inputs: KindInput[] = [];
  const served = await serveFolder(join(design.dir, DESIGN_DIR));
  try {
    for (const { kind } of design.kinds) {
      const loaded = await newPage(browser, size.width, size.height, served.url, rendering.deviceScaleFactor);
      try {
        await loadDesign(loaded, `${served.url}${kind}.html`, rendering.css);
        inputs.push({ kind, capture: await capture(loaded.page), sample: fullSample(kind), refused: loaded.refused });
      } finally {
        await loaded.page.close();
      }
    }
  } finally {
    await served.close();
  }
  return { inputs, served: served.url };
}

/** The design in `dir` compiled, in a browser of its own unless one is given. */
export async function compileProject(
  dir: string,
  options: { browser?: Browser; env?: Record<string, string | undefined>; rendering?: Rendering } = {},
): Promise<Compiled & { design: Design }> {
  const design = await readDesign(dir);
  const browser = options.browser ?? (await openBrowser(options.env));
  try {
    const { inputs, served } = await captureDesign(design, browser, options.rendering);
    const compiled = compileDesigns(inputs, design.config);
    // The fonts the template carries, made from the design's own font files.
    const fontFaces: CapturedFontFace[] = inputs.flatMap((input) => input.capture.fontFaces);
    const { fonts, problems } = await templateFonts(compiled.faces, fontFaces, served, join(design.dir, DESIGN_DIR));
    for (const { face, reason } of problems) compiled.problems.push({ kind: face.kind, selector: face.selector, property: "font-family", reason });
    if (Object.keys(fonts).length > 0) compiled.template.fonts = fonts;
    return { ...compiled, design };
  } finally {
    if (!options.browser) await browser.close();
  }
}

/** Writes the compiled template beside the app's files, as `ebill app deploy` pushes it. */
export async function writeTemplate(dir: string, compiled: Compiled): Promise<string> {
  const path = join(dir, TEMPLATE_FILE);
  await writeFile(path, `${JSON.stringify(compiled.template, null, 2)}\n`);
  return path;
}

/** Problems, by design file, each with its element, its CSS and why. */
export function formatProblems(compiled: Compiled): string {
  const byKind = new Map<Kind, Compiled["problems"]>();
  for (const problem of compiled.problems) byKind.set(problem.kind, [...(byKind.get(problem.kind) ?? []), problem]);
  return [...byKind.entries()]
    .map(
      ([kind, problems]) =>
        `${DESIGN_DIR}/${kind}.html\n${problems
          .map((problem) => {
            const css = problem.property ? `  (${problem.property}${problem.rule ? `, set by ${problem.rule}` : ""})` : "";
            return `  ${problem.selector}${css}\n    ${problem.reason}\n`;
          })
          .join("")}`,
    )
    .join("\n");
}
