// Compiling a template for one document straight into its BoundView: build the layout tree, measure and lay out the
// flow, know the page's height, stretch what runs full height, place the placed nodes, write the BoundView in the safe
// order, and check it as the receiver will and by eBill's stricter rules. The same code runs in the browser (Compose
// and Send) and in Node (the push job and the dev kit); nothing here reads a file or the network. Every kind, over as
// many pages as it takes (pages.ts).
import type { BTPBoundView } from "@btps/sdk/boundview";
import { COMPILED, LIMITS } from "../limits.ts";
import type { Template } from "../schema.ts";
import type { Box } from "./boxes.ts";
import { buildNode } from "./build.ts";
import type { BuildContext } from "./context.ts";
import { emitBox, ordered, type Emitted, type Layers } from "./emit.ts";
import type { CompileFailure } from "./failures.ts";
import { subsetFonts } from "./glyphs.ts";
import { merged } from "./merge.ts";
import { round2 } from "./numbers.ts";
import { layOut, type Laid } from "./pages.ts";
import { bytesWithoutImages, selfCheck } from "./self-check.ts";
import { Theme } from "./theme.ts";
import type { CompileInput } from "./values.ts";

export interface CompileStats {
  elements: number;
  textElements: number;
  pathCharacters: number;
  /** The BoundView as JSON, and without its images (the logo). */
  bytes: number;
  bytesWithoutLogo: number;
  /** Each font's glyphs and kerning pairs, and its share of the bytes. */
  fonts: Record<string, { glyphs: number; kerning: number; bytes: number }>;
}

export type CompileResult =
  | { ok: true; view: BTPBoundView; stats: CompileStats }
  | { ok: false; failures: CompileFailure[]; view?: BTPBoundView | undefined; stats?: CompileStats | undefined };

/** Step 6: the elements in the safe order, decoration joined where it can be. */
function emitAll(laid: Laid, theme: Theme, template: Template): { emitted: Emitted[]; background?: string | undefined } {
  const layers: Layers = { decoration: [], facts: [], signature: [] };
  const paint = template.page.background;
  const solid = typeof paint === "string" ? theme.colour(paint) : undefined;
  // A gradient is drawn on each page, as each page is printed.
  const backdrop: Emitted[] =
    paint !== undefined && typeof paint !== "string"
      ? laid.pages.map((page) => ({
          element: { type: "rect" as const, x: 0, y: round2(page.y), width: round2(page.w), height: round2(page.h), fill: theme.paint(paint, page) },
          origin: "page.background",
        }))
      : [];
  for (const piece of laid.art) emitBox(piece, theme, layers);
  for (const root of laid.roots) emitBox(root, theme, layers);
  return { emitted: ordered(backdrop, { ...layers, decoration: merged(layers.decoration) }), background: solid };
}

/** `value`'s size as JSON, in bytes, as BoundView counts it. */
export const jsonBytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

function statsOf(view: BTPBoundView): CompileStats {
  const encode = jsonBytes;
  return {
    elements: view.elements.length,
    textElements: view.elements.filter((element) => element.type === "text" || element.type === "label").length,
    pathCharacters: view.elements.reduce((sum, element) => sum + (element.type === "path" ? element.d.length : 0), 0),
    bytes: encode(view),
    bytesWithoutLogo: bytesWithoutImages(view),
    fonts: Object.fromEntries(
      Object.entries(view.fonts ?? {}).map(([key, font]) => [
        key,
        { glyphs: Object.keys(font.glyphs ?? {}).length, kerning: Object.keys(font.kerning ?? {}).length, bytes: encode(font) },
      ]),
    ),
  };
}

/** Glyphs a document needs that a face's table does not have, named by the node that draws them. */
function missingGlyphs(root: Box): CompileFailure[] {
  const failures: CompileFailure[] = [];
  const walk = (box: Box) => {
    const styles = box.kind === "text" ? (box.styled?.styles ?? [box]) : [];
    for (const { type, set } of styles) {
      if (set.missing.size === 0) continue;
      const chars = [...set.missing].map((char) => `"${char}"`).join(", ");
      failures.push({ check: "fonts", node: box.origin, reason: `the face "${type.face}" has no glyph for ${chars}` });
    }
    if (box.kind === "frame") [...box.children, ...box.placed].forEach(walk);
    if (box.kind === "repeat") box.copies.forEach(walk);
  };
  walk(root);
  return failures;
}

/** The images the elements draw, by their keys: the business's logo, and the template's own (`art-<name>`). */
function imagesOf(emitted: readonly Emitted[], template: Template, input: CompileInput): { carried: NonNullable<BTPBoundView["images"]>; pixels: number } {
  const carried: NonNullable<BTPBoundView["images"]> = {};
  for (const { element } of emitted) {
    if (element.type !== "image" || Object.hasOwn(carried, element.image)) continue;
    const image = element.image === "logo" ? input.logo : template.images?.[element.image.slice("art-".length)];
    if (image) carried[element.image] = { width: image.width, height: image.height, encoding: image.encoding, data: image.data };
  }
  return { carried, pixels: Object.values(carried).reduce((total, image) => total + image.width * image.height, 0) };
}

/** What steps 1 to 6 made: the BoundView and where each element comes from, or why it could not be made. */
export interface Compiled {
  view?: BTPBoundView | undefined;
  emitted: Emitted[];
  failures: CompileFailure[];
}

const refused = (check: CompileFailure["check"], node: string, reason: string): Compiled => ({ emitted: [], failures: [{ check, node, reason }] });

/** Steps 1 to 6 alone: the BoundView of `input` drawn by `template`, not yet checked. */
export function compileView(template: Template, input: CompileInput): Compiled {
  const node = `layouts.${input.kind}`;
  const layout = template.layouts?.[input.kind];
  // A template covers only the kinds its developer designed: eBill fills no other kind with a default.
  if (!layout) return refused("layout", node, `this template does not cover ${input.kind}s`);
  const theme = new Theme(template);
  const ctx: BuildContext = { template, theme, input, failures: [], fonts: new Map(), numbered: [] };
  const root = buildNode(layout, ["layouts", input.kind], ctx);
  if (!root) return refused("layout", node, "the layout draws nothing for this document");
  const laid = layOut(template, root, ctx);
  if ("check" in laid) return { emitted: [], failures: [...ctx.failures, laid] };
  ctx.failures.push(...laid.roots.flatMap(missingGlyphs), ...laid.art.flatMap(missingGlyphs));
  const { emitted, background } = emitAll(laid, theme, template);
  const tables = new Map([...ctx.fonts.values()].map(({ key, font }) => [key, font]));
  const images = imagesOf(emitted, template, input);
  if (images.pixels > LIMITS.imagePixels)
    ctx.failures.push({
      check: "images",
      node: "images",
      reason: `the images hold ${String(images.pixels)} pixels, the logo among them; a BoundView's hold at most ${String(LIMITS.imagePixels)}`,
    });
  const breaks = laid.pages.slice(1).map((page) => round2(page.y));
  const view: BTPBoundView = {
    format: 1,
    page: { width: round2(laid.page.w), height: round2(laid.page.h), ...(background ? { background } : {}), ...(breaks.length > 0 ? { breaks } : {}) },
    fonts: subsetFonts(emitted, tables),
    ...(Object.keys(images.carried).length > 0 ? { images: images.carried } : {}),
    elements: emitted.map(({ element }) => element),
  };
  return { view, emitted, failures: [...once(ctx.failures), ...tooLong(view)] };
}

/** Each failure once: a page region or page art drawn on several pages fails the same way on each. */
const once = (failures: readonly CompileFailure[]) => [...new Map(failures.map((failure) => [JSON.stringify(failure), failure])).values()];

/** BoundView's own budgets a long document runs out of: its elements, its text, its paths and its size. */
function tooLong(view: BTPBoundView): CompileFailure[] {
  const stats = {
    elements: view.elements.length,
    textElements: view.elements.filter((element) => element.type === "text" || element.type === "label").length,
    pathCharacters: view.elements.reduce((sum, element) => sum + (element.type === "path" ? element.d.length : 0), 0),
    bytes: jsonBytes(view),
  };
  const over = [
    stats.elements > COMPILED.elements && `${String(stats.elements)} elements (at most ${String(COMPILED.elements)})`,
    stats.textElements > COMPILED.textElements && `${String(stats.textElements)} pieces of text (at most ${String(COMPILED.textElements)})`,
    stats.pathCharacters > COMPILED.pathCharacters && `${String(stats.pathCharacters)} characters of paths (at most ${String(COMPILED.pathCharacters)})`,
    stats.bytes > COMPILED.bytes && `${String(stats.bytes)} bytes of JSON (at most ${String(COMPILED.bytes)})`,
  ].filter((part) => part !== false);
  return over.length === 0 ? [] : [{ check: "too-long", node: "(the BoundView)", reason: `it draws ${over.join(", ")}: it is too long for a BoundView` }];
}

/**
 * The BoundView of `input` drawn by `template`: compiled, then checked by the receiver's checks and eBill's own.
 */
export function compileTemplate(template: Template, input: CompileInput): CompileResult {
  const { view, emitted, failures } = compileView(template, input);
  if (!view) return { ok: false, failures };
  // Too long for a BoundView: the caller sends the document without one, and says why. The receiver's checks would only
  // repeat it.
  if (failures.some((failure) => failure.check === "too-long")) return { ok: false, failures, view, stats: statsOf(view) };
  const all = [...failures, ...selfCheck(input.document, view, emitted)];
  const stats = statsOf(view);
  return all.length === 0 ? { ok: true, view, stats } : { ok: false, failures: all, view, stats };
}
