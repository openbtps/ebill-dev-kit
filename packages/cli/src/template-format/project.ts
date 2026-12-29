// A template project: the developer's design (design/<kind>.html, its CSS, design/template.toml) beside the app's files.
// Only template.json, which `ebill app compile` writes from the design, is pushed; the design never leaves the machine.
import { access, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import type { Browser } from "playwright-core";
import { parse } from "smol-toml";
import { TEMPLATE_FILE } from "../template-parts.ts";
import { KINDS, PAGE_SIZES, type Kind } from "@ebilladdress/templates";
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
  const config: DesignConfig = { size: "a4", editable: {} };
  const configFile = join(folder, DESIGN_CONFIG);
  if (await exists(configFile)) {
    let raw: unknown;
    try {
      raw = parse(await readFile(configFile, "utf8"));
    } catch (error) {
      throw new DesignError(`${DESIGN_DIR}/${DESIGN_CONFIG} cannot be read: ${error instanceof Error ? error.message : String(error)}`);
    }
    const table = raw as { size?: unknown; colours?: Record<string, { label?: unknown; editable?: unknown }> };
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
  }
  return { dir, kinds, config };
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
