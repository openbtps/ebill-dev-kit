// The compiler: a design (plain HTML and CSS, laid out in a real browser, its facts found by value) into eBill's
// template JSON (@ebilladdress/templates, the schema eBill checks at push). It carries what the template format can say,
// and refuses the rest, naming the developer's own element and the CSS rule and property that cannot be carried.
//
// How CSS becomes nodes:
// - an element that holds others is a frame: `display: flex` a stack (row or column), `display: grid` a grid with its
//   tracks as written (`2fr 1fr`, `minmax(120px, 1fr)`), a table's row a grid of its cells, anything else a column of
//   blocks, the space between them (margins, collapsed as CSS collapses them) its gap;
// - text is fixed words (the `words` table) or a fact (a field), in a type style: the face, size, colour, spacing and
//   case its CSS gives. Each face is a font the template carries (fonts.ts makes it from the design's own @font-face);
// - an element with nothing in it but a fill or a border is decoration: an empty frame, or with a transform, a shape;
//   inline SVG's shapes are paths;
// - `position: absolute` is a placed node, pinned to its positioned ancestor; `position: fixed` is the page's: at the
//   top a header region, at the bottom a footer region (both on every page), anywhere else page art;
// - a list's rows (found from the sample's lists) are one repeat over the document's list: eBill draws its columns and
//   names them, and the design gives their look (the styles of its words, figures and amount, its header, padding,
//   rules and stripes). The totals, one to a row, are eBill's totals list;
// - a part showing only one fact, list or slot (a due date and its label) is shown only when the document has it.
// Every number comes from the CSS as written, never from a box the browser measured, so a design compiles to the same
// JSON on every machine.
import type { FieldNode, FrameNode, Kind, Node, Paint, RepeatNode, ShapeNode, Template, TextNode } from "@ebilladdress/templates";
import { PAGE_SIZES } from "@ebilladdress/templates";
import { bindDesign, type Binding, type Piece, type Problem, type RepeatFound } from "./bind.ts";
import type { Capture, CapturedElement, CapturedText, Rect } from "./capture.ts";
import type { Cell } from "./sample-data.ts";
import type { AnySample } from "@ebilladdress/templates/samples";

export interface DesignConfig {
  size: "a4" | "letter";
  /** The `:root` colours a business may change, with the label eBill shows beside each. */
  editable: Record<string, { label?: string }>;
  /**
   * The font sets a business may choose between (template.toml's `fontSets`): each swaps a family the design draws in
   * for another, at the same weights and styles.
   */
  fontSets: Record<string, { label: string; about?: string; families: Record<string, string> }>;
}

export interface KindInput {
  kind: Kind;
  capture: Capture;
  sample: AnySample;
  /** What the page asked the network for and was refused. */
  refused: string[];
}

/** A face the design draws in: the font the template carries for it is made from the design's own @font-face (fonts.ts). */
export interface FaceWanted {
  /** Its key in `template.fonts`: `f1`, `f2`, … */
  key: string;
  family: string;
  weight: number;
  italic: boolean;
  /** Tabular figures (`font-variant-numeric: tabular-nums`), baked into the font. */
  tabular: boolean;
  /** Where it is first used, for messages. */
  kind: Kind;
  selector: string;
}

export interface Compiled {
  /** The template, its `fonts` still to be made from the design's font files (project.ts). */
  template: Template;
  faces: FaceWanted[];
  /** Problems, each pointed at the kind's design, the element and the CSS that cannot be carried. */
  problems: (Problem & { kind: Kind })[];
}

type Style = Template["theme"]["styles"][string];
type Size = NonNullable<FrameNode["size"]>;
type Place = NonNullable<FrameNode["place"]>;
type Border = NonNullable<FrameNode["border"]>;
type Borders = NonNullable<FrameNode["borders"]>;
type Track = NonNullable<FrameNode["columns"]>[number];
type Box4 = [number, number, number, number];
type Region = NonNullable<Template["page"]["regions"]>[number];

const px = (value: string | undefined): number => Number.parseFloat(value ?? "0") || 0;
const round = (value: number): number => Math.round(value * 100) / 100;
const percent = (value: number): `${number}%` => `${String(round(value))}%` as `${number}%`;
const camel = (name: string): string => name.replace(/-([a-z0-9])/g, (_, char: string) => char.toUpperCase());
const ROLE = /^[a-z][a-zA-Z0-9]{0,23}$/;
/** The most of each the template format takes. */
const MAX = { faces: 8, styles: 32, colours: 24, words: 200, fontSize: [6, 96], letterSpacing: [-10, 50], lineHeight: [0.5, 4] } as const;

/** `rgb(…)`/`rgba(…)` as `#rrggbb` or `#rrggbbaa`; undefined for transparent. */
export function hexOf(css: string): string | undefined {
  const match = /rgba?\(([^)]+)\)/.exec(css);
  if (!match) return /^#[0-9a-f]{6}$/i.test(css) ? css.toLowerCase() : undefined;
  const parts = (match[1] ?? "")
    .split(/[\s,/]+/)
    .filter(Boolean)
    .map(Number);
  const [r = 0, g = 0, b = 0, a = 1] = parts;
  if (a === 0) return undefined;
  const hex = (n: number): string =>
    Math.round(Math.max(0, Math.min(255, n)))
      .toString(16)
      .padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}${a < 1 ? hex(a * 255) : ""}`;
}

/** Splits `text` at `separator` where it is not inside brackets. */
function splitTop(text: string, separator: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of text) {
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (depth === 0 && char === separator) {
      out.push(current.trim());
      current = "";
    } else current += char;
  }
  if (current.trim() !== "") out.push(current.trim());
  return out;
}

/** A 2D matrix [a, b, c, d, e, f] as eBill's transform: rotate, then skew, then scale and flip, about the shape's centre. */
export function transformOf(matrix: readonly number[]): { transform: NonNullable<ShapeNode["transform"]>; moved: boolean } {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = matrix;
  const scaleX = Math.hypot(a, b);
  const angle = Math.atan2(b, a);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  // Turned back by the rotation, what is left is a skew along x and a scale.
  const skewed = cos * c + sin * d;
  const scaleY = -sin * c + cos * d;
  const degrees = (radians: number) => Math.round(((radians * 180) / Math.PI) * 1000) / 1000;
  const three = (value: number) => Math.round(value * 1000) / 1000;
  const flipY = scaleY < 0;
  const transform: NonNullable<ShapeNode["transform"]> = {};
  if (degrees(angle) !== 0) transform.rotate = degrees(angle);
  if (three(scaleX) !== 1) transform.scaleX = three(scaleX);
  if (three(Math.abs(scaleY)) !== 1) transform.scaleY = three(Math.abs(scaleY));
  if (flipY) transform.flipY = true;
  const skewX = scaleY === 0 ? 0 : degrees(Math.atan(skewed / scaleY));
  if (skewX !== 0) transform.skewX = skewX;
  return { transform, moved: Math.abs(e) > 0.01 || Math.abs(f) > 0.01 };
}

const SIDES = ["top", "right", "bottom", "left"] as const;
const UNSUPPORTED: [string, (value: string) => boolean, string][] = [
  ["box-shadow", (v) => v !== "none", "shadows are not carried: BoundView draws no shadow"],
  ["text-shadow", (v) => v !== "none", "text shadows are not carried"],
  ["filter", (v) => v !== "none", "filters are not carried"],
  ["backdrop-filter", (v) => v !== "none", "backdrop filters are not carried"],
  ["mix-blend-mode", (v) => v !== "normal", "blend modes are not carried"],
  ["clip-path", (v) => v !== "none", "clip paths are not carried: draw the shape as an SVG path"],
  ["mask-image", (v) => v !== "none", "masks are not carried"],
  ["float", (v) => v !== "none", "floats are not carried: use flexbox or grid"],
  ["column-count", (v) => v !== "auto", "multi-column text is not carried: use a grid"],
  ["writing-mode", (v) => v !== "horizontal-tb", "only horizontal text is carried"],
  ["text-decoration-line", (v) => v !== "none", "underlines and strike-throughs are not carried: draw a border or a line shape"],
  ["outline-style", (v) => v !== "none", "outlines are not carried: use a border"],
  ["grid-template-areas", (v) => v !== "none", "named grid areas are not carried: place grid items by line numbers (grid-column, grid-row)"],
  ["order", (v) => v !== "0", "reordering is not carried: write the elements in the order they are drawn"],
  ["flex-direction", (v) => v.endsWith("reverse"), "reversed flex directions are not carried: write the elements in the order they are drawn"],
  ["position", (v) => v === "sticky", "sticky positioning is not carried"],
];

/** What a node binds, by name: a field's fact, a list repeat's list, a slot. */
function boundOf(node: Node): string[] {
  switch (node.type) {
    case "field":
      return [node.fact];
    case "repeat":
      return node.list === undefined ? [] : [node.list];
    case "slot":
      return [node.slot];
    case "frame":
      return node.children.flatMap(boundOf);
    default:
      return [];
  }
}

/** `node` shown only when `condition` holds: on it, or on a frame around it when it has a condition of its own. */
function shownWhen(node: Node, condition: string): Node {
  if (node.when === undefined || node.when === condition) return { ...node, when: condition };
  const { place, cell, ...inner } = node;
  return { type: "frame", layout: "stack", when: condition, ...(place && { place }), ...(cell && { cell }), children: [inner] };
}

/** Builds a template from each kind's design, one theme and one table of words for them all. */
export class Compiler {
  readonly words: Record<string, string> = {};
  readonly styles: Record<string, Style> = {};
  readonly faces: Record<string, string> = {};
  readonly colours: Record<string, string> = {};
  readonly wanted: FaceWanted[] = [];
  problems: (Problem & { kind: Kind })[] = [];
  /** How often each style is used, and the styles a list's figures are set in: how eBill's required styles are chosen. */
  readonly uses = new Map<string, number>();
  readonly figureStyles: string[] = [];
  private kind: Kind = "invoice";
  private binding?: Binding;
  private readonly styleKeys = new Map<string, string>();
  private readonly faceKeys = new Map<string, string>();
  private readonly wordKeys = new Map<string, string>();
  private ids = new Map<CapturedElement, string>();
  private nodes = new Map<CapturedElement, Node>();
  private regions: { header: Node[]; footer: Node[]; art: Node[] } = { header: [], footer: [], art: [] };
  private repeatOf = new Map<CapturedElement, RepeatFound>();
  private absorbed = new Set<CapturedElement>();
  private pageMargin: Box4 = [0, 0, 0, 0];

  private readonly config: DesignConfig;

  constructor(config: DesignConfig) {
    this.config = config;
  }

  problem(element: CapturedElement, reason: string, property?: string): void {
    let rule: string | undefined;
    if (property) {
      for (let at: CapturedElement | undefined = element; at && !rule; at = this.binding?.parents.get(at))
        rule = at.rules[property] ?? Object.entries(at.rules).find(([name]) => name.startsWith(`${property}-`))?.[1];
    }
    this.problems.push({ kind: this.kind, selector: element.selector, ...(property && { property }), ...(rule && { rule }), reason });
  }

  // ---- Colours and paints ----

  /** A colour as the template names it: a theme colour's role when it is one, else hex. */
  private colour(css: string): string | undefined {
    const hex = hexOf(css);
    if (!hex) return undefined;
    const role = Object.entries(this.colours).find(([, value]) => value === hex)?.[0];
    return role ?? hex;
  }

  /** A text's colour: solid, so a fact is checked against one colour. */
  private textColour(element: CapturedElement): string | undefined {
    const colour = this.colour(element.style.color ?? "");
    if (colour?.length === 9) {
      this.problem(element, "text with transparency is not carried: give text a solid colour", "color");
      return colour.slice(0, 7);
    }
    return colour;
  }

  private gradient(element: CapturedElement, css: string): Paint | undefined {
    const layers = splitTop(css.replace(/\)\s*,\s*(?=(repeating-)?(linear|radial|conic)-gradient)/g, ")\u0000"), "\u0000");
    if (layers.length > 1) {
      this.problem(element, "only one background layer is carried", "background-image");
      return undefined;
    }
    const match = /^(repeating-)?(linear|radial|conic)-gradient\((.*)\)$/s.exec(css.trim());
    if (!match) {
      this.problem(element, "background images are not carried: draw art as shapes (inline SVG)", "background-image");
      return undefined;
    }
    if (match[1] || match[2] === "conic") {
      this.problem(
        element,
        `${match[1] ?? ""}${match[2] ?? ""}-gradient is not carried: use linear-gradient or radial-gradient(circle, …)`,
        "background-image",
      );
      return undefined;
    }
    const args = splitTop(match[3] ?? "", ",");
    let angle = 180;
    const first = args[0] ?? "";
    const isStop = (arg: string): boolean =>
      /^(rgba?\(|#|[a-z]+\s|[a-z]+$)/i.test(arg) && !/^(to |circle|ellipse|closest|farthest|at )/i.test(arg) && !/^-?[\d.]+(deg|turn|rad|grad)$/.test(arg);
    if (!isStop(first)) {
      args.shift();
      if (match[2] === "linear") {
        const sides: Record<string, number> = {
          "to top": 0,
          "to right": 90,
          "to bottom": 180,
          "to left": 270,
          "to top right": 45,
          "to right top": 45,
          "to bottom right": 135,
          "to right bottom": 135,
          "to bottom left": 225,
          "to left bottom": 225,
          "to top left": 315,
          "to left top": 315,
        };
        const unit = /^(-?[\d.]+)(deg|turn|rad|grad)$/.exec(first);
        if (unit) angle = Number(unit[1]) * (({ deg: 1, turn: 360, rad: 180 / Math.PI, grad: 0.9 } as Record<string, number>)[unit[2] ?? "deg"] ?? 1);
        else if (first in sides) angle = sides[first] ?? 180;
        else {
          this.problem(element, `the gradient's direction "${first}" is not carried: use an angle or "to right"`, "background-image");
          return undefined;
        }
      } else if (!/^circle( at (center|50% 50%))?$/.test(first)) {
        this.problem(element, `radial gradients are circles from the centre: write radial-gradient(circle, …), not "${first}"`, "background-image");
        return undefined;
      }
    } else if (match[2] === "radial") {
      this.problem(element, "radial gradients are circles from the centre: write radial-gradient(circle, …)", "background-image");
      return undefined;
    }
    const stops: { colour: string; at?: number }[] = [];
    for (const arg of args) {
      const stop = /^(rgba?\([^)]*\)|#[0-9a-f]+|[a-z]+)\s*(-?[\d.]+%)?$/i.exec(arg);
      if (!stop) {
        this.problem(element, `the gradient stop "${arg}" is not carried: give each stop a colour and at most one position, in %`, "background-image");
        return undefined;
      }
      stops.push({
        colour: this.colour(stop[1] ?? "") ?? "#ffffff00",
        ...(stop[2] !== undefined && { at: Math.min(1, Math.max(0, round(px(stop[2]) / 100))) }),
      });
    }
    if (stops.length < 2 || stops.length > 8) {
      this.problem(element, `a gradient has ${String(stops.length)} stops: from 2 to 8`, "background-image");
      return undefined;
    }
    // Stops without a position are spread evenly between their neighbours, as CSS spreads them.
    const placed: [number, string][] = stops.map((stop, index) => [stop.at ?? (index === 0 ? 0 : index === stops.length - 1 ? 1 : Number.NaN), stop.colour]);
    for (let index = 1; index < placed.length - 1; index++) {
      if (!Number.isNaN(placed[index]?.[0])) continue;
      const next = placed.findIndex((entry, at) => at > index && !Number.isNaN(entry[0]));
      const from = placed[index - 1]?.[0] ?? 0;
      const to = placed[next]?.[0] ?? 1;
      const entry = placed[index];
      if (entry) entry[0] = round(from + ((to - from) * 1) / (next - index + 1));
    }
    for (let index = 1; index < placed.length; index++) {
      const entry = placed[index];
      if (entry) entry[0] = Math.max(entry[0], placed[index - 1]?.[0] ?? 0);
    }
    const normal = (((Math.round(angle * 100) / 100) % 360) + 360) % 360;
    return match[2] === "linear" ? { linear: { angle: normal, stops: placed } } : { radial: { stops: placed } };
  }

  private fillOf(element: CapturedElement): Paint | undefined {
    const image = element.style["background-image"] ?? "none";
    if (image !== "none") return this.gradient(element, image);
    return this.colour(element.style["background-color"] ?? "");
  }

  private sidesOf(element: CapturedElement): Partial<Record<(typeof SIDES)[number], Border>> {
    const sides: Partial<Record<(typeof SIDES)[number], Border>> = {};
    for (const side of SIDES) {
      const style = element.style[`border-${side}-style`] ?? "none";
      const width = px(element.style[`border-${side}-width`]);
      if (style === "none" || style === "hidden" || width === 0) continue;
      if (!["solid", "dashed", "dotted", "double"].includes(style)) {
        this.problem(element, `a ${style} border is not carried: use solid, dashed, dotted or double`, `border-${side}-style`);
        continue;
      }
      const colour = this.colour(element.style[`border-${side}-color`] ?? "");
      if (colour) sides[side] = { width: round(width), style: style as Border["style"], colour };
    }
    return sides;
  }

  /** An element's borders: one `border` when every side is alike, else `borders` side by side. */
  private bordersOf(element: CapturedElement): { border?: Border; borders?: Borders } {
    const sides = this.sidesOf(element);
    const all = SIDES.map((side) => sides[side]);
    if (all.every((side) => side === undefined)) return {};
    if (all.every((side) => side !== undefined && JSON.stringify(side) === JSON.stringify(all[0])) && all[0]) return { border: all[0] };
    return { borders: sides };
  }

  private radiusOf(element: CapturedElement): number | Box4 | undefined {
    const corners = ["top-left", "top-right", "bottom-right", "bottom-left"].map((corner) => {
      const value = element.style[`border-${corner}-radius`] ?? "0px";
      const parts = value.split(/\s+/);
      if (parts.length > 1 && parts[0] !== parts[1])
        this.problem(element, "elliptical corners are not carried: give each corner one radius", `border-${corner}-radius`);
      const first = parts[0] ?? "0px";
      return first.endsWith("%") ? round((px(first) / 100) * Math.min(this.box(element, "width"), this.box(element, "height"))) : round(px(first));
    }) as Box4;
    if (corners.every((corner) => corner === 0)) return undefined;
    return corners.every((corner) => corner === corners[0]) ? corners[0] : corners;
  }

  /**
   * An element's border-box width or height, from its computed CSS, in whole pixels: for the elements it is used on
   * (decoration, images, SVG) that is the size the CSS declares, the same on every machine.
   */
  private box(element: CapturedElement, axis: "width" | "height", value?: string): number {
    const [a, b] = axis === "width" ? (["left", "right"] as const) : (["top", "bottom"] as const);
    const declared = px(value ?? element.style[axis]);
    const extra =
      (element.style["box-sizing"] ?? "content-box") === "border-box"
        ? 0
        : px(element.style[`padding-${a}`]) +
          px(element.style[`padding-${b}`]) +
          px(element.style[`border-${a}-width`]) +
          px(element.style[`border-${b}-width`]);
    return Math.round(declared + extra);
  }

  private padding(element: CapturedElement): number | Box4 | undefined {
    const box = SIDES.map((side) => round(px(element.style[`padding-${side}`]))) as Box4;
    if (box.every((value) => value === 0)) return undefined;
    return box.every((value) => value === box[0]) ? box[0] : box;
  }

  // ---- Text ----

  /** The face `element`'s text is drawn in, by its role in the theme: a font the template carries. */
  faceOf(element: CapturedElement): string | undefined {
    const families = splitTop(element.style["font-family"] ?? "", ",");
    const family = (families[0] ?? "").trim().replace(/^["']|["']$/g, "");
    if (family === "") return undefined;
    const weight = Math.round(px(element.style["font-weight"] ?? "400"));
    const italic = (element.style["font-style"] ?? "normal") !== "normal";
    const tabular = (element.style["font-variant-numeric"] ?? "normal").includes("tabular-nums");
    const signature = JSON.stringify([family.toLowerCase(), weight, italic, tabular]);
    const known = this.faceKeys.get(signature);
    if (known) return known;
    if (this.faceKeys.size >= MAX.faces) {
      this.problem(
        element,
        `a ${String(MAX.faces + 1)}th face: a template carries at most ${String(MAX.faces)} (a face is one family at one weight and style)`,
        "font-family",
      );
      return undefined;
    }
    const key = `f${String(this.faceKeys.size + 1)}`;
    const role = this.faceKeys.size === 0 ? "body" : `face${String(this.faceKeys.size + 1)}`;
    this.faceKeys.set(signature, role);
    this.faces[role] = key;
    this.wanted.push({ key, family, weight, italic, tabular, kind: this.kind, selector: element.selector });
    return role;
  }

  private styleOf(element: CapturedElement): string | undefined {
    const face = this.faceOf(element);
    if (!face) return undefined;
    const size = round(px(element.style["font-size"]));
    if (size < MAX.fontSize[0] || size > MAX.fontSize[1])
      this.problem(
        element,
        `text ${String(size)} px high is not carried: a type style is from ${String(MAX.fontSize[0])} to ${String(MAX.fontSize[1])} px`,
        "font-size",
      );
    const clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, value));
    const lineHeight = element.style["line-height"] === "normal" ? undefined : round(clamp(px(element.style["line-height"]) / size, MAX.lineHeight));
    const spacing = element.style["letter-spacing"] === "normal" ? 0 : round(px(element.style["letter-spacing"]));
    if (spacing < MAX.letterSpacing[0] || spacing > MAX.letterSpacing[1])
      this.problem(
        element,
        `letter spacing of ${String(spacing)} px is not carried: from ${String(MAX.letterSpacing[0])} to ${String(MAX.letterSpacing[1])}`,
        "letter-spacing",
      );
    const transform = element.style["text-transform"] ?? "none";
    if (transform === "capitalize") this.problem(element, "capitalize is not carried: write the words with their capitals", "text-transform");
    const textCase = ({ uppercase: "upper", lowercase: "lower" } as const)[transform as "uppercase"] as Style["case"];
    const colour = this.textColour(element);
    const style: Style = {
      face,
      size: clamp(size, MAX.fontSize),
      ...(lineHeight !== undefined && { lineHeight }),
      ...(spacing !== 0 && { letterSpacing: clamp(spacing, MAX.letterSpacing) }),
      ...(textCase && { case: textCase }),
      ...(colour && { colour }),
    };
    const signature = JSON.stringify(style);
    let key = this.styleKeys.get(signature);
    if (!key) {
      key = `text${String(this.styleKeys.size + 1)}`;
      if (this.styleKeys.size >= MAX.styles)
        this.problem(
          element,
          `a ${String(MAX.styles + 1)}th text style: a template has at most ${String(MAX.styles)}. Use fewer combinations of font, size, colour and spacing`,
        );
      this.styleKeys.set(signature, key);
      this.styles[key] = style;
    }
    this.uses.set(key, (this.uses.get(key) ?? 0) + 1);
    return key;
  }

  private wordsKey(text: string): string {
    const known = this.wordKeys.get(text);
    if (known) return known;
    const parts = text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .split(" ")
      .filter(Boolean)
      .slice(0, 4);
    let slug = parts.map((part, index) => (index === 0 ? part : `${part.charAt(0).toUpperCase()}${part.slice(1)}`)).join("") || "words";
    if (!/^[a-z]/.test(slug)) slug = `w${slug}`;
    const base = slug.slice(0, 20);
    let key = base;
    for (let n = 2; Object.hasOwn(this.words, key); n++) key = `${base}${String(n)}`;
    this.words[key] = text;
    this.wordKeys.set(text, key);
    return key;
  }

  private alignOf(element: CapturedElement): "centre" | "end" | undefined {
    const align = element.style["text-align"] ?? "start";
    if (align === "justify") this.problem(element, "justified text is not carried: align text to the start, the centre or the end", "text-align");
    return align === "center" ? "centre" : align === "right" || align === "end" ? "end" : undefined;
  }

  /** The pieces of a run of inline content, each its element's style. */
  private piecesOf(items: (CapturedText | CapturedElement)[], owner: CapturedElement): { piece: Piece; element: CapturedElement }[] {
    const out: { piece: Piece; element: CapturedElement }[] = [];
    for (const item of items) {
      if (item.kind === "text") {
        for (const piece of this.binding?.pieces.get(item) ?? [{ text: item.text }]) out.push({ piece, element: owner });
      } else {
        this.refuse(item);
        if (item.children.some((child) => child.kind === "element" && (child.style.display ?? "inline") !== "inline"))
          this.problem(item, "a block inside inline text is not carried: make the inline element a block, or its children inline");
        out.push(...this.piecesOf(item.children, item));
      }
    }
    return out;
  }

  /** A run of inline content as nodes: one text or field, or a row of them. */
  private inline(items: (CapturedText | CapturedElement)[], owner: CapturedElement): Node | undefined {
    const pieces = this.piecesOf(items, owner);
    const first = pieces.findIndex(({ piece }) => piece.text.trim() !== "");
    let last = -1;
    pieces.forEach(({ piece }, index) => {
      if (piece.text.trim() !== "") last = index;
    });
    if (first === -1) return undefined;
    const kept = pieces.slice(first, last + 1).map(({ piece, element }, index, all) => {
      let text = piece.text.replace(/[ \t]+/g, " ");
      if (index === 0) text = text.trimStart();
      if (index === all.length - 1) text = text.trimEnd();
      return { piece: { ...piece, text }, element };
    });
    const align = this.alignOf(owner);
    const clamp = Number(owner.style["-webkit-line-clamp"]);
    const parts: { piece: Piece; element: CapturedElement; space: boolean }[] = [];
    let space = false;
    for (const { piece, element } of kept) {
      if (piece.text.trim() === "") {
        space = parts.length > 0;
        continue;
      }
      const leads = /^\s/.test(piece.text);
      parts.push({ piece: { ...piece, text: piece.text.trim() }, element, space: parts.length > 0 && (space || leads) });
      space = /\s$/.test(piece.text);
    }
    const spaced = parts.slice(1).map((part) => part.space);
    const allSpaced = spaced.length > 0 && spaced.every(Boolean);
    const nodes: Node[] = [];
    parts.forEach(({ piece, element }, index) => {
      const style = this.styleOf(element);
      if (!style) return;
      const one = parts.length === 1;
      if (piece.fact) {
        if ((element.style["text-transform"] ?? "none") !== "none")
          this.problem(element, `text-transform changes how ${piece.fact} is written: a fact is shown exactly as eBill writes it`, "text-transform");
        const field: FieldNode = { type: "field", fact: piece.fact, style, ...(piece.format && { format: piece.format }), ...(align && one && { align }) };
        nodes.push(field);
        return;
      }
      const before = !allSpaced && parts[index]?.space && parts[index - 1]?.piece.fact !== undefined ? " " : "";
      const after = !allSpaced && parts[index + 1]?.space ? " " : "";
      const text: TextNode = {
        type: "text",
        words: this.wordsKey(`${before}${piece.text}${after}`),
        style,
        ...(align && one && { align }),
        ...(clamp > 0 && one && { maxLines: clamp }),
      };
      nodes.push(text);
    });
    if (nodes.length === 0) return undefined;
    if (nodes.length === 1) return nodes[0];
    const justify = align;
    const gap = allSpaced ? round(px(owner.style["font-size"]) * 0.28) : undefined;
    const row: FrameNode = {
      type: "frame",
      layout: "stack",
      direction: "row",
      wrap: true,
      align: "baseline",
      ...(gap && { gap }),
      ...(justify && { justify }),
      children: nodes,
    };
    return row;
  }

  // ---- Elements ----

  /** Refuses what an element's CSS asks that the template format cannot carry. */
  private refuse(element: CapturedElement): void {
    for (const [property, refused, reason] of UNSUPPORTED) if (refused(element.style[property] ?? "")) this.problem(element, reason, property);
    if (element.generated) this.problem(element, "::before and ::after content is not carried: write the words in the HTML", "content");
    if (["input", "button", "select", "textarea", "iframe", "video", "audio", "canvas", "object", "embed"].includes(element.tag))
      this.problem(element, `a <${element.tag}> is not carried: a template draws a document, and has no controls or media`);
  }

  private isInline(child: CapturedElement | CapturedText): boolean {
    if (child.kind === "text") return true;
    return (
      (child.style.display ?? "") === "inline" &&
      child.tag !== "img" &&
      child.tag !== "svg" &&
      !this.binding?.slots.has(child) &&
      !this.binding?.rich.has(child)
    );
  }

  private decorated(element: CapturedElement): boolean {
    const borders = this.bordersOf(element);
    return (
      this.fillOf(element) !== undefined ||
      borders.border !== undefined ||
      borders.borders !== undefined ||
      this.padding(element) !== undefined ||
      this.radiusOf(element) !== undefined ||
      px(element.style.opacity ?? "1") < 1 ||
      ["px", "%"].some((unit) => (element.typed.width ?? "auto").endsWith(unit) || (element.typed.height ?? "auto").endsWith(unit))
    );
  }

  private sizeValue(value: string | undefined): Size["width"] {
    if (!value || value === "auto" || value === "none") return undefined;
    if (value.endsWith("px")) return round(px(value));
    if (value.endsWith("%")) return percent(px(value));
    if (value.includes("content")) return "hug";
    return undefined;
  }

  /** Sizes, opacity and grid placement: what any node takes from its element; aligned by itself, in a frame of its own. */
  private common(node: Node, element: CapturedElement, parent: CapturedElement | undefined): Node {
    const display = parent?.style.display ?? "block";
    const inTable = display.startsWith("table") && (element.style.display ?? "").startsWith("table");
    const size: Size = { ...node.size };
    if (!inTable) {
      const width = this.sizeValue(element.typed.width);
      const height = this.sizeValue(element.typed.height);
      if (width !== undefined) size.width = width;
      if (height !== undefined) size.height = height;
      for (const [key, typed] of [
        ["minWidth", "min-width"],
        ["maxWidth", "max-width"],
        ["minHeight", "min-height"],
        ["maxHeight", "max-height"],
      ] as const) {
        const value = element.typed[typed] ?? "auto";
        if (value.endsWith("px") && px(value) > 0) size[key] = round(px(value));
      }
    }
    const row = display.includes("flex") && (parent?.style["flex-direction"] ?? "row").startsWith("row");
    if (display.includes("flex") && px(element.style["flex-grow"]) > 0) size[row ? "width" : "height"] = "fill";
    if (Object.keys(size).length > 0) node.size = size;
    const opacity = px(element.style.opacity ?? "1");
    if (opacity < 1) {
      if (node.type === "frame" || node.type === "shape") node.opacity = round(opacity);
      else this.problem(element, "opacity on text is not carried: give the text a lighter colour", "opacity");
    }
    if (display.includes("grid")) {
      const line = (start: string | undefined, end: string | undefined): { at?: number; span?: number } | undefined => {
        const from = Number(start);
        const spanned = /span (\d+)/.exec(end ?? "")?.[1] ?? /span (\d+)/.exec(start ?? "")?.[1];
        const to = Number(end);
        if (Number.isInteger(from) && from > 0) {
          const span = Number.isInteger(to) && to > from ? to - from : Number(spanned ?? 1);
          return { at: from, ...(span > 1 && { span }) };
        }
        if (spanned) return { span: Number(spanned) };
        if ((start && start !== "auto" && !start.includes("span")) || (end && end !== "auto" && !end.includes("span") && !Number.isInteger(Number(end))))
          this.problem(element, "named grid lines are not carried: place grid items by line numbers", "grid-column");
        return undefined;
      };
      const column = line(element.typed["grid-column-start"], element.typed["grid-column-end"]);
      const gridRow = line(element.typed["grid-row-start"], element.typed["grid-row-end"]);
      const cell: NonNullable<Node["cell"]> = {
        ...(column?.at !== undefined && { column: column.at }),
        ...(column?.span !== undefined && { columnSpan: column.span }),
        ...(gridRow?.at !== undefined && { row: gridRow.at }),
        ...(gridRow?.span !== undefined && { rowSpan: gridRow.span }),
      };
      if (Object.keys(cell).length > 0) node.cell = cell;
    }
    const self = (
      { "flex-start": "start", start: "start", center: "centre", "flex-end": "end", end: "end" } as Record<string, "start" | "centre" | "end" | undefined>
    )[element.style["align-self"] ?? "auto"];
    if (self && self !== "start" && (display.includes("flex") || display.includes("grid"))) return this.aligned(node, row ? "column" : "row", self);
    return node;
  }

  /** `node` set to one side of its parent's cross axis: a frame of its own across that axis, its content at that side. */
  private aligned(node: Node, direction: "row" | "column", to: "start" | "centre" | "end"): Node {
    const { cell, place, ...inner } = node;
    const frame: FrameNode = {
      type: "frame",
      layout: "stack",
      direction,
      justify: to,
      ...(cell && { cell }),
      ...(place && { place }),
      children: [inner],
    };
    return frame;
  }

  /** The element's node, or nothing when it draws nothing. Absolute and fixed elements are placed. */
  build(element: CapturedElement, parent: CapturedElement | undefined): Node | undefined {
    this.refuse(element);
    const position = element.style.position ?? "static";
    const slot = this.binding?.slots.get(element);
    const rich = this.binding?.rich.get(element);
    let node: Node | undefined;
    if (slot) {
      node = this.common({ type: "slot", slot, size: { width: this.box(element, "width"), height: this.box(element, "height") } }, element, parent);
    } else if (rich) {
      const styles = this.richStyles(element);
      const style = this.styleOf(this.find(element, ["p"]) ?? element);
      node =
        rich === "body"
          ? { type: "slot", slot: "body", styles: { ...(style && { paragraph: style }), ...styles } }
          : { type: "field", fact: "document.notes", ...(style && { style }), styles };
      node = this.common(node, element, parent);
    } else if (element.tag === "img") {
      this.problem(
        element,
        'an image is not carried: draw art as shapes (inline SVG). The sender\'s logo is "sample-logo.png", a letter\'s signature "sample-signature.svg"',
      );
      return undefined;
    } else if (element.tag === "svg") node = this.svg(element, parent);
    else {
      const transform = element.style.transform ?? "none";
      const empty = !element.children.some((child) => child.kind === "element" || child.text.trim() !== "");
      if (transform !== "none" && !empty)
        this.problem(element, "a transform on something holding text or other elements is not carried: transforms are for shapes", "transform");
      if (empty) node = this.decoration(element, parent);
      else if (element.children.every((child) => this.isInline(child)) && !this.decorated(element)) {
        const inline = this.inline(element.children, element);
        node = inline && this.common(inline, element, parent);
      } else node = this.frame(element, parent);
    }
    if (!node) return undefined;
    this.nodes.set(element, node);
    if (position === "relative" && SIDES.some((side) => (element.typed[side] ?? "auto") !== "auto" && px(element.typed[side]) !== 0))
      this.problem(element, "an offset on a relatively positioned element is not carried: use margin or padding, or position it absolutely", "position");
    if (position === "absolute") {
      const place = this.placeOf(element, parent);
      if (place) node.place = place;
    }
    return node;
  }

  private find(element: CapturedElement, tags: string[]): CapturedElement | undefined {
    const queue = [...element.children];
    for (let next = queue.shift(); next; next = queue.shift()) {
      if (next.kind !== "element") continue;
      if (tags.includes(next.tag)) return next;
      queue.push(...next.children);
    }
    return undefined;
  }

  /** Markdown's styles, as the design drew the sample's: its headings, lists, and the faces of its bold and italic words. */
  private richStyles(element: CapturedElement): NonNullable<FieldNode["styles"]> {
    const heading = this.find(element, ["h1", "h2", "h3", "h4", "h5", "h6"]);
    const item = this.find(element, ["li"]);
    const bold = this.find(element, ["strong", "b"]);
    const italic = this.find(element, ["em", "i"]);
    for (const list of [this.find(element, ["ul"]), this.find(element, ["ol"])])
      if (
        list &&
        (list.style["list-style-type"] ?? "none") !== "none" &&
        list.tag === "ul" &&
        !["disc", "circle", "none"].includes(list.style["list-style-type"] ?? "")
      )
        this.problem(list, "eBill draws a list's bullets as small circles: list-style-type is not carried", "list-style-type");
    const h = heading && this.styleOf(heading);
    const l = item && this.styleOf(item);
    const b = bold && this.faceOf(bold);
    const i = italic && this.faceOf(italic);
    return { ...(h && { heading: h }), ...(l && { list: l }), ...(b && { bold: b }), ...(i && { italic: i }) };
  }

  private placeOf(element: CapturedElement, parent: CapturedElement | undefined): Place | undefined {
    let holder: CapturedElement | undefined = parent;
    while (holder && (holder.style.position ?? "static") === "static" && holder.tag !== "body") holder = this.binding?.parents.get(holder);
    let to: Place["to"] = "page";
    if (holder && holder.tag !== "body" && holder === parent) to = "parent";
    else if (holder && holder.tag !== "body") {
      let id = this.ids.get(holder);
      if (!id) {
        id = `box${String(this.ids.size + 1)}`;
        this.ids.set(holder, id);
      }
      to = `#${id}`;
    }
    const place: Place = { to };
    const page = PAGE_SIZES[this.config.size];
    for (const side of SIDES) {
      const value = element.typed[side] ?? "auto";
      if (value.endsWith("px")) place[side] = round(px(value));
      else if (value.endsWith("%")) {
        if (to === "page") place[side] = round((px(value) / 100) * (side === "top" || side === "bottom" ? page.height : page.width));
        else this.problem(element, "an offset in % from anything but the page is not carried: give it in px", side);
      }
    }
    return place;
  }

  /** An element with nothing in it: an empty frame (a band, a rule, a spacer), or with a transform, a shape. */
  private decoration(element: CapturedElement, parent: CapturedElement | undefined): Node | undefined {
    const fill = this.fillOf(element);
    const { border, borders } = this.bordersOf(element);
    const radius = this.radiusOf(element);
    const transform = element.style.transform ?? "none";
    if (transform !== "none") {
      const matrix = this.matrixOf(element);
      if (borders) this.problem(element, "a transformed shape's border is the same on every side: give it one border", "border");
      const width = this.box(element, "width");
      const height = this.box(element, "height");
      const corners = typeof radius === "number" ? [radius, radius, radius, radius] : radius;
      const round_ = corners?.every((corner) => corner >= Math.min(width, height) / 2 - 0.5);
      if (fill === undefined && border === undefined) return undefined;
      const shape: ShapeNode = {
        type: "shape",
        shape: round_ ? "ellipse" : "rect",
        size: { width, height },
        ...(fill && { fill }),
        ...(border && {
          stroke: border.colour,
          strokeWidth: border.width,
          ...(border.style === "dashed" && { dash: [border.width * 3, border.width * 2] as [number, number] }),
        }),
        ...(radius !== undefined && !round_ && { radius }),
        ...(matrix && Object.keys(matrix).length > 0 && { transform: matrix }),
      };
      return this.common(shape, element, parent);
    }
    const node: FrameNode = {
      type: "frame",
      layout: "stack",
      children: [],
      ...(fill && { fill }),
      ...(border && { border }),
      ...(borders && { borders }),
      ...(radius !== undefined && { radius }),
    };
    const built = this.common(node, element, parent);
    // An empty block draws at its declared size: a rule across its parent, a band of its own height.
    node.size ??= {};
    node.size.height ??= this.box(element, "height");
    if (fill === undefined && border === undefined && borders === undefined && node.size.height === 0) return undefined;
    return built;
  }

  /** The element's CSS transform, about its centre, as eBill's rotate, skew, scale and flip. */
  private matrixOf(element: CapturedElement): NonNullable<ShapeNode["transform"]> | undefined {
    const match = /matrix\(([^)]+)\)/.exec(element.style.transform ?? "");
    if (!match) {
      this.problem(element, "3D transforms are not carried: rotate, scale, skew or flip in 2D", "transform");
      return undefined;
    }
    const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = (match[1] ?? "").split(",").map(Number);
    const [ox = 0, oy = 0] = (element.style["transform-origin"] ?? "").split(/\s+/).map(px);
    // About the element's own centre: what is left of a transform about another point is a move, which eBill does not carry.
    const dx = ox - this.box(element, "width") / 2;
    const dy = oy - this.box(element, "height") / 2;
    const { transform, moved } = transformOf([a, b, c, d, e + dx - (a * dx + c * dy), f + dy - (b * dx + d * dy)]);
    if (moved)
      this.problem(element, "a translate, or a transform about another point than the centre, is not carried: place the shape with position", "transform");
    return transform;
  }

  /** Inline SVG: each shape a path in the SVG's own coordinates, all of them in a free frame the SVG's size. */
  private svg(element: CapturedElement, parent: CapturedElement | undefined): Node {
    const width = this.box(element, "width");
    const height = this.box(element, "height");
    const box = (element.attributes?.viewBox ?? `0 0 ${String(width)} ${String(height)}`).split(/[\s,]+/).map(Number);
    if ((box[0] ?? 0) !== 0 || (box[1] ?? 0) !== 0) this.problem(element, 'an SVG\'s viewBox starts at "0 0": move its shapes there');
    const positive = (value: number | undefined, fallback: number) => (value !== undefined && value > 0 ? value : fallback > 0 ? fallback : 1);
    const viewBox: [number, number] = [positive(box[2], width), positive(box[3], height)];
    const matrix = (element.style.transform ?? "none") !== "none" ? this.matrixOf(element) : undefined;
    const children: Node[] = [];
    const visit = (shape: CapturedElement): void => {
      if (shape.tag === "g") {
        if ((shape.style.transform ?? "none") !== "none")
          this.problem(shape, "a transform inside an SVG is not carried: put it on the <svg> element, or work it into the coordinates", "transform");
        for (const child of shape.children) if (child.kind === "element") visit(child);
        return;
      }
      if (shape.tag === "text" || shape.tag === "tspan") {
        this.problem(shape, "text inside an SVG is not carried: words are written in the HTML, where eBill can check them");
        return;
      }
      if (shape.tag === "image" || shape.tag === "use" || shape.tag === "foreignobject") {
        this.problem(shape, `an SVG <${shape.tag}> is not carried: draw the shape itself`);
        return;
      }
      if ((shape.style.transform ?? "none") !== "none")
        this.problem(shape, "a transform inside an SVG is not carried: put it on the <svg> element, or work it into the coordinates", "transform");
      const d = this.pathOf(shape);
      if (d === undefined) return;
      const fillCss = shape.style.fill ?? "none";
      if (fillCss.startsWith("url(") || (shape.style.stroke ?? "").startsWith("url(")) {
        this.problem(shape, "SVG gradients and patterns are not carried: use a CSS gradient on an element", "fill");
        return;
      }
      const fillOpacity = px(shape.style["fill-opacity"] ?? "1");
      const fill =
        fillCss === "none" ? undefined : this.colour(fillOpacity < 1 ? fillCss.replace(/rgb\(([^)]+)\)/, `rgba($1, ${String(fillOpacity)})`) : fillCss);
      const strokeCss = shape.style.stroke ?? "none";
      const strokeWidth = round(px(shape.style["stroke-width"]));
      const stroke = strokeCss === "none" || strokeWidth === 0 ? undefined : this.colour(strokeCss);
      const dashes = (shape.style["stroke-dasharray"] ?? "none") === "none" ? undefined : (shape.style["stroke-dasharray"] ?? "").split(/[\s,]+/).map(px);
      if (dashes && (dashes.length !== 2 || dashes[0] !== dashes[0])) {
        if (dashes.length !== 2 && !(dashes.length === 1 || (dashes.length === 4 && dashes[0] === dashes[2] && dashes[1] === dashes[3])))
          this.problem(shape, "a dash is one length and one gap: write stroke-dasharray as two numbers", "stroke-dasharray");
      }
      if (fill === undefined && stroke === undefined) return;
      const node: ShapeNode = {
        type: "shape",
        shape: "path",
        d,
        viewBox,
        at: { x: 0, y: 0 },
        size: { width, height },
        ...(fill && { fill }),
        ...(stroke && { stroke, strokeWidth }),
        ...(stroke && dashes && { dash: [round(dashes[0] ?? 0), round(dashes[1] ?? dashes[0] ?? 0)] as [number, number] }),
        ...(matrix && Object.keys(matrix).length > 0 && { transform: matrix }),
      };
      children.push(node);
    };
    for (const child of element.children) if (child.kind === "element") visit(child);
    return this.common({ type: "frame", layout: "free", size: { width, height }, children }, element, parent);
  }

  /** An SVG shape as path commands, in its SVG's coordinates. */
  private pathOf(shape: CapturedElement): string | undefined {
    const at = (name: string): number => Number(shape.attributes?.[name] ?? 0);
    const n = (value: number): string => String(round(value));
    switch (shape.tag) {
      case "path":
        return shape.attributes?.d ?? "";
      case "rect": {
        const [x, y, w, h] = [at("x"), at("y"), at("width"), at("height")];
        return `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`;
      }
      case "circle":
      case "ellipse": {
        const cx = at("cx");
        const cy = at("cy");
        const rx = shape.tag === "circle" ? at("r") : at("rx");
        const ry = shape.tag === "circle" ? at("r") : at("ry");
        const k = 0.5523;
        return `M${n(cx + rx)} ${n(cy)}C${n(cx + rx)} ${n(cy + k * ry)} ${n(cx + k * rx)} ${n(cy + ry)} ${n(cx)} ${n(cy + ry)}C${n(cx - k * rx)} ${n(cy + ry)} ${n(cx - rx)} ${n(cy + k * ry)} ${n(cx - rx)} ${n(cy)}C${n(cx - rx)} ${n(cy - k * ry)} ${n(cx - k * rx)} ${n(cy - ry)} ${n(cx)} ${n(cy - ry)}C${n(cx + k * rx)} ${n(cy - ry)} ${n(cx + rx)} ${n(cy - k * ry)} ${n(cx + rx)} ${n(cy)}Z`;
      }
      case "line":
        return `M${n(at("x1"))} ${n(at("y1"))}L${n(at("x2"))} ${n(at("y2"))}`;
      case "polygon":
      case "polyline": {
        const points = (shape.attributes?.points ?? "")
          .trim()
          .split(/[\s,]+/)
          .map(Number);
        const pairs: string[] = [];
        for (let i = 0; i + 1 < points.length; i += 2) pairs.push(`${n(points[i] ?? 0)} ${n(points[i + 1] ?? 0)}`);
        return `M${pairs.join("L")}${shape.tag === "polygon" ? "Z" : ""}`;
      }
      default:
        this.problem(shape, `an SVG <${shape.tag}> is not carried: use path, rect, circle, ellipse, line, polygon or polyline`);
        return undefined;
    }
  }

  /** A grid's tracks as the CSS wrote them. */
  private tracks(element: CapturedElement, value: string | undefined, property: string): Track[] | undefined {
    if (!value || value === "none") return undefined;
    const one = (part: string): Track | undefined => {
      if (part.endsWith("px")) return round(px(part));
      if (/^\d+(\.\d+)?%$/.test(part)) return percent(px(part));
      if (/^\d+(\.\d+)?fr$/.test(part)) return `${String(round(px(part)))}fr` as Track;
      if (part === "auto") return "auto";
      const minmax = /^minmax\((.+),(.+)\)$/.exec(part);
      if (minmax) {
        const min = one((minmax[1] ?? "").trim());
        const max = one((minmax[2] ?? "").trim());
        if (min !== undefined && max !== undefined && typeof min !== "object" && typeof max !== "object") return { min, max };
      }
      this.problem(element, `the grid track "${part}" is not carried: use px, %, fr, auto or minmax()`, property);
      return undefined;
    };
    const out: Track[] = [];
    for (const part of splitTop(value.replace(/\[[^\]]*\]/g, " "), " ")) {
      const repeat = /^repeat\((\d+),\s*(.+)\)$/.exec(part);
      if (repeat) {
        for (let i = 0; i < Number(repeat[1]); i++) for (const inner of splitTop(repeat[2] ?? "", " ")) out.push(one(inner) ?? "auto");
      } else if (part.startsWith("repeat(")) {
        this.problem(element, "auto-fill and auto-fit tracks are not carried: give the number of tracks", property);
        return undefined;
      } else out.push(one(part) ?? "auto");
    }
    return out;
  }

  /** An element holding others: a stack, a grid, or a table's row. */
  private frame(element: CapturedElement, parent: CapturedElement | undefined): Node {
    const display = element.style.display ?? "block";
    const fill = this.fillOf(element);
    const borders = this.bordersOf(element);
    const radius = this.radiusOf(element);
    const padding = this.padding(element);
    const frame: FrameNode = {
      type: "frame",
      layout: "stack",
      children: [],
      ...(padding !== undefined && { padding }),
      ...(fill && { fill }),
      ...borders,
      ...(radius !== undefined && { radius }),
    };
    if ((element.style["break-inside"] ?? "auto") === "avoid" || (element.style["page-break-inside"] ?? "auto") === "avoid") frame.keepTogether = true;
    if (display === "list-item" && (element.style["list-style-type"] ?? "none") !== "none")
      this.problem(element, "list markers are not carried: set list-style: none and draw the marker as words or a shape", "list-style-type");

    const flex = display === "flex" || display === "inline-flex";
    const grid = display === "grid" || display === "inline-grid";
    const row = flex && (element.style["flex-direction"] ?? "row").startsWith("row");
    if (flex) {
      frame.direction = row ? "row" : "column";
      if ((element.style["flex-wrap"] ?? "nowrap") !== "nowrap") frame.wrap = true;
      const main = round(px(element.style[row ? "column-gap" : "row-gap"]));
      const cross = round(px(element.style[row ? "row-gap" : "column-gap"]));
      if (main > 0) frame.gap = main;
      if (frame.wrap && cross > 0 && cross !== main) {
        if (row) frame.rowGap = cross;
        else frame.columnGap = cross;
      }
      const align = (
        {
          "flex-start": "start",
          start: "start",
          center: "centre",
          "flex-end": "end",
          end: "end",
          baseline: "baseline",
          stretch: "stretch",
          normal: "stretch",
        } as Record<string, FrameNode["align"]>
      )[element.style["align-items"] ?? "normal"];
      if (align && align !== "stretch") frame.align = align;
      const justifyCss = element.style["justify-content"] ?? "normal";
      const justify = (
        {
          "flex-start": "start",
          start: "start",
          normal: "start",
          center: "centre",
          "flex-end": "end",
          end: "end",
          "space-between": "between",
          "space-around": "around",
        } as Record<string, FrameNode["justify"]>
      )[justifyCss];
      if (!justify)
        this.problem(element, `justify-content: ${justifyCss} is not carried: use start, center, end, space-between or space-around`, "justify-content");
      else if (justify !== "start") frame.justify = justify;
    } else if (grid) {
      frame.layout = "grid";
      const columns = this.tracks(element, element.typed["grid-template-columns"], "grid-template-columns");
      const rows = this.tracks(element, element.typed["grid-template-rows"], "grid-template-rows");
      if (columns) frame.columns = columns;
      if (rows) frame.rows = rows;
      const rowGap = round(px(element.style["row-gap"]));
      const columnGap = round(px(element.style["column-gap"]));
      if (rowGap > 0 && rowGap === columnGap) frame.gap = rowGap;
      else {
        if (rowGap > 0) frame.rowGap = rowGap;
        if (columnGap > 0) frame.columnGap = columnGap;
      }
      const align = ({ start: "start", center: "centre", end: "end", baseline: "baseline" } as Record<string, FrameNode["align"]>)[
        element.style["align-items"] ?? "normal"
      ];
      if (align) frame.align = align;
    } else if (display === "table-row") {
      frame.layout = "grid";
      // The table's columns as its first row declares them: a width in px or % kept, any other column a share of what
      // is left. Never the widths the browser measured, which differ with each machine's text rendering.
      const cellsOf = (one: CapturedElement): CapturedElement[] => one.children.filter((child): child is CapturedElement => child.kind === "element");
      let table: CapturedElement | undefined = parent;
      while (table && (table.style.display ?? "") !== "table") table = this.binding?.parents.get(table);
      const firstRow = (from: CapturedElement | undefined): CapturedElement | undefined => {
        for (const child of from?.children ?? []) {
          if (child.kind !== "element") continue;
          if (child.style.display === "table-row") return child;
          const inner = firstRow(child);
          if (inner) return inner;
        }
        return undefined;
      };
      const own = cellsOf(element);
      const declaring = cellsOf(firstRow(table) ?? element);
      const cells = declaring.length === own.length ? declaring : own;
      frame.columns = cells.map((cell): Track => {
        const width = cell.typed.width ?? "auto";
        if (width.endsWith("px")) return this.box(cell, "width", width);
        return width.endsWith("%") ? percent(px(width)) : "1fr";
      });
    }

    // The children, a run of inline content at a time; a list's rows as one repeat.
    const repeat = this.repeatOf.get(element);
    const items: { node: Node; source?: CapturedElement }[] = [];
    let run: (CapturedText | CapturedElement)[] = [];
    const flush = (): void => {
      const node = this.inline(run, element);
      if (node) items.push({ node });
      run = [];
    };
    for (const child of element.children) {
      if (this.isInline(child)) {
        run.push(child);
        continue;
      }
      flush();
      if (child.kind === "text") continue;
      if (this.absorbed.has(child)) continue;
      if ((child.style.position ?? "static") === "fixed") {
        this.region(child, element);
        continue;
      }
      if (child === repeat?.rows[0]) {
        items.push({ node: this.repeat(repeat), source: child });
        continue;
      }
      if (repeat?.rows.includes(child) || child === repeat?.header) continue;
      const node = this.build(child, element);
      if (node) items.push({ node, source: child });
    }
    flush();

    // The space between blocks, from the margins as written.
    const flowing = items.filter((item) => item.node.place === undefined);
    // Decoration pinned to the page (the body) is page art: drawn on every page, as a rail down the page's edge should be.
    const placed: Node[] = [];
    for (const item of items.filter((one) => one.node.place !== undefined)) {
      if (item.node.place?.to === "page" && boundOf(item.node).length === 0) this.regions.art.push(item.node);
      else placed.push(item.node);
    }
    if (!flex && !grid && display !== "table-row") {
      frame.direction = "column";
      const margin = (item: (typeof flowing)[number] | undefined, side: "top" | "bottom"): number =>
        item?.source ? px(item.source.typed[`margin-${side}`]) : 0;
      const collapse = (a: number, b: number): number => (a >= 0 && b >= 0 ? Math.max(a, b) : a < 0 && b < 0 ? Math.min(a, b) : a + b);
      const gaps = flowing.slice(1).map((item, index) => round(collapse(margin(flowing[index], "bottom"), margin(item, "top"))));
      const lead = round(margin(flowing[0], "top"));
      const trail = round(margin(flowing.at(-1), "bottom"));
      if ([...gaps, lead, trail].some((gap) => gap < 0))
        this.problem(element, "a negative margin is not carried: place overlapping decoration with position: absolute", "margin");
      const same = gaps.every((one) => one === gaps[0]);
      const gap = same ? Math.max(0, gaps[0] ?? 0) : 0;
      if (gap > 0) frame.gap = gap;
      const spacer = (height: number): Node => ({ type: "frame", layout: "stack", size: { height }, children: [] });
      const spaced: Node[] = [];
      flowing.forEach((item, index) => {
        const extra = index === 0 ? lead : same ? 0 : (gaps[index - 1] ?? 0);
        if (extra > 0) spaced.push(spacer(extra));
        spaced.push(this.margins(item, "column"));
      });
      if (trail > 0 && flowing.length > 0) spaced.push(spacer(trail));
      frame.children = [...spaced, ...placed];
    } else if (flex) {
      const children: Node[] = [];
      for (const item of flowing) {
        if (!item.source) {
          children.push(item.node);
          continue;
        }
        const [before, after] = row ? (["margin-left", "margin-right"] as const) : (["margin-top", "margin-bottom"] as const);
        const spacer = (value: string | undefined): Node | undefined =>
          value === "auto"
            ? { type: "frame", layout: "stack", size: { [row ? "width" : "height"]: "fill" }, children: [] }
            : px(value) > 0.5
              ? { type: "frame", layout: "stack", size: { [row ? "width" : "height"]: round(px(value)) }, children: [] }
              : undefined;
        const lead = spacer(item.source.typed[before]);
        const trail = spacer(item.source.typed[after]);
        if (lead) children.push(lead);
        children.push(this.margins(item, row ? "row" : "column"));
        if (trail) children.push(trail);
      }
      frame.children = [...children, ...placed];
    } else {
      for (const item of flowing) {
        if (item.source && (["margin-top", "margin-right", "margin-bottom", "margin-left"] as const).some((side) => px(item.source?.typed[side]) !== 0))
          this.problem(item.source, "margins on grid and table items are not carried: use the grid's gap, or padding", "margin");
      }
      frame.children = [
        ...flowing.map((item) => {
          const justify = item.source?.style["justify-self"] ?? "auto";
          const to = ({ end: "end", right: "end", "flex-end": "end", center: "centre" } as Record<string, "end" | "centre">)[justify];
          return grid && to ? this.aligned(item.node, "row", to) : item.node;
        }),
        ...placed,
      ];
    }
    return this.common(frame, element, parent);
  }

  /** A block's cross-axis margins: `auto` centres or ends it; a length is padding around it. */
  private margins(item: { node: Node; source?: CapturedElement }, axis: "row" | "column"): Node {
    const source = item.source;
    if (!source || item.node.place !== undefined) return item.node;
    const [a, b] = axis === "column" ? (["margin-left", "margin-right"] as const) : (["margin-top", "margin-bottom"] as const);
    const first = source.typed[a] ?? "0px";
    const second = source.typed[b] ?? "0px";
    if (first === "auto" || second === "auto")
      return this.aligned(
        item.node,
        axis === "column" ? "row" : "column",
        first === "auto" && second === "auto" ? "centre" : first === "auto" ? "end" : "start",
      );
    if (px(first) === 0 && px(second) === 0) return item.node;
    if (px(first) < 0 || px(second) < 0) {
      this.problem(source, "negative margins are not carried: place overlapping decoration with position: absolute", "margin");
      return item.node;
    }
    const padding: Box4 = axis === "column" ? [0, round(px(second)), 0, round(px(first))] : [round(px(first)), 0, round(px(second)), 0];
    return { type: "frame", layout: "stack", padding, children: [item.node] };
  }

  // ---- Lists ----

  /** The element a text of a row is in. */
  private ownerOf(text: CapturedText): CapturedElement | undefined {
    return this.binding?.parents.get(text);
  }

  /** The first element of `row` that is a cell (`td`, a grid or flex item), or the row itself. */
  private firstCell(row: CapturedElement): CapturedElement {
    return row.children.find((child): child is CapturedElement => child.kind === "element") ?? row;
  }

  /** A list's rows as one repeat over the document's list: eBill draws its columns, the design gives their look. */
  private repeat(found: RepeatFound): RepeatNode {
    const [first, second] = found.rows;
    const styleOfText = (test: (cell: Cell | "anchor") => boolean): string | undefined => {
      for (const [text, cell] of found.cells) {
        if (!first || !test(cell) || !this.binding?.parents.get(text)) continue;
        let inFirst = false;
        for (let at = this.binding.parents.get(text); at; at = this.binding.parents.get(at)) if (at === first) inFirst = true;
        const owner = this.ownerOf(text);
        if (inFirst && owner) return this.styleOf(owner);
      }
      return undefined;
    };
    const isCell = (cell: Cell | "anchor"): cell is Cell => cell !== "anchor";
    const cells: NonNullable<RepeatNode["cells"]> = {};
    const totals = found.list === "totals";
    const keyed = found.list === "identifiers" || found.list === "yearToDate";
    if (totals) {
      const body = styleOfText((cell) => isCell(cell) && !cell.amount);
      // The totals' rows are found in any row: the first is the subtotal's or the tax's, the last the total's.
      const total = [...found.cells].find(([, cell]) => isCell(cell) && cell.amount)?.[0];
      const totalOwner = total && this.ownerOf(total);
      const figures = totalOwner ? this.styleOf(totalOwner) : undefined;
      if (body) cells.body = body;
      if (figures) cells.figures = figures;
    } else if (keyed) {
      const values = styleOfText((cell) => cell === "anchor");
      if (values) cells[found.list === "yearToDate" ? "figures" : "body"] = values;
    } else {
      const body = styleOfText((cell) => cell === "anchor");
      const figures = styleOfText((cell) => isCell(cell) && cell.numeric && !cell.amount);
      const amount = styleOfText((cell) => isCell(cell) && cell.amount);
      if (body) cells.body = body;
      if (figures) cells.figures = figures;
      if (amount && amount !== figures) cells.amount = amount;
      if (figures) this.figureStyles.push(figures);
      // Words in a row that are not the document's: eBill draws each row from the document's own columns.
      for (const row of found.rows) this.strayWords(row, found);
    }
    if (found.header) {
      const text = this.firstText(found.header);
      const owner = text && this.ownerOf(text);
      const header = owner && this.styleOf(owner);
      if (header) cells.header = header;
      const headerFill = this.fillOf(found.header) ?? this.fillOf(this.firstCell(found.header));
      if (headerFill) cells.headerFill = headerFill;
    }
    if (first) {
      const cell = this.firstCell(first);
      const padding = this.padding(cell) ?? (cell === first ? undefined : this.padding(first));
      if (padding !== undefined) cells.padding = padding;
    }
    const node: RepeatNode = { type: "repeat", list: found.list };
    if (found.header) node.header = true;
    if (!totals && !keyed) {
      const rowFill = (row: CapturedElement | undefined) => (row ? (this.fillOf(row) ?? this.fillOf(this.firstCell(row))) : undefined);
      const stripe = rowFill(second);
      if (second && JSON.stringify(stripe) !== JSON.stringify(rowFill(first)) && stripe !== undefined) node.stripes = stripe;
    }
    const ruled = totals ? found.rows.at(-1) : first;
    if (ruled) {
      const side = totals ? "top" : "bottom";
      const rule = this.sidesOf(ruled)[side] ?? this.sidesOf(this.firstCell(ruled))[side];
      if (rule)
        node.rules = { colour: rule.colour, width: rule.width, ...(rule.style === "dashed" && { dash: [rule.width * 3, rule.width * 2] as [number, number] }) };
    }
    if (totals) node.layout = "stack";
    else if (keyed) {
      const direction = found.container.style["flex-direction"] ?? "row";
      const inline = (found.container.style.display ?? "").includes("flex") && direction.startsWith("row");
      node.layout = inline ? "inline" : "stack";
    }
    if (Object.keys(cells).length > 0) node.cells = cells;
    return node;
  }

  private firstText(element: CapturedElement): CapturedText | undefined {
    for (const child of element.children) {
      if (child.kind === "text" && child.text.trim() !== "") return child;
      if (child.kind === "element") {
        const inner = this.firstText(child);
        if (inner) return inner;
      }
    }
    return undefined;
  }

  private strayWords(row: CapturedElement, found: RepeatFound): void {
    const visit = (element: CapturedElement): void => {
      for (const child of element.children) {
        if (child.kind === "element") visit(child);
        else if (child.text.trim() !== "" && !found.cells.has(child) && /\p{L}|\p{N}/u.test(child.text))
          this.problem(
            element,
            `"${child.text.trim().slice(0, 40)}" in a row of ${found.list} is not carried: eBill draws each row from the document's own columns, and names them`,
          );
      }
    };
    visit(row);
  }

  /**
   * A page region as eBill lays it out: inside the page's margins (the body's padding), where the design's fixed element
   * reaches the page's edge. Its padding is what is left of it once the margins are taken out.
   */
  private inMargins(node: Node, edge: "top" | "bottom"): Node {
    if (node.type !== "frame") return node;
    const margin = this.pageMargin;
    const padding =
      node.padding === undefined ? [0, 0, 0, 0] : typeof node.padding === "number" ? [node.padding, node.padding, node.padding, node.padding] : node.padding;
    if (typeof padding === "string") return node;
    const [top = 0, right = 0, bottom = 0, left = 0] = padding;
    const less = (value: number, by: number) => Math.max(0, round(value - by));
    const inner: Box4 = [
      edge === "top" ? less(top, margin[0]) : top,
      less(right, margin[1]),
      edge === "bottom" ? less(bottom, margin[2]) : bottom,
      less(left, margin[3]),
    ];
    const rest: FrameNode = { ...node };
    delete rest.padding;
    return inner.every((value) => value === 0) ? rest : { ...rest, padding: inner };
  }

  /** A `position: fixed` element: the page's header or footer region, or page art. */
  private region(element: CapturedElement, parent: CapturedElement): void {
    const node = this.build({ ...element, style: { ...element.style, position: "static" } }, parent);
    if (!node) return;
    const top = element.typed.top ?? "auto";
    const bottom = element.typed.bottom ?? "auto";
    if (px(top) === 0 && top !== "auto" && bottom === "auto") this.regions.header.push(this.inMargins(node, "top"));
    else if (px(bottom) === 0 && bottom !== "auto") this.regions.footer.push(this.inMargins(node, "bottom"));
    else {
      const place = this.placeOf({ ...element, style: { ...element.style } }, undefined) ?? { to: "page" };
      node.place = { ...place, to: "page" };
      if (boundOf(node).some((name) => name !== "logo"))
        this.problem(element, "a fact in page art: a fixed element that is neither the page's header (top: 0) nor its footer (bottom: 0) is decoration only");
      this.regions.art.push(node);
    }
  }

  /** Compiles one kind's design. */
  compileKind(input: KindInput): { layout: Node; page: Template["page"]; header: Node[]; footer: Node[]; art: Node[] } {
    this.kind = input.kind;
    this.regions = { header: [], footer: [], art: [] };
    this.ids = new Map();
    this.nodes = new Map();
    this.absorbed = new Set();
    for (const url of input.refused)
      this.problems.push({ kind: input.kind, selector: "the page", reason: `loads ${url}: a design uses only its own files, and the kit fetches nothing` });
    const body = merged(input.capture.body);
    for (const [name, css] of Object.entries(input.capture.colours)) {
      const role = camel(name);
      const hex = hexOf(css);
      if (hex?.length !== 7 || Object.hasOwn(this.colours, role)) continue;
      if (!ROLE.test(role)) {
        this.problems.push({
          kind: input.kind,
          selector: ":root",
          reason: `--${name}: a colour's name is a letter, then letters or digits, at most 24 (as --brand-blue)`,
        });
        continue;
      }
      this.colours[role] = hex;
    }
    // Every theme has a text and a page colour: the body's, unless :root names them.
    const ink = hexOf(body.style.color ?? "") ?? "#000000";
    const paper = hexOf(body.style["background-color"] ?? "") ?? "#ffffff";
    if (!Object.hasOwn(this.colours, "text")) this.colours.text = ink.slice(0, 7);
    if (!Object.hasOwn(this.colours, "page")) this.colours.page = paper.slice(0, 7);
    this.faceOf(body);
    this.binding = bindDesign(body, input.sample);
    for (const problem of this.binding.problems) this.problems.push({ kind: input.kind, ...problem });
    this.repeatOf = new Map(this.binding.repeats.map((repeat) => [repeat.container, repeat]));
    // A table's head is the header of the list in its body.
    for (const repeat of this.binding.repeats) {
      if (repeat.header || repeat.container.tag !== "tbody") continue;
      const table = this.binding.parents.get(repeat.container);
      const head = table?.children.find((child): child is CapturedElement => child.kind === "element" && child.tag === "thead");
      const headRow = head?.children.find((child): child is CapturedElement => child.kind === "element");
      if (head && headRow) {
        repeat.header = headRow;
        this.absorbed.add(head);
      }
    }
    const size = PAGE_SIZES[this.config.size];
    if (input.capture.width > size.width + 1)
      this.problems.push({
        kind: input.kind,
        selector: "body",
        reason: `the design is ${String(input.capture.width)}px wide: a ${this.config.size.toUpperCase()} page is ${String(size.width)}px`,
      });
    const margin = this.padding(body) ?? 0;
    this.pageMargin = typeof margin === "number" ? [margin, margin, margin, margin] : margin;
    const background = this.fillOf(body);
    const layout = this.frame(
      {
        ...body,
        style: {
          ...body.style,
          "padding-top": "0px",
          "padding-right": "0px",
          "padding-bottom": "0px",
          "padding-left": "0px",
          "background-color": "rgba(0, 0, 0, 0)",
          "background-image": "none",
        },
        typed: { ...body.typed, width: "auto", height: "auto" },
      },
      undefined,
    );
    for (const [element, id] of this.ids) {
      const node = this.nodes.get(element);
      if (node) node.id = id;
    }
    for (const [element, node] of this.nodes) {
      if (node.place !== undefined && boundOf(node).some((name) => name !== "logo"))
        this.problem(
          element,
          "a fact inside a placed node: a placed node holds only decoration and fixed words, so a fact can never be pinned where it would be covered",
          "position",
        );
    }
    const conditioned = (node: Node) => conditions(node, 2);
    return {
      layout: conditioned(layout),
      page: { size: this.config.size, margin, ...(background && { background }) },
      header: this.regions.header.map(conditioned),
      footer: this.regions.footer.map(conditioned),
      art: this.regions.art,
    };
  }
}

/**
 * Each part that shows only one fact, list or slot shown only when the document has it (`has:`), below a part that
 * shows more: the largest such part. A condition on a document's own fact never hides it from a document that has it.
 */
function conditions(node: Node, parentShows: number): Node {
  const own = new Set(boundOf(node));
  // A fact, list or slot the document lacks draws nothing of itself: only a part holding more than it (its label) needs one.
  if (own.size === 1 && parentShows > 1 && node.type === "frame") {
    const [name = ""] = [...own];
    return shownWhen(node, `has:${name}`);
  }
  if (node.type === "frame") return { ...node, children: node.children.map((child) => conditions(child, own.size)) };
  return node;
}

/** The capture with each run of adjacent text (and line breaks) one text, so a value written over lines is found whole. */
function merged(element: CapturedElement): CapturedElement {
  const children: (CapturedElement | CapturedText)[] = [];
  for (const child of element.children) {
    const last = children.at(-1);
    if (child.kind === "text" && last?.kind === "text") {
      const joined = `${last.text}${child.text}`.replace(/ ?\n ?/g, "\n");
      children[children.length - 1] = { kind: "text", text: joined, rect: unite([last.rect, child.rect]) };
    } else children.push(child.kind === "element" ? merged(child) : child);
  }
  return { ...element, children };
}

function unite(rects: Rect[]): Rect {
  const real = rects.filter((rect) => rect.width > 0 || rect.height > 0);
  if (real.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...real.map((rect) => rect.x));
  const y = Math.min(...real.map((rect) => rect.y));
  return { x, y, width: Math.max(...real.map((rect) => rect.x + rect.width)) - x, height: Math.max(...real.map((rect) => rect.y + rect.height)) - y };
}

/** eBill's four type styles every theme has, named after the design's own: what eBill's lists and rich text fall back on. */
function requiredStyles(compiler: Compiler): Record<string, Style> {
  const entries = Object.entries(compiler.styles);
  const most = [...compiler.uses.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
  const bySize = [...entries].sort((a, b) => a[1].size - b[1].size || (a[0] < b[0] ? -1 : 1));
  const pick = (key: string | undefined) => (key === undefined ? undefined : compiler.styles[key]);
  const body = pick(most) ?? { face: "body", size: 12 };
  const out: Record<string, Style> = {};
  if (!Object.hasOwn(compiler.styles, "body")) out.body = body;
  if (!Object.hasOwn(compiler.styles, "heading")) out.heading = bySize.at(-1)?.[1] ?? body;
  if (!Object.hasOwn(compiler.styles, "small")) out.small = bySize[0]?.[1] ?? body;
  if (!Object.hasOwn(compiler.styles, "figures")) out.figures = pick(compiler.figureStyles[0]) ?? body;
  return out;
}

/** Each kind's design compiled into one template, with every problem found. */
/**
 * template.toml's font sets as the template's `theme.fontSets`: for each, every face whose family the set swaps, drawn
 * in the set's family at the same weight, style and figures. Each new face is a font the template carries beside the
 * design's own (`wanted` grows), all of them within the template's MAX.faces.
 */
function fontSetsFor(
  config: DesignConfig,
  faces: Record<string, string>,
  wanted: FaceWanted[],
  problems: Compiled["problems"],
  kind: Kind,
): NonNullable<Template["theme"]["fontSets"]> {
  const signature = (face: Pick<FaceWanted, "family" | "weight" | "italic" | "tabular">) =>
    JSON.stringify([face.family.toLowerCase(), face.weight, face.italic, face.tabular]);
  const keys = new Map(wanted.map((face) => [signature(face), face.key]));
  const sets: NonNullable<Template["theme"]["fontSets"]> = {};
  for (const [name, set] of Object.entries(config.fontSets)) {
    const selector = `design/template.toml fontSets.${name}`;
    const swaps = new Map(Object.entries(set.families).map(([from, to]) => [from.toLowerCase(), to]));
    const drawn = new Set(wanted.map((face) => face.family.toLowerCase()));
    for (const from of Object.keys(set.families))
      if (!drawn.has(from.toLowerCase())) problems.push({ kind, selector, reason: `swaps "${from}", but the design draws nothing in it` });
    const setFaces: Record<string, string> = {};
    for (const [role, key] of Object.entries(faces)) {
      const face = wanted.find((one) => one.key === key);
      const to = face && swaps.get(face.family.toLowerCase());
      if (!face || to === undefined) continue;
      const swapped = { ...face, family: to, selector };
      let swappedKey = keys.get(signature(swapped));
      if (swappedKey === undefined) {
        if (keys.size >= MAX.faces) {
          problems.push({
            kind,
            selector,
            reason: `${to} ${String(face.weight)}${face.italic ? " italic" : ""} would be a ${String(MAX.faces + 1)}th font: a template carries at most ${String(MAX.faces)}, its font sets' included`,
          });
          continue;
        }
        swappedKey = `f${String(keys.size + 1)}`;
        keys.set(signature(swapped), swappedKey);
        wanted.push({ ...swapped, key: swappedKey });
      }
      if (swappedKey !== key) setFaces[role] = swappedKey;
    }
    if (Object.keys(setFaces).length === 0) continue;
    sets[name] = { label: set.label, ...(set.about !== undefined && { about: set.about }), faces: setFaces };
  }
  return sets;
}

export function compileDesigns(inputs: KindInput[], config: DesignConfig): Compiled {
  const compiler = new Compiler(config);
  const layouts: NonNullable<Template["layouts"]> = {};
  const regions: Record<"header" | "footer", { kind: Kind; nodes: Node[] }[]> = { header: [], footer: [] };
  const art: Node[] = [];
  let page: Template["page"] | undefined;
  for (const input of inputs) {
    const compiled = compiler.compileKind(input);
    layouts[input.kind] = compiled.layout;
    page ??= compiled.page;
    if (JSON.stringify(compiled.page) !== JSON.stringify(page))
      compiler.problems.push({
        kind: input.kind,
        selector: "body",
        reason: "every kind's page has the same margins (the body's padding) and background: they differ from the first design's",
      });
    regions.header.push({ kind: input.kind, nodes: compiled.header });
    regions.footer.push({ kind: input.kind, nodes: compiled.footer });
    for (const node of compiled.art) art.push(inputs.length > 1 ? shownWhen(node, `kind:${input.kind}`) : node);
  }
  /** A region drawn alike for every kind is one region; otherwise each kind's, by its condition. */
  const regionsOf = (area: "header" | "footer"): Region[] => {
    const each = regions[area].filter((one) => one.nodes.length > 0);
    if (each.length === 0) return [];
    const nodeOf = (nodes: Node[]): Node =>
      nodes.length === 1 && nodes[0] ? nodes[0] : { type: "frame", layout: "stack", direction: "column", children: nodes };
    const first = JSON.stringify(nodeOf(each[0]?.nodes ?? []));
    if (each.length === inputs.length && each.every((one) => JSON.stringify(nodeOf(one.nodes)) === first))
      return [{ area, on: "every", node: nodeOf(each[0]?.nodes ?? []) }];
    return each.map((one) => ({ area, on: "every", node: shownWhen(nodeOf(one.nodes), `kind:${one.kind}`) }));
  };
  const colours: Template["theme"]["colours"] = {};
  for (const [role, value] of Object.entries(compiler.colours)) {
    const editable = config.editable[role];
    colours[role] = editable ? { value, editable: true, ...(editable.label && { label: editable.label }) } : value;
  }
  for (const role of Object.keys(config.editable)) {
    if (!Object.hasOwn(compiler.colours, role))
      compiler.problems.push({
        kind: inputs[0]?.kind ?? "invoice",
        selector: ":root",
        reason: `design/template.toml makes the colour "${role}" editable, but :root sets no --${role.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`)}`,
      });
  }
  if (Object.keys(colours).length > MAX.colours)
    compiler.problems.push({
      kind: inputs[0]?.kind ?? "invoice",
      selector: ":root",
      reason: `${String(Object.keys(colours).length)} colours: a template has at most ${String(MAX.colours)}`,
    });
  if (Object.keys(compiler.words).length > MAX.words)
    compiler.problems.push({
      kind: inputs[0]?.kind ?? "invoice",
      selector: "body",
      reason: `${String(Object.keys(compiler.words).length)} different pieces of words: a template has at most ${String(MAX.words)}`,
    });
  const header = regionsOf("header");
  const footer = regionsOf("footer");
  const fontSets = fontSetsFor(config, compiler.faces, compiler.wanted, compiler.problems, inputs[0]?.kind ?? "invoice");
  const template: Template = {
    format: 1,
    theme: {
      colours,
      faces: compiler.faces,
      styles: { ...compiler.styles, ...requiredStyles(compiler) },
      ...(Object.keys(fontSets).length > 0 && { fontSets }),
    },
    words: compiler.words,
    layouts,
    page: {
      ...(page ?? { size: config.size, margin: 0 }),
      ...(header.length + footer.length > 0 && { regions: [...header, ...footer] }),
      ...(art.length > 0 && { art }),
    },
  };
  return { template, faces: compiler.wanted, problems: compiler.problems };
}
