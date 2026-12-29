// Every name a template uses names something it has: a colour role in the theme's colours, a type style, a face, a
// spacing, a piece of words, a node's `#id`, an image. Every face names a font the template carries as BoundView glyph
// data (any font BoundView can carry; eBill never parses a font file), at most LIMITS.faces of them, and every font a
// fact can be drawn in draws its digits, currency signs and separators legibly (digit-fonts.ts, font-digits.ts).
import { fontSetsOf, withEachFontSet } from "./customise.ts";
import { digitFonts } from "./digit-fonts.ts";
import { failure, type Path, type TemplateFailure } from "./failures.ts";
import { digitProblems } from "./font-digits.ts";
import { LIMITS } from "./limits.ts";
import { rolesOf, type Paint } from "./paint.ts";
import type { Template } from "./schema.ts";
import { allTrees, visits } from "./walk.ts";

type Refs = Record<"colour" | "style" | "face" | "spacing", { name: string; path: Path }[]>;

const PAINT_KEYS = new Set(["fill", "stroke", "colour", "stripes", "background", "headerFill"]);
const SPACING_KEYS = new Set(["padding", "margin"]);
const STYLE_KEYS = new Set(["style", "labelStyle", "header", "body", "figures", "amount", "paragraph", "heading", "list"]);
const FACE_KEYS = new Set(["face", "bold", "italic"]);

/** A border's `style` is solid, dashed, dotted or double, not a type style. */
const isBorder = (holder: Record<string, unknown>) => typeof holder.width === "number" && Object.hasOwn(holder, "colour");

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** One key's value, by what its key says it names; `holder` is the object it is in. */
function collect(refs: Refs, key: string, value: unknown, path: Path, holder: Record<string, unknown>): void {
  if (PAINT_KEYS.has(key) && !(holder.type === "repeat" && key === "fill")) {
    for (const name of rolesOf(value as Paint)) refs.colour.push({ name, path });
  } else if (SPACING_KEYS.has(key) && typeof value === "string") refs.spacing.push({ name: value, path });
  else if (FACE_KEYS.has(key) && typeof value === "string") refs.face.push({ name: value, path });
  else if (STYLE_KEYS.has(key) && typeof value === "string" && holder.type !== "repeat" && !isBorder(holder)) refs.style.push({ name: value, path });
}

/** Every name the template uses, with where. A paint is read whole; the words and the theme's own tables are not names. */
function namesIn(value: unknown, path: Path, refs: Refs, depth = 0): void {
  if (depth > LIMITS.depth * 4) return;
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      namesIn(item, [...path, index], refs, depth + 1);
    });
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, inner] of Object.entries(value)) {
    const at = [...path, key];
    if (PAINT_KEYS.has(key) || ((SPACING_KEYS.has(key) || STYLE_KEYS.has(key) || FACE_KEYS.has(key)) && typeof inner === "string"))
      collect(refs, key, inner, at, value);
    else namesIn(inner, at, refs, depth + 1);
  }
}

function referenceFailures(template: Template): TemplateFailure[] {
  const refs: Refs = { colour: [], style: [], face: [], spacing: [] };
  // A font set's faces are font keys by face role, checked with the fonts (fontFailures), not names of styles.
  const { colours, faces, styles, spacing, components, art } = template.theme;
  namesIn({ components, art, styles }, ["theme"], refs);
  namesIn(template.layouts, ["layouts"], refs);
  namesIn(template.page, ["page"], refs);
  const tables: Record<keyof Refs, Record<string, unknown>> = { colour: colours, style: styles, face: faces, spacing: spacing ?? {} };
  const what: Record<keyof Refs, string> = { colour: "colour", style: "type style", face: "face", spacing: "spacing" };
  const failures: TemplateFailure[] = [];
  for (const kind of Object.keys(refs) as (keyof Refs)[]) {
    for (const { name, path } of refs[kind]) {
      if (!Object.hasOwn(tables[kind], name)) failures.push(failure("schema", path, `names the ${what[kind]} "${name}", which the theme does not have`));
    }
  }
  return failures;
}

/** Every text node's words are in the words table; every id is used once; every `#id` a node is placed by is there. */
function nodeFailures(template: Template): TemplateFailure[] {
  const failures: TemplateFailure[] = [];
  const ids = new Set<string>();
  const targets: { id: string; path: Path }[] = [];
  for (const tree of allTrees(template)) {
    for (const { node, path } of visits(tree)) {
      if (node.type === "text" && !Object.hasOwn(template.words, node.words))
        failures.push(failure("words", [...path, "words"], `"${node.words}" is not in the words table`));
      if (node.id !== undefined) {
        if (ids.has(node.id)) failures.push(failure("schema", [...path, "id"], `the id "${node.id}" is used twice`));
        ids.add(node.id);
      }
      if (node.place?.to.startsWith("#")) targets.push({ id: node.place.to.slice(1), path: [...path, "place", "to"] });
    }
  }
  for (const { id, path } of targets) if (!ids.has(id)) failures.push(failure("schema", path, `no node has the id "${id}"`));
  return failures;
}

/**
 * Every face names a font the template carries, and there are at most LIMITS.faces different ones (BoundView's own).
 * Every font a fact whose value can have digits may be drawn in, whichever face names it (a type style's, a field's,
 * a rich text's bold or italic), has its digits checked; a font only static words are drawn in does not.
 */
function fontFailures(template: Template): TemplateFailure[] {
  return [...facesFailures(template, ["theme", "faces"]), ...fontSetFailures(template)];
}

/**
 * Each of the designer's font sets changes only faces the theme has, and draws what the theme's own faces draw: the
 * same checks, on the template as that set makes it.
 */
function fontSetFailures(template: Template): TemplateFailure[] {
  const failures: TemplateFailure[] = [];
  for (const [name, set] of fontSetsOf(template)) {
    for (const role of Object.keys(set.faces)) {
      if (!Object.hasOwn(template.theme.faces, role))
        failures.push(failure("fonts", ["theme", "fontSets", name, "faces", role], `"${role}" is not a face of the theme's "faces"`));
    }
  }
  // A font the set newly draws a fact in has its digits checked; a face the set names, its font carried.
  const own = new Set(facesFailures(template, ["theme", "faces"]).map((one) => JSON.stringify(one)));
  for (const [name, set] of withEachFontSet(template)) {
    const named = Object.keys(template.theme.fontSets?.[name]?.faces ?? {}).map((face) => `theme.fontSets.${name}.faces.${face}`);
    for (const one of facesFailures(set, ["theme", "fontSets", name, "faces"])) {
      const kept = one.path.startsWith("fonts.") ? !own.has(JSON.stringify(one)) : !one.path.startsWith("theme.fontSets.") || named.includes(one.path);
      if (kept) failures.push(one);
    }
  }
  return failures;
}

function facesFailures(template: Template, at: Path): TemplateFailure[] {
  const failures: TemplateFailure[] = [];
  const fonts = template.fonts ?? {};
  const checked = digitFonts(template);
  for (const [key, font] of Object.entries(fonts)) {
    if (!checked.has(key)) continue;
    for (const { char, reason } of digitProblems(font)) failures.push(failure("fonts", ["fonts", key, "glyphs", char], reason));
  }
  for (const [name, id] of Object.entries(template.theme.faces)) {
    if (!Object.hasOwn(fonts, id)) failures.push(failure("fonts", [...at, name], `"${id}" is not a font the template carries in "fonts"`));
  }
  const distinct = new Set(Object.values(template.theme.faces)).size;
  if (distinct > LIMITS.faces) {
    failures.push(failure("fonts", at, `uses ${String(distinct)} fonts; a BoundView carries at most ${String(LIMITS.faces)}`));
  }
  return failures;
}

/** Every image node names an image the template carries; all of them together are within BoundView's pixels. */
function imageFailures(template: Template): TemplateFailure[] {
  const failures: TemplateFailure[] = [];
  const images = template.images ?? {};
  for (const tree of allTrees(template)) {
    for (const { node, path } of visits(tree)) {
      if (node.type === "image" && !Object.hasOwn(images, node.image))
        failures.push(failure("schema", [...path, "image"], `names the image "${node.image}", which the template does not carry`));
    }
  }
  const pixels = Object.values(images).reduce((total, image) => total + image.width * image.height, 0);
  if (pixels > LIMITS.imagePixels)
    failures.push(
      failure("limits", ["images"], `holds ${String(pixels)} pixels; a BoundView's images, the logo among them, hold at most ${String(LIMITS.imagePixels)}`),
    );
  return failures;
}

export const referenceChecks = (template: Template): TemplateFailure[] => [
  ...fontFailures(template),
  ...imageFailures(template),
  ...referenceFailures(template),
  ...nodeFailures(template),
];
