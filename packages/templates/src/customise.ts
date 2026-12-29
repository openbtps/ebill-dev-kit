// A business's own choices for a template: a colour for each colour the designer made editable, and one of the
// designer's font sets. Kept by role name and by the set's name, so a new version of the template keeps them: a choice
// for a role the version no longer lets be changed, or a set it no longer has, is left out here, and kept for a later
// version that has it again. A colour is used exactly as picked: eBill never deepens, lightens or swaps one. Pure, and
// with no schema of its own, so a page can take it without the engine.
import type { FontSet, Template } from "./schema.ts";

const SOLID_HEX = /^#[0-9a-f]{6}$/;

/** What an organisation chose for one template: a colour by role, and a font set by name (null: the designer's own faces). */
export interface Choice {
  colours: Readonly<Record<string, string>>;
  fontSet: string | null;
}

export const NO_CHOICE: Choice = { colours: {}, fontSet: null };

/** A colour the business may change: its role, the name the designer gave it, and the designer's own value. */
export interface EditableColour {
  role: string;
  label: string | undefined;
  value: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The colours the designer made editable, in the theme's order. */
export function editableColours(template: Template): EditableColour[] {
  return Object.entries(template.theme.colours).flatMap(([role, entry]) =>
    typeof entry !== "string" && entry.editable === true ? [{ role, label: entry.label, value: entry.value }] : [],
  );
}

/** The designer's font sets, by name, in the theme's order. */
export const fontSetsOf = (template: Template): [string, FontSet][] => Object.entries(template.theme.fontSets ?? {});

/** `#RRGGBB` or `#rrggbb` as eBill keeps a colour: in lower case; undefined for anything else. */
export function colourOf(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const lower = value.trim().toLowerCase();
  return SOLID_HEX.test(lower) ? lower : undefined;
}

/** `raw` (what was kept, or sent) as a choice this template can take: only its editable roles, and a set it has. */
export function choiceFor(template: Template, raw: unknown): Choice {
  if (!isRecord(raw)) return NO_CHOICE;
  const editable = new Set(editableColours(template).map((colour) => colour.role));
  const given = isRecord(raw.colours) ? raw.colours : {};
  const colours = Object.fromEntries(
    Object.entries(given).flatMap(([role, value]) => {
      const colour = colourOf(value);
      return editable.has(role) && colour !== undefined ? [[role, colour]] : [];
    }),
  );
  const fontSet = typeof raw.fontSet === "string" && Object.hasOwn(template.theme.fontSets ?? {}, raw.fontSet) ? raw.fontSet : null;
  return { colours, fontSet };
}

/** `template` with `choice` in it: each chosen colour exactly as picked, and the chosen set's faces laid over the theme's. */
export function customised(template: Template, choice: Choice): Template {
  const { colours, fontSet } = choiceFor(template, choice);
  const set = fontSet === null ? undefined : template.theme.fontSets?.[fontSet];
  if (Object.keys(colours).length === 0 && !set) return template;
  const themed = Object.fromEntries(
    Object.entries(template.theme.colours).map(([role, entry]) => {
      const picked = colours[role];
      return [role, picked === undefined || typeof entry === "string" ? entry : { ...entry, value: picked }];
    }),
  );
  const faces = set ? { ...template.theme.faces, ...set.faces } : template.theme.faces;
  return { ...template, theme: { ...template.theme, colours: themed, faces } };
}

/** Every font set's template, for the checks: what each set draws must pass them as the designer's own faces do. */
export const withEachFontSet = (template: Template): [string, Template][] =>
  fontSetsOf(template).map(([name]) => [name, customised(template, { colours: {}, fontSet: name })]);
