// How each colour a business may change is used, and whether text it touches reads well. A business's colour is used
// exactly as picked; this only says when it would make text hard to read, so the settings page can warn ("Too light for
// text. It's used exactly as you picked it."). It never refuses or changes one. The check at Send is the receiver's own
// (the engine's self-check), on the real document; this is the page's warning, read from the template: text in a colour
// against the page, and the designer's `readableOn:<role>` text on a colour.
import { editableColours } from "./customise.ts";
import { contrast, rgbaOf, type Rgb } from "./engine/colour.ts";
import type { Template } from "./schema.ts";

/** Where a colour is used: as text, behind things, or as lines (borders, rules, strokes). */
export type ColourUse = "text" | "background" | "lines";

/** What a colour, as it now is, does to text: reads well; too light or too dark as text on the page; text on it hard to read. */
export type Reading = "reads-well" | "too-light" | "too-dark" | "text-on-it-hard";

export interface ColourNote {
  role: string;
  uses: ColourUse[];
  /** Whether it is the page's own background. */
  page: boolean;
  reading: Reading;
  /** The text eBill draws on it where the designer said `readableOn`: "white", "light" or "dark"; null where none is. */
  textOn: "white" | "light" | "dark" | null;
  /** Whether the page its text is set on is light (dark text reads on it), as against dark. */
  onLightPage: boolean;
}

/** WCAG's contrast for normal text: eBill's own rule for a fact, and the warning's. */
const READABLE = 4.5;

const PAINT_KEYS = new Set(["fill", "stroke", "colour", "stripes", "background", "headerFill"]);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

interface Found {
  uses: Map<string, Set<ColourUse>>;
  textOn: Set<string>;
}

function note(found: Found, role: string, use: ColourUse): void {
  const uses = found.uses.get(role) ?? new Set<ColourUse>();
  uses.add(use);
  found.uses.set(role, uses);
}

/** The roles a paint names: a role itself, or a gradient's stops' roles. */
function rolesIn(paint: unknown): string[] {
  if (typeof paint === "string") return paint.startsWith("#") || paint.startsWith("readableOn:") ? [] : [paint];
  if (!isRecord(paint)) return [];
  const gradient = isRecord(paint.linear) ? paint.linear : isRecord(paint.radial) ? paint.radial : undefined;
  const stops = Array.isArray(gradient?.stops) ? gradient.stops : [];
  return stops.flatMap((stop) => (Array.isArray(stop) ? rolesIn(stop[1]) : []));
}

/** One paint key's use, as check-refs.ts reads the same keys: a border's or rule's colour is a line, any other colour text. */
function usesOf(found: Found, key: string, value: unknown, holder: Record<string, unknown>): void {
  if (key === "colour" && typeof value === "string" && value.startsWith("readableOn:")) {
    found.textOn.add(value.slice("readableOn:".length));
    return;
  }
  const lined = key === "stroke" || (key === "colour" && typeof holder.width === "number");
  const use: ColourUse = lined ? "lines" : key === "colour" ? "text" : "background";
  for (const role of rolesIn(value)) note(found, role, use);
}

function walk(value: unknown, found: Found, depth = 0): void {
  if (depth > 200) return;
  if (Array.isArray(value)) {
    for (const item of value) walk(item, found, depth + 1);
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, inner] of Object.entries(value)) {
    if (PAINT_KEYS.has(key) && !(value.type === "repeat" && key === "fill")) usesOf(found, key, inner, value);
    else walk(inner, found, depth + 1);
  }
}

const rgb = (hex: string): Rgb => {
  const [r, g, b] = rgbaOf(hex);
  return [r, g, b];
};

const brightness = ([r, g, b]: Rgb): number => contrast([r, g, b], [0, 0, 0]);
/** Whether dark text reads better on it than light: a light page, where text too faint is too light. */
const isLight = (colour: Rgb): boolean => brightness(colour) > contrast(colour, [255, 255, 255]);

/** Where the template's colours are used: its tables, its layouts and its page; text is in the text colour unless it says. */
function found(template: Template): Found {
  const { styles, components, art } = template.theme;
  const result: Found = { uses: new Map(), textOn: new Set() };
  walk([styles, components ?? {}, art ?? {}, template.layouts ?? {}, template.page], result);
  note(result, "text", "text");
  return result;
}

/** A colour's hex in `template`, a role or a hex colour itself. */
function hexOf(template: Template, colour: string): string {
  if (colour.startsWith("#")) return colour.slice(0, 7);
  const entry = template.theme.colours[colour];
  return entry === undefined ? "#000000" : typeof entry === "string" ? entry : entry.value;
}

/** The page's own colour: its background when that is one colour, else the "page" colour. */
const pageOf = (template: Template): string =>
  typeof template.page.background === "string" ? hexOf(template, template.page.background) : hexOf(template, "page");

/** The designer's `readableOn` text on `hex`: of the text and page colours, the one that reads better, as the engine picks it. */
function textOnOf(template: Template, hex: string): string {
  const on = rgb(hex);
  const choices = [hexOf(template, "text"), hexOf(template, "page")];
  return choices.reduce((best, choice) => (contrast(rgb(choice), on) > contrast(rgb(best), on) ? choice : best));
}

const shadeOf = (hex: string): "white" | "light" | "dark" => (hex === "#ffffff" ? "white" : isLight(rgb(hex)) ? "light" : "dark");

/** Each editable colour of `template` (with the business's colours already in it), how it is used, and how text reads with it. */
export function colourNotes(template: Template): ColourNote[] {
  const { uses, textOn } = found(template);
  const page = pageOf(template);
  const pageRoles = new Set(["page", ...(typeof template.page.background === "string" ? [template.page.background] : [])]);
  return editableColours(template).map(({ role }) => {
    const hex = hexOf(template, role);
    const used = uses.get(role) ?? new Set<ColourUse>();
    const isPage = pageRoles.has(role);
    const onIt = textOn.has(role) ? textOnOf(template, hex) : null;
    let reading: Reading = "reads-well";
    if (used.has("text") && !isPage && contrast(rgb(hex), rgb(page)) < READABLE) reading = isLight(rgb(page)) ? "too-light" : "too-dark";
    else if (onIt !== null && contrast(rgb(onIt), rgb(hex)) < READABLE) reading = "text-on-it-hard";
    else if (isPage && contrast(rgb(hexOf(template, "text")), rgb(hex)) < READABLE) reading = "text-on-it-hard";
    return { role, uses: [...used].sort(), page: isPage, reading, textOn: onIt === null ? null : shadeOf(onIt), onLightPage: isLight(rgb(page)) };
  });
}
