// The template format's static checks (spec 8.1, limits in 10): the checks eBill runs when a template is pushed, with
// their names and wording, so that what passes here passes there.
//
// INTERIM (EBA-595). eBill writes these checks in ebill-sass slice 1 and shares them as a package with the schema. Until
// it is published this module implements them from the spec. `validateTemplateFormat` is the one entry point: the shared
// package's replaces it, and the check names below stay the ones `ebill app validate` prints.
import { z } from "zod";
import type { Failure } from "../manifest.ts";
import { formatPath, isWords } from "../template-parts.ts";
import { KINDS, LISTS, OPTIONAL_FACTS, REQUIRED_FACTS } from "./facts.ts";
import { MAX_FACES, isFace } from "./fonts.ts";
import { roots, templateSchema, walk, type Node, type Paint, type Template } from "./schema.ts";

export const LIMITS = {
  bytes: 96 * 1024,
  nodes: 1500,
  faces: MAX_FACES,
  gradientStops: 8,
  decorationPerPage: 500,
  pathCharactersPerPage: 30000,
  pathCharacters: 20000,
  wordsPerPage: 150,
  wordsCharacters: 500,
} as const;

/** Status and trust words a template may never say (spec 8.5): whole words, any case, with their obvious forms. */
export const STATUS_WORDS = [
  "paid",
  "unpaid",
  "overdue",
  "due now",
  "copy",
  "copies",
  "draft",
  "drafts",
  "void",
  "voided",
  "cancelled",
  "canceled",
  "cancellation",
  "refunded",
  "refund",
  "refunds",
  "signed",
  "verified",
  "unverified",
  "certified",
  "authentic",
  "authenticated",
  "encrypted",
  "secure",
  "secured",
  "delivered",
  "btps",
] as const;

const MONTH = "(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)";
const LOOKS_LIKE_DATE = new RegExp(
  `(\\b\\d{1,4}[/.-]\\d{1,2}[/.-]\\d{1,4}\\b)|(\\b\\d{1,2}(st|nd|rd|th)? ${MONTH}\\b)|(\\b${MONTH} \\d{1,2}(st|nd|rd|th)?\\b)|(\\b${MONTH},? \\d{4}\\b)`,
  "iu",
);
const LOOKS_LIKE_MONEY = /([$€£¥₹₩]\s?\d)|(\d\s?[$€£¥₹₩])|(\b\d+[.,]\d{2}\b)|(\b[A-Z]{3}\s?\d)|(\d\s?[A-Z]{3}\b)|(\b\d+(\.\d+)?%)/u;

/** Why `text` may not be a template's words, or undefined when it may (spec 8.5). */
export function wordsProblem(text: string): string | undefined {
  if (!isWords(text)) return "is not plain words: it holds < or >, or a hidden or right-to-left control character";
  const placeholders = text.match(/\{[^}]*\}/g) ?? [];
  const unknown = placeholders.find((one) => !["{page}", "{pages}", "{n}"].includes(one));
  if (unknown) return `holds ${unknown}: the only placeholders are {page}, {pages} and {n}`;
  const bare = text.replace(/\{(page|pages|n)\}/g, "");
  if (/\d(?:[\s.-]?\d){3}/.test(bare)) return "holds payment or contact details: a run of 4 or more digits";
  if (/https?:|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|au|nz|uk|app|dev|example)\b/i.test(bare)) return "holds payment or contact details: a web address";
  if (/\S@\S/.test(bare)) return "holds payment or contact details: an email address";
  if (/\w\$\w/.test(bare)) return "holds payment or contact details: a $ address";
  if (LOOKS_LIKE_MONEY.test(bare)) return "looks like an amount: only eBill writes amounts";
  if (LOOKS_LIKE_DATE.test(bare)) return "looks like a date: only eBill writes dates";
  const lower = bare.toLowerCase();
  const status = STATUS_WORDS.find((word) => new RegExp(`(^|[^\\p{L}\\p{N}])${word}($|[^\\p{L}\\p{N}])`, "u").test(lower));
  if (status) return `says "${status}": status and trust words are eBill's, never a template's`;
  if (Array.from(text).length > LIMITS.wordsCharacters) return `is over ${String(LIMITS.wordsCharacters)} characters`;
  return undefined;
}

function fromZod(error: z.ZodError): Failure[] {
  return error.issues.map((issue) => {
    const path = formatPath(issue.path);
    switch (issue.code) {
      case "unrecognized_keys":
        return { check: "template-schema", path, reason: `unknown key${issue.keys.length > 1 ? "s" : ""}: ${issue.keys.join(", ")}` };
      case "invalid_type":
        return {
          check: "template-schema",
          path,
          reason: issue.input === undefined ? "is required" : `must be ${issue.expected === "array" ? "a list" : `a ${issue.expected}`}`,
        };
      case "invalid_value":
        return { check: "template-schema", path, reason: `must be one of: ${issue.values.map(String).join(", ")}` };
      default:
        return { check: "template-schema", path, reason: issue.message };
    }
  });
}

/** The conditions that hold on every node from a layout's root to `node`, its own included. */
const conditionsOf = (node: Node, above: Node[]): string[] => [...above, node].flatMap((one) => one.when ?? []);

/** The theme's colours and the colours a paint names: role names must be the theme's. */
const coloursOf = (paint: Paint | undefined): string[] =>
  paint === undefined
    ? []
    : typeof paint === "string"
      ? [paint]
      : "linear" in paint
        ? paint.linear.stops.map((stop) => stop.colour)
        : paint.radial.stops.map((stop) => stop.colour);

function nodeChecks(template: Template): Failure[] {
  const failures: Failure[] = [];
  const fail = (check: string, path: (string | number)[], reason: string) => failures.push({ check, path: formatPath(path), reason });
  const known = (colour: string) => colour.startsWith("#") || Object.hasOwn(template.theme.colours, colour);
  let count = 0;
  for (const root of roots(template)) {
    let decoration = 0;
    let pathCharacters = 0;
    let wordsShown = 0;
    const isRegion = root.path[0] === "page" && root.path[1] !== "art";
    for (const { node, path, above } of walk(root.node, root.path)) {
      count++;
      const paints = node.type === "frame" || node.type === "shape" ? [node.fill] : node.type === "repeat" ? [node.stripes] : [];
      for (const paint of paints) {
        for (const colour of coloursOf(paint))
          if (!known(colour)) fail("template-schema", path, `names the colour "${colour}", which is not one of the theme's`);
        if (paint && typeof paint !== "string") {
          const stops = "linear" in paint ? paint.linear.stops : paint.radial.stops;
          if (stops.length > LIMITS.gradientStops)
            fail("template-limits", path, `a gradient has ${String(stops.length)} stops: at most ${String(LIMITS.gradientStops)}`);
        }
      }
      if (node.type === "shape") {
        decoration++;
        const length = (node.d ?? "").length + (node.points?.length ?? 0) * 8;
        pathCharacters += length;
        if (length > LIMITS.pathCharacters) fail("template-limits", path, `a path of ${String(length)} characters: at most ${String(LIMITS.pathCharacters)}`);
        if (node.stroke && !known(node.stroke.colour))
          fail("template-schema", path, `names the colour "${node.stroke.colour}", which is not one of the theme's`);
      }
      if (node.type === "frame" && node.border) {
        for (const side of Object.values(node.border))
          if (!known(side.colour)) fail("template-schema", path, `names the colour "${side.colour}", which is not one of the theme's`);
      }
      if (node.type === "text") {
        wordsShown++;
        if (!Object.hasOwn(template.words, node.words)) fail("template-schema", path, `shows the words "${node.words}", which are not in the template's words`);
      }
      if ((node.type === "text" || node.type === "field") && !Object.hasOwn(template.theme.styles, node.style))
        fail("template-schema", path, `uses the style "${node.style}", which is not one of the theme's`);
      if (node.type === "field" || (node.type === "slot" && node.slot !== "logo")) {
        const placed = [...above, node].find((one) => one.place !== undefined);
        if (placed) fail("template-placed-facts", path, `a fact inside a placed node: a placed node holds only decoration and fixed words`);
        if (root.path[0] === "page" && root.path[1] === "art") fail("template-placed-facts", path, "a fact in page art: page art is decoration only");
      }
      if (node.type === "field" && !isRegion) {
        const list = node.fact.split(".")[0] ?? "";
        const repeat = above.find((one) => one.type === "repeat");
        if (Object.hasOwn(LISTS, list) && repeat?.type === "repeat" && repeat.list !== list)
          fail("template-schema", path, `shows ${node.fact} inside a repeat over ${repeat.list}`);
        if (Object.hasOwn(LISTS, list) && !repeat) fail("template-schema", path, `shows ${node.fact}, a list's fact, outside a repeat over ${list}`);
      }
    }
    if (decoration > LIMITS.decorationPerPage)
      fail("template-limits", root.path, `${String(decoration)} decoration elements: at most ${String(LIMITS.decorationPerPage)} per page`);
    if (pathCharacters > LIMITS.pathCharactersPerPage)
      fail("template-limits", root.path, `${String(pathCharacters)} path characters: at most ${String(LIMITS.pathCharactersPerPage)} per page`);
    if (wordsShown > LIMITS.wordsPerPage)
      fail("template-limits", root.path, `${String(wordsShown)} pieces of fixed words: at most ${String(LIMITS.wordsPerPage)} per page`);
  }
  const pageFill = template.page.fill;
  for (const colour of coloursOf(pageFill))
    if (!known(colour)) fail("template-schema", ["page", "fill"], `names the colour "${colour}", which is not one of the theme's`);
  if (pageFill && typeof pageFill !== "string") {
    const stops = "linear" in pageFill ? pageFill.linear.stops : pageFill.radial.stops;
    if (stops.length > LIMITS.gradientStops)
      fail("template-limits", ["page", "fill"], `a gradient has ${String(stops.length)} stops: at most ${String(LIMITS.gradientStops)}`);
  }
  if (count > LIMITS.nodes)
    failures.unshift({ check: "template-json-size", path: formatPath([]), reason: `${String(count)} nodes: at most ${String(LIMITS.nodes)}` });
  return failures;
}

function wordsChecks(template: Template): Failure[] {
  return Object.entries(template.words).flatMap(([key, text]) => {
    const problem = wordsProblem(text);
    return problem ? [{ check: "template-words", path: formatPath(["words", key]), reason: problem }] : [];
  });
}

function fontChecks(template: Template): Failure[] {
  const failures: Failure[] = [];
  for (const [key, face] of Object.entries(template.theme.faces))
    if (!isFace(face))
      failures.push({ check: "template-fonts", path: formatPath(["theme", "faces", key]), reason: `"${face}" is not a face in eBill's font catalogue` });
  const faces = new Set(Object.values(template.theme.faces));
  if (faces.size > LIMITS.faces)
    failures.push({
      check: "template-fonts",
      path: formatPath(["theme", "faces"]),
      reason: `${String(faces.size)} faces: at most ${String(LIMITS.faces)} (a face is one family at one weight)`,
    });
  for (const [name, style] of Object.entries(template.theme.styles))
    if (!Object.hasOwn(template.theme.faces, style.face))
      failures.push({
        check: "template-schema",
        path: formatPath(["theme", "styles", name, "face"]),
        reason: `"${style.face}" is not one of the theme's faces`,
      });
  return failures;
}

/** Whether `fact` is shown in `layout` with no condition that could hide it but its own `has:`. */
function shows(layout: Node, fact: string): boolean {
  for (const { node, above } of walk(layout, [])) {
    const hit = fact.startsWith("slot:") ? node.type === "slot" && node.slot === fact.slice(5) : node.type === "field" && node.fact === fact;
    if (!hit) continue;
    const list = fact.split(".")[0] ?? "";
    const conditions = conditionsOf(node, above).filter((condition) => condition !== `has:${fact}`);
    if (Object.hasOwn(LISTS, list) && !above.some((one) => one.type === "repeat" && one.list === list)) continue;
    if (conditions.length === 0) return true;
  }
  return false;
}

function requiredChecks(template: Template): Failure[] {
  const failures: Failure[] = [];
  const regions = [template.page.header, template.page.footer].filter((one): one is Node => one !== undefined);
  for (const kind of KINDS) {
    const layout = template.layouts[kind];
    if (!layout) continue;
    for (const fact of REQUIRED_FACTS[kind]) {
      if (shows(layout, fact) || regions.some((region) => shows(region, fact))) continue;
      const where = fact.startsWith("slot:") ? `the ${fact.slice(5)} slot` : fact;
      const optional = OPTIONAL_FACTS.has(fact) ? " (it may be shown only when the document has it, with has:" + fact + ")" : "";
      failures.push({
        check: "template-required-facts",
        path: formatPath(["layouts", kind]),
        reason: `${where} is not shown, or is shown only under a condition${optional}`,
      });
    }
  }
  return failures;
}

/** What is wrong with `raw` as a template in the template format; none when eBill would accept it at push. */
export function validateTemplateFormat(raw: unknown): Failure[] {
  const bytes = new TextEncoder().encode(JSON.stringify(raw ?? null)).length;
  if (bytes > LIMITS.bytes)
    return [{ check: "template-json-size", path: formatPath([]), reason: `${String(bytes)} bytes of JSON: at most ${String(LIMITS.bytes)} (96 KiB)` }];
  const parsed = templateSchema.safeParse(raw, { reportInput: true });
  if (!parsed.success) return fromZod(parsed.error);
  const template: Template = parsed.data;
  return [...nodeChecks(template), ...wordsChecks(template), ...fontChecks(template), ...requiredChecks(template)];
}

/** Whether `raw` is meant as the template format rather than an early format: it has a theme. */
export const isTemplateFormat = (raw: unknown): boolean => typeof raw === "object" && raw !== null && "theme" in raw;
