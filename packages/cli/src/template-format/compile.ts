// The compiler: a design (plain HTML and CSS, laid out in a real browser, its facts found by value) into the template
// format's JSON. It carries what the template format can say, and refuses the rest, naming the developer's own element
// and the CSS rule and property that cannot be carried, in plain words.
//
// How CSS becomes nodes:
// - an element that holds others is a frame: `display: flex` a stack (row or column), `display: grid` a grid with its
//   tracks as written (`2fr 1fr`, `minmax(120px, 1fr)`), a table a stack of grid rows, anything else a stack of blocks,
//   the space between blocks (margins, collapsed as the browser collapses them) its gap;
// - text is fixed words (the `words` table) or a fact (a field), in the face, size, colour, spacing and case its CSS gives;
// - an element with nothing in it but a fill or a border is decoration: an empty frame, or with a transform, a shape;
//   inline SVG's shapes are paths;
// - `position: absolute` is a placed node, pinned to its positioned ancestor; `position: fixed` is the page's: at the
//   top a header region, at the bottom a footer region (both repeat on every page, as fixed elements print), anywhere
//   else page art;
// - a list's rows (found from the sample's lists) are one repeat; the element before the first row, showing no fact,
//   is its header; a striped table's second row's fill is its stripes;
// - a part showing only an optional fact (a due date and its label) is shown only when the document has it.
import { familyOf, faceId, type CatalogueFamily } from "./fonts.ts";
import { OPTIONAL_FACTS, type Kind } from "./facts.ts";
import { bindDesign, type Binding, type Piece, type Problem, type RepeatFound } from "./bind.ts";
import type { Capture, CapturedElement, CapturedText, Rect } from "./capture.ts";
import type { SampleDocument } from "./samples.ts";
import {
  FORMAT,
  PAGE_SIZES,
  type Box,
  type BorderSide,
  type Colour,
  type Common,
  type Frame,
  type GradientStop,
  type Node,
  type Paint,
  type Template,
  type TextStyle,
} from "./schema.ts";

export interface DesignConfig {
  size: "a4" | "letter";
  /** The `:root` colours a business may change, with the label eBill shows beside each. */
  editable: Record<string, { label?: string }>;
}

export interface KindInput {
  kind: Kind;
  capture: Capture;
  document: SampleDocument;
  /** What the page asked the network for and was refused. */
  refused: string[];
}

export interface Compiled {
  template: Template;
  /** Problems, each pointed at the kind's design, the element and the CSS that cannot be carried. */
  problems: (Problem & { kind: Kind })[];
}

const px = (value: string | undefined): number => Number.parseFloat(value ?? "0") || 0;
const round = (value: number): number => Math.round(value * 100) / 100;
const percent = (value: number): `${number}%` => `${String(value)}%` as `${number}%`;
const camel = (name: string): string => name.replace(/-([a-z0-9])/g, (_, char: string) => char.toUpperCase());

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

/** Builds a template from each kind's design, one theme and one table of words for them all. */
export class Compiler {
  readonly words: Record<string, string> = {};
  readonly styles: Record<string, TextStyle> = {};
  readonly faces: Record<string, string> = {};
  readonly colours: Record<string, string> = {};
  problems: (Problem & { kind: Kind })[] = [];
  private kind: Kind = "invoice";
  private binding?: Binding;
  private readonly styleKeys = new Map<string, string>();
  private readonly wordKeys = new Map<string, string>();
  private ids = new Map<CapturedElement, string>();
  private nodes = new Map<CapturedElement, Node>();
  private regions: { header: Node[]; footer: Node[]; art: Node[] } = { header: [], footer: [], art: [] };
  private repeatOf = new Map<CapturedElement, RepeatFound>();
  private absorbed = new Set<CapturedElement>();

  private readonly config: DesignConfig;

  constructor(config: DesignConfig) {
    this.config = config;
  }

  private problem(element: CapturedElement, reason: string, property?: string): void {
    let rule: string | undefined;
    if (property) {
      for (let at: CapturedElement | undefined = element; at && !rule; at = this.binding?.parents.get(at))
        rule = at.rules[property] ?? Object.entries(at.rules).find(([name]) => name.startsWith(`${property}-`))?.[1];
    }
    this.problems.push({ kind: this.kind, selector: element.selector, ...(property && { property }), ...(rule && { rule }), reason });
  }

  // ---- Colours and paints ----

  /** A colour as the template names it: a theme colour's role when it is one, else hex. */
  private colour(css: string): Colour | undefined {
    const hex = hexOf(css);
    if (!hex) return undefined;
    const role = Object.entries(this.colours).find(([, value]) => value === hex)?.[0];
    return role ?? hex;
  }

  private gradient(element: CapturedElement, css: string): Paint | undefined {
    const layers = splitTop(css, ",").length > 0 ? splitTop(css.replace(/\)\s*,\s*(?=(repeating-)?(linear|radial|conic)-gradient)/g, ")\u0000"), "\u0000") : [];
    if (layers.length > 1) {
      this.problem(element, "only one background layer is carried", "background-image");
      return undefined;
    }
    const match = /^(repeating-)?(linear|radial|conic)-gradient\((.*)\)$/s.exec(css.trim());
    if (!match) {
      this.problem(element, "background images are not carried: a template has no images, and its art is shapes", "background-image");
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
    const stops: GradientStop[] = [];
    for (const arg of args) {
      const stop = /^(rgba?\([^)]*\)|#[0-9a-f]+|[a-z]+)\s*(-?[\d.]+%)?$/i.exec(arg);
      if (!stop) {
        this.problem(element, `the gradient stop "${arg}" is not carried: give each stop a colour and at most one position, in %`, "background-image");
        return undefined;
      }
      const colour = this.colour(stop[1] ?? "");
      stops.push({ colour: colour ?? "#ffffff00", ...(stop[2] !== undefined && { at: round(px(stop[2]) / 100) }) });
    }
    if (stops.length > 8) this.problem(element, `a gradient has ${String(stops.length)} stops: at most 8`, "background-image");
    return match[2] === "linear" ? { linear: { angle: round(angle), stops } } : { radial: { stops } };
  }

  private fillOf(element: CapturedElement): Paint | undefined {
    const image = element.style["background-image"] ?? "none";
    if (image !== "none") return this.gradient(element, image);
    return this.colour(element.style["background-color"] ?? "");
  }

  private borderOf(element: CapturedElement): Frame["border"] {
    const border: NonNullable<Frame["border"]> = {};
    for (const side of SIDES) {
      const style = element.style[`border-${side}-style`] ?? "none";
      const width = px(element.style[`border-${side}-width`]);
      if (style === "none" || style === "hidden" || width === 0) continue;
      if (!["solid", "dashed", "dotted", "double"].includes(style)) {
        this.problem(element, `a ${style} border is not carried: use solid, dashed, dotted or double`, `border-${side}-style`);
        continue;
      }
      const colour = this.colour(element.style[`border-${side}-color`] ?? "");
      if (colour) border[side] = { width: round(width), style: style as BorderSide["style"], colour };
    }
    return Object.keys(border).length > 0 ? border : undefined;
  }

  private radiusOf(element: CapturedElement): Box | undefined {
    const corners = ["top-left", "top-right", "bottom-right", "bottom-left"].map((corner) => {
      const value = element.style[`border-${corner}-radius`] ?? "0px";
      const parts = value.split(/\s+/);
      if (parts.length > 1 && parts[0] !== parts[1])
        this.problem(element, "elliptical corners are not carried: give each corner one radius", `border-${corner}-radius`);
      const first = parts[0] ?? "0px";
      return first.endsWith("%") ? round((px(first) / 100) * Math.min(this.box(element, "width"), this.box(element, "height"))) : round(px(first));
    }) as Box;
    return corners.some((corner) => corner > 0) ? corners : undefined;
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

  private padding(element: CapturedElement): Box | undefined {
    const box = SIDES.map((side) => round(px(element.style[`padding-${side}`]))) as Box;
    return box.some((value) => value > 0) ? box : undefined;
  }

  // ---- Text ----

  private styleOf(element: CapturedElement): string | undefined {
    const families = splitTop(element.style["font-family"] ?? "", ",");
    const family: CatalogueFamily | undefined = familyOf(families[0] ?? "");
    if (!family) {
      this.problem(
        element,
        `the font "${(families[0] ?? "").replace(/"/g, "")}" is not in eBill's font catalogue: use Geist, Geist Mono, Source Serif 4 or Atkinson Hyperlegible Next`,
        "font-family",
      );
      return undefined;
    }
    const style = element.style["font-style"] ?? "normal";
    if (style !== "normal") this.problem(element, `${style} faces are not in eBill's font catalogue yet`, "font-style");
    let weight = Math.round(px(element.style["font-weight"] ?? "400") / 100) * 100;
    if (weight < family.weights[0] || weight > family.weights[1]) {
      this.problem(
        element,
        `${family.css} is drawn from weight ${String(family.weights[0])} to ${String(family.weights[1])}, not ${String(weight)}`,
        "font-weight",
      );
      weight = Math.min(Math.max(weight, family.weights[0]), family.weights[1]);
    }
    const faceKey = `${family.id}-${String(weight)}`;
    this.faces[faceKey] = faceId(family, weight);
    const colour = this.colour(element.style.color ?? "") ?? "#000000";
    const lineHeight = element.style["line-height"] === "normal" ? undefined : round(px(element.style["line-height"]));
    const letterSpacing =
      element.style["letter-spacing"] === "normal" || px(element.style["letter-spacing"]) === 0 ? undefined : round(px(element.style["letter-spacing"]));
    const transform = element.style["text-transform"] ?? "none";
    const textCase = ({ uppercase: "upper", lowercase: "lower", capitalize: "title" } as const)[transform as "uppercase"] as TextStyle["case"] | undefined;
    const text: TextStyle = {
      face: faceKey,
      size: round(px(element.style["font-size"])),
      colour,
      ...(lineHeight !== undefined && { lineHeight }),
      ...(letterSpacing !== undefined && { letterSpacing }),
      ...(textCase && { case: textCase }),
    };
    const signature = JSON.stringify(text);
    let key = this.styleKeys.get(signature);
    if (!key) {
      key = `text-${String(this.styleKeys.size + 1)}`;
      this.styleKeys.set(signature, key);
      this.styles[key] = text;
    }
    return key;
  }

  private wordsKey(text: string): string {
    const known = this.wordKeys.get(text);
    if (known) return known;
    const slug =
      text
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .split("-")
        .slice(0, 4)
        .join("-")
        .slice(0, 32)
        .replace(/-+$/, "") || "words";
    const base = /^[a-z]/.test(slug) ? slug : `w-${slug}`;
    let key = base;
    for (let n = 2; Object.hasOwn(this.words, key); n++) key = `${base}-${String(n)}`;
    this.words[key] = text;
    this.wordKeys.set(text, key);
    return key;
  }

  private alignOf(element: CapturedElement): "center" | "end" | "justify" | undefined {
    const align = element.style["text-align"] ?? "start";
    return align === "center" ? "center" : align === "right" || align === "end" ? "end" : align === "justify" ? "justify" : undefined;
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
    // White space at the run's ends is not drawn; inside it, it is the words'.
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
    // Each piece's words trimmed, with whether a space stands before it: a row's gap when every piece has one.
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
        const transform = element.style["text-transform"] ?? "none";
        if (transform !== "none")
          this.problem(element, `text-transform changes how ${piece.fact} is written: a fact is shown exactly as eBill writes it`, "text-transform");
        nodes.push({ type: "field", fact: piece.fact, style, ...(piece.format && { format: piece.format }), ...(align && one && { align }) });
        return;
      }
      // Where not every piece is spaced, a space beside words is the words'.
      const before = !allSpaced && parts[index]?.space && parts[index - 1]?.piece.fact !== undefined ? " " : "";
      const after = !allSpaced && parts[index + 1]?.space ? " " : "";
      nodes.push({
        type: "text",
        words: this.wordsKey(`${before}${piece.text}${after}`),
        style,
        ...(align && one && { align }),
        ...(clamp > 0 && one && { maxLines: clamp }),
      });
    });
    if (nodes.length === 0) return undefined;
    if (nodes.length === 1) return nodes[0];
    const justify = align === "center" ? "center" : align === "end" ? "end" : undefined;
    const gap = allSpaced ? round(px(owner.style["font-size"]) * 0.28) : undefined;
    return {
      type: "frame",
      layout: "stack",
      direction: "row",
      wrap: true,
      align: "baseline",
      ...(gap && { gap }),
      ...(justify && { justify }),
      children: nodes,
    };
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
    return (child.style.display ?? "") === "inline" && child.tag !== "img" && child.tag !== "svg" && !this.binding?.slots.has(child);
  }

  private hasText(element: CapturedElement): boolean {
    return element.children.some((child) => (child.kind === "text" ? child.text.trim() !== "" : this.hasText(child)));
  }

  private decorated(element: CapturedElement): boolean {
    return (
      this.fillOf(element) !== undefined ||
      this.borderOf(element) !== undefined ||
      this.padding(element) !== undefined ||
      this.radiusOf(element) !== undefined ||
      px(element.style.opacity ?? "1") < 1 ||
      ["px", "%"].some((unit) => (element.typed.width ?? "auto").endsWith(unit) || (element.typed.height ?? "auto").endsWith(unit))
    );
  }

  private size(value: string | undefined): Common["width"] {
    if (!value || value === "auto" || value === "none") return undefined;
    if (value.endsWith("px")) return round(px(value));
    if (value.endsWith("%")) return percent(round(px(value)));
    if (value.includes("content")) return "hug";
    return undefined;
  }

  /** Sizes, opacity and grid placement: what any node takes from its element. */
  private common(node: Node, element: CapturedElement, parent: CapturedElement | undefined): Node {
    const display = parent?.style.display ?? "block";
    const inTable = (display.startsWith("table") || display === "table") && element.style.display?.startsWith("table");
    if (!inTable) {
      const width = this.size(element.typed.width);
      const height = this.size(element.typed.height);
      if (width !== undefined) node.width = width;
      if (height !== undefined) node.height = height;
      for (const [key, typed] of [
        ["minWidth", "min-width"],
        ["maxWidth", "max-width"],
        ["minHeight", "min-height"],
        ["maxHeight", "max-height"],
      ] as const) {
        const value = element.typed[typed] ?? "auto";
        if (value.endsWith("px") && px(value) > 0) node[key] = round(px(value));
      }
    }
    const grow = px(element.style["flex-grow"]);
    if (display.includes("flex") && grow > 0) node.grow = grow;
    const opacity = px(element.style.opacity ?? "1");
    if (opacity < 1) node.opacity = round(opacity);
    if (display.includes("grid")) {
      const line = (start: string | undefined, end: string | undefined): Common["gridColumn"] => {
        const from = Number(start);
        const spanned = /span (\d+)/.exec(end ?? "")?.[1] ?? /span (\d+)/.exec(start ?? "")?.[1];
        const to = Number(end);
        if (Number.isInteger(from) && from > 0) return { start: from, span: Number.isInteger(to) && to > from ? to - from : Number(spanned ?? 1) };
        if (spanned) return { span: Number(spanned) };
        if ((start && start !== "auto" && !start.includes("span")) || (end && end !== "auto" && !end.includes("span") && !Number.isInteger(Number(end))))
          this.problem(element, "named grid lines are not carried: place grid items by line numbers", "grid-column");
        return undefined;
      };
      const column = line(element.typed["grid-column-start"], element.typed["grid-column-end"]);
      const row = line(element.typed["grid-row-start"], element.typed["grid-row-end"]);
      if (column) node.gridColumn = column;
      if (row) node.gridRow = row;
    }
    const align = element.style["align-self"] ?? "auto";
    const self = ({ "flex-start": "start", start: "start", center: "center", "flex-end": "end", end: "end", stretch: "stretch" } as const)[
      align as "start"
    ] as Common["alignSelf"];
    if (self) node.alignSelf = self;
    return node;
  }

  /** The element's node, or nothing when it draws nothing. Absolute and fixed elements are placed. */
  build(element: CapturedElement, parent: CapturedElement | undefined, list?: string): Node | undefined {
    this.refuse(element);
    const position = element.style.position ?? "static";
    const slot = this.binding?.slots.get(element);
    let node: Node | undefined;
    if (slot) {
      node = { type: "slot", slot, ...(slot === "body" && { styles: this.bodyStyles(element) }) };
      this.common(node, element, parent);
      if (slot !== "body") {
        node.width = this.box(element, "width");
        node.height = this.box(element, "height");
      }
    } else if (element.tag === "img") {
      this.problem(element, "an image is not carried: a template has no images, and its art is shapes. The sender's logo is the sample logo (sample-logo.svg)");
      return undefined;
    } else if (element.tag === "svg") node = this.svg(element, parent);
    else {
      const transform = element.style.transform ?? "none";
      const empty = !element.children.some((child) => child.kind === "element" || child.text.trim() !== "");
      if (transform !== "none" && !empty)
        this.problem(element, "a transform on something holding text or other elements is not carried: transforms are for shapes", "transform");
      if (empty) node = this.decoration(element, parent);
      else if (element.children.every((child) => this.isInline(child)) && !this.decorated(element)) {
        node = this.inline(element.children, element);
        if (node) this.common(node, element, parent);
      } else node = this.frame(element, parent, list);
    }
    if (!node) return undefined;
    this.nodes.set(element, node);
    if (
      position === "relative" &&
      ["top", "right", "bottom", "left"].some((side) => (element.typed[side] ?? "auto") !== "auto" && px(element.typed[side]) !== 0)
    )
      this.problem(element, "an offset on a relatively positioned element is not carried: use margin or padding, or position it absolutely", "position");
    if (position === "absolute") node.place = this.placeOf(element, parent);
    return node;
  }

  private placeOf(element: CapturedElement, parent: CapturedElement | undefined): Common["place"] {
    let holder: CapturedElement | undefined = parent;
    while (holder && (holder.style.position ?? "static") === "static" && holder.tag !== "body") holder = this.binding?.parents.get(holder);
    let to: NonNullable<Common["place"]>["to"] = "page";
    if (holder && holder.tag !== "body" && holder === parent) to = "parent";
    else if (holder && holder.tag !== "body") {
      let id = this.ids.get(holder);
      if (!id) {
        id = `box-${String(this.ids.size + 1)}`;
        this.ids.set(holder, id);
      }
      to = `#${id}`;
    }
    const place: NonNullable<Common["place"]> = { to };
    for (const side of SIDES) {
      const value = element.typed[side] ?? "auto";
      if (value.endsWith("px")) place[side] = round(px(value));
      else if (value.endsWith("%")) place[side] = percent(round(px(value)));
    }
    return place;
  }

  /** An element with nothing in it: an empty frame (a band, a rule, a spacer), or with a transform, a shape. */
  private decoration(element: CapturedElement, parent: CapturedElement | undefined): Node | undefined {
    const fill = this.fillOf(element);
    const border = this.borderOf(element);
    const radius = this.radiusOf(element);
    const transform = element.style.transform ?? "none";
    if (transform !== "none") {
      const matrix = this.matrixOf(element);
      const sides = border ? Object.values(border) : [];
      const uniform =
        sides.length === 4 && sides.every((one) => one.width === sides[0]?.width && one.colour === sides[0].colour && one.style === sides[0].style);
      if (border && !uniform) this.problem(element, "a transformed shape's border is the same on every side: give it one border", "border");
      const round_ = radius?.every((corner) => corner >= Math.min(this.box(element, "width"), this.box(element, "height")) / 2 - 0.5);
      const shape: Node = {
        type: "shape",
        shape: round_ ? "ellipse" : "rect",
        ...(fill && { fill }),
        ...(border &&
          uniform &&
          sides[0] && {
            stroke: { width: sides[0].width, colour: sides[0].colour, ...(sides[0].style === "dashed" && { dash: [sides[0].width * 3, sides[0].width * 2] }) },
          }),
        ...(radius && !round_ && { radius }),
        ...(matrix && { transform: matrix }),
        width: this.box(element, "width"),
        height: this.box(element, "height"),
      };
      return this.common(shape, element, parent);
    }
    const node: Frame = { type: "frame", layout: "stack", children: [], ...(fill && { fill }), ...(border && { border }), ...(radius && { radius }) };
    this.common(node, element, parent);
    // An empty block draws at its laid-out size: a rule across its parent, a band of its own height.
    node.height ??= this.box(element, "height");
    if (fill === undefined && border === undefined && node.height === 0) return undefined;
    return node;
  }

  /** The element's CSS transform as a matrix about its centre. */
  private matrixOf(element: CapturedElement): [number, number, number, number, number, number] | undefined {
    const match = /matrix\(([^)]+)\)/.exec(element.style.transform ?? "");
    if (!match) {
      this.problem(element, "3D transforms are not carried: rotate, scale, skew or flip in 2D", "transform");
      return undefined;
    }
    const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = (match[1] ?? "").split(",").map(Number);
    const [ox = 0, oy = 0] = (element.style["transform-origin"] ?? "").split(/\s+/).map(px);
    // About the element's own box, before the transform: its bounding rectangle is the transformed one's.
    const dx = ox - this.box(element, "width") / 2;
    const dy = oy - this.box(element, "height") / 2;
    return [a, b, c, d, e + dx - (a * dx + c * dy), f + dy - (b * dx + d * dy)].map((n) => Math.round(n * 1000) / 1000) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
  }

  /** Inline SVG: each shape a path in the SVG's own coordinates. */
  private svg(element: CapturedElement, parent: CapturedElement | undefined): Node {
    const width = this.box(element, "width");
    const height = this.box(element, "height");
    const viewBox = (element.attributes?.viewBox ?? `0 0 ${String(width)} ${String(height)}`).split(/[\s,]+/).map(Number) as Box;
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
      const strokeWidth = px(shape.style["stroke-width"]);
      const strokeColour = strokeCss === "none" ? undefined : this.colour(strokeCss);
      const dash = (shape.style["stroke-dasharray"] ?? "none") === "none" ? undefined : (shape.style["stroke-dasharray"] ?? "").split(/[\s,]+/).map(px);
      children.push({
        type: "shape",
        shape: "path",
        d,
        viewBox,
        width,
        height,
        place: { to: "parent", top: 0, left: 0 },
        ...(fill && { fill }),
        ...(strokeColour && strokeWidth > 0 && { stroke: { width: round(strokeWidth), colour: strokeColour, ...(dash && { dash }) } }),
        ...(matrix && { transform: matrix }),
      });
    };
    for (const child of element.children) if (child.kind === "element") visit(child);
    return this.common({ type: "frame", layout: "free", width, height, children }, element, parent);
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

  /** A letter's body: the style of its paragraphs, headings and lists, from the sample body as the design drew it. */
  private bodyStyles(element: CapturedElement): NonNullable<Extract<Node, { type: "slot" }>["styles"]> {
    const find = (tags: string[]): CapturedElement | undefined => {
      const stack = [...element.children];
      while (stack.length > 0) {
        const next = stack.shift();
        if (next?.kind !== "element") continue;
        if (tags.includes(next.tag)) return next;
        stack.push(...next.children);
      }
      return undefined;
    };
    const paragraph = find(["p"]) ?? element;
    const heading = find(["h1", "h2", "h3", "h4"]);
    const item = find(["li"]);
    const styles: NonNullable<Extract<Node, { type: "slot" }>["styles"]> = {};
    const p = this.styleOf(paragraph);
    if (p) styles.paragraph = p;
    const h = heading && this.styleOf(heading);
    if (h) styles.heading = h;
    const l = item && this.styleOf(item);
    if (l) styles.list = l;
    return styles;
  }

  /** An element holding others: a stack, a grid, or a table's rows. */
  private frame(element: CapturedElement, parent: CapturedElement | undefined, list?: string): Frame {
    const display = element.style.display ?? "block";
    const fill = this.fillOf(element);
    const border = this.borderOf(element);
    const radius = this.radiusOf(element);
    const padding = this.padding(element);
    const frame: Frame = {
      type: "frame",
      layout: "stack",
      children: [],
      ...(padding && { padding }),
      ...(fill && { fill }),
      ...(border && { border }),
      ...(radius && { radius }),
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
      const main = px(element.style[row ? "column-gap" : "row-gap"]);
      const cross = px(element.style[row ? "row-gap" : "column-gap"]);
      if (main > 0 || cross > 0) frame.gap = main === cross || !frame.wrap ? round(main) : row ? [round(cross), round(main)] : [round(main), round(cross)];
      const align = (
        {
          "flex-start": "start",
          start: "start",
          center: "center",
          "flex-end": "end",
          end: "end",
          baseline: "baseline",
          stretch: "stretch",
          normal: "stretch",
        } as const
      )[(element.style["align-items"] ?? "normal") as "start"] as Frame["align"];
      if (align && align !== "stretch") frame.align = align;
      const justify = (
        {
          "flex-start": "start",
          start: "start",
          normal: "start",
          center: "center",
          "flex-end": "end",
          end: "end",
          "space-between": "space-between",
          "space-around": "space-around",
          "space-evenly": "space-evenly",
        } as const
      )[(element.style["justify-content"] ?? "normal") as "start"] as Frame["justify"];
      if (justify && justify !== "start") frame.justify = justify;
    } else if (grid) {
      frame.layout = "grid";
      const tracks = (value: string | undefined): string[] | undefined => {
        if (!value || value === "none") return undefined;
        const out: string[] = [];
        for (const part of splitTop(value.replace(/\[[^\]]*\]/g, " "), " ")) {
          const repeat = /^repeat\((\d+),\s*(.+)\)$/.exec(part);
          if (repeat) for (let i = 0; i < Number(repeat[1]); i++) out.push(...splitTop(repeat[2] ?? "", " "));
          else if (part.startsWith("repeat(")) {
            this.problem(element, "auto-fill and auto-fit tracks are not carried: give the number of tracks", "grid-template-columns");
            return undefined;
          } else out.push(part.replace(/,\s*/g, ", "));
        }
        return out;
      };
      const columns = tracks(element.typed["grid-template-columns"]);
      const rows = tracks(element.typed["grid-template-rows"]);
      if (columns) frame.columns = columns;
      if (rows) frame.rows = rows;
      const rowGap = round(px(element.style["row-gap"]));
      const columnGap = round(px(element.style["column-gap"]));
      if (rowGap > 0 || columnGap > 0) frame.gap = rowGap === columnGap ? rowGap : [rowGap, columnGap];
      const align = ({ start: "start", center: "center", end: "end", baseline: "baseline" } as const)[
        (element.style["align-items"] ?? "normal") as "start"
      ] as Frame["align"];
      if (align) frame.align = align;
    } else if (display === "table-row") {
      frame.layout = "grid";
      // The table's columns as its first row declares them: a width in px or % kept, any other column a share of
      // what is left. Never the widths the browser measured, which differ with each machine's text rendering.
      const cellsOf = (row: CapturedElement): CapturedElement[] => row.children.filter((child): child is CapturedElement => child.kind === "element");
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
      frame.columns = cells.map((cell) => {
        const width = cell.typed.width ?? "auto";
        if (width.endsWith("px")) return `${String(this.box(cell, "width", width))}px`;
        return width.endsWith("%") ? `${String(round(px(width)))}%` : "1fr";
      });
      frame.align = "stretch";
    }

    // The children, a run of inline content at a time; a list's rows as one repeat.
    const repeat = this.repeatOf.get(element);
    const items: { node: Node; rect: Rect; source?: CapturedElement }[] = [];
    let run: (CapturedText | CapturedElement)[] = [];
    const flush = (): void => {
      const texts = run.filter((one): one is CapturedText => one.kind === "text" && one.text.trim() !== "");
      const node = this.inline(run, element);
      if (node) {
        const rects = [...texts.map((one) => one.rect), ...run.filter((one): one is CapturedElement => one.kind === "element").map((one) => one.rect)];
        items.push({ node, rect: unite(rects) });
      }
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
        const node = this.repeat(repeat, element);
        if (node) items.push({ node, rect: unite(repeat.rows.map((one) => one.rect)) });
        continue;
      }
      if (repeat?.rows.includes(child) || child === repeat?.header) continue;
      const node = this.build(child, element, list);
      if (node) items.push({ node, rect: child.rect, source: child });
    }
    flush();

    // The space between blocks, as the browser laid it out: the frame's gap, and a spacer where one gap is larger.
    const flowing = items.filter((item) => item.node.place === undefined);
    if (!flex && !grid && display !== "table-row" && flowing.length > 0) {
      // From the margins as written, collapsed as CSS collapses adjacent margins: never from measured boxes, whose
      // heights differ with each machine's text rendering.
      const margin = (item: (typeof flowing)[number] | undefined, side: "top" | "bottom"): number =>
        item?.source ? px(item.source.typed[`margin-${side}`]) : 0;
      const collapse = (a: number, b: number): number => (a >= 0 && b >= 0 ? Math.max(a, b) : a < 0 && b < 0 ? Math.min(a, b) : a + b);
      const gaps = flowing.slice(1).map((item, index) => round(collapse(margin(flowing[index], "bottom"), margin(item, "top"))));
      const lead = round(margin(flowing[0], "top"));
      const trail = round(margin(flowing.at(-1), "bottom"));
      if ([...gaps, lead, trail].some((gap) => gap < 0))
        this.problem(element, "a negative margin is not carried: place overlapping decoration with position: absolute", "margin");
      // One gap when every gap is the same; otherwise a spacer of each gap's height between the blocks.
      const same = gaps.every((one) => one === gaps[0]);
      const gap = same ? Math.max(0, gaps[0] ?? 0) : 0;
      if (gap > 0) frame.gap = gap;
      const spacer = (height: number, item: (typeof flowing)[number]): { node: Node; rect: Rect } => ({
        node: { type: "frame", layout: "stack", height, children: [] },
        rect: item.rect,
      });
      const spaced: { node: Node; rect: Rect; source?: CapturedElement }[] = [];
      flowing.forEach((item, index) => {
        const extra = index === 0 ? lead : same ? 0 : (gaps[index - 1] ?? 0);
        if (extra > 0) spaced.push(spacer(extra, item));
        spaced.push(item);
      });
      const last = flowing.at(-1);
      if (trail > 0 && last) spaced.push(spacer(trail, last));
      frame.children = [
        ...spaced.map((item) => this.margins(item, "column")),
        ...items.filter((item) => item.node.place !== undefined).map((item) => item.node),
      ];
    } else if (flex) {
      const children: Node[] = [];
      for (const item of items) {
        if (item.node.place !== undefined || !item.source) {
          children.push(item.node);
          continue;
        }
        const [before, after] = row ? (["margin-left", "margin-right"] as const) : (["margin-top", "margin-bottom"] as const);
        const spacer = (value: string | undefined): Node | undefined =>
          value === "auto"
            ? { type: "frame", layout: "stack", grow: 1, children: [] }
            : px(value) > 0.5
              ? { type: "frame", layout: "stack", [row ? "width" : "height"]: round(px(value)), children: [] }
              : undefined;
        const lead = spacer(item.source.typed[before]);
        const trail = spacer(item.source.typed[after]);
        if (lead) children.push(lead);
        children.push(this.margins(item, row ? "row" : "column"));
        if (trail) children.push(trail);
      }
      frame.children = children;
    } else {
      for (const item of items) {
        if (item.source && (["margin-top", "margin-right", "margin-bottom", "margin-left"] as const).some((side) => px(item.source?.typed[side]) !== 0))
          this.problem(item.source, "margins on grid and table items are not carried: use the grid's gap, or padding", "margin");
      }
      frame.children = items.map((item) => {
        const justify = item.source?.style["justify-self"] ?? "auto";
        const to = ({ end: "end", right: "end", "flex-end": "end", center: "center" } as Record<string, "end" | "center">)[justify];
        if (!grid || !to || item.node.place !== undefined) return item.node;
        // A grid item set to one side of its cell: a row in the cell, its content at that side.
        const { gridColumn, gridRow, ...inner } = item.node;
        const wrapped: Frame = { type: "frame", layout: "stack", direction: "row", justify: to, children: [inner] };
        if (gridColumn) wrapped.gridColumn = gridColumn;
        if (gridRow) wrapped.gridRow = gridRow;
        return wrapped;
      });
    }
    this.common(frame, element, parent);
    return frame;
  }

  /** A block's cross-axis margins: `auto` centres or ends it; a length is padding around it. */
  private margins(item: { node: Node; source?: CapturedElement }, axis: "row" | "column"): Node {
    const source = item.source;
    if (!source || item.node.place !== undefined) return item.node;
    const [a, b] = axis === "column" ? (["margin-left", "margin-right"] as const) : (["margin-top", "margin-bottom"] as const);
    const first = source.typed[a] ?? "0px";
    const second = source.typed[b] ?? "0px";
    if (first === "auto" || second === "auto") {
      item.node.alignSelf = first === "auto" && second === "auto" ? "center" : first === "auto" ? "end" : "start";
      return item.node;
    }
    if (px(first) === 0 && px(second) === 0) return item.node;
    if (px(first) < 0 || px(second) < 0) {
      this.problem(source, "negative margins are not carried: place overlapping decoration with position: absolute", "margin");
      return item.node;
    }
    const padding: Box = axis === "column" ? [0, round(px(second)), 0, round(px(first))] : [round(px(first)), 0, round(px(second)), 0];
    return { type: "frame", layout: "stack", padding, children: [item.node] };
  }

  /** A list's rows as one repeat: the first row drawn for each item, the header before it, stripes from the second. */
  private repeat(found: RepeatFound, container: CapturedElement): Node | undefined {
    const rows = found.rows.map((row) => this.build(row, container, found.list));
    const first = rows[0];
    if (!first) return undefined;
    const signature = (node: Node): string => JSON.stringify(shapeOf(node));
    found.rows.forEach((row, index) => {
      const built = rows[index];
      if (index > 0 && built && signature(built) !== signature(first))
        this.problem(row, `this row of ${found.list} is not drawn like the first: every row of a list is drawn alike, so the compiler keeps the first`);
    });
    const fillOf = (node: Node | undefined): string => (node && "fill" in node ? JSON.stringify(node.fill ?? null) : "null");
    let stripes: Paint | undefined;
    const second = rows[1];
    if (second && fillOf(second) !== fillOf(first) && second.type === "frame") {
      stripes = second.fill ?? "#ffffff00";
      rows.forEach((row, index) => {
        if (index > 1 && fillOf(row) !== fillOf(index % 2 === 0 ? first : second))
          this.problem(
            found.rows[index] ?? container,
            `the rows of ${found.list} alternate two fills at most: the first row's and the stripe`,
            "background-color",
          );
      });
    }
    const header = found.header ? this.build(found.header, container, undefined) : undefined;
    if (found.list === "lines") discountColumn(first, header);
    return { type: "repeat", list: found.list, row: first, ...(header && { header }), ...(stripes !== undefined && { stripes }) };
  }

  /** A `position: fixed` element: the page's header or footer region, or page art. */
  private region(element: CapturedElement, parent: CapturedElement): void {
    const node = this.build({ ...element, style: { ...element.style, position: "static" } }, parent);
    if (!node) return;
    const top = element.typed.top ?? "auto";
    const bottom = element.typed.bottom ?? "auto";
    if (px(top) === 0 && top !== "auto" && bottom === "auto") this.regions.header.push(node);
    else if (px(bottom) === 0 && bottom !== "auto") this.regions.footer.push(node);
    else {
      const place: NonNullable<Common["place"]> = { to: "page" };
      for (const side of SIDES) {
        const value = element.typed[side] ?? "auto";
        if (value.endsWith("px")) place[side] = round(px(value));
        else if (value.endsWith("%")) place[side] = percent(round(px(value)));
      }
      node.place = place;
      if (hasFact(node))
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
      this.problems.push({
        kind: input.kind,
        selector: "the page",
        reason: `loads ${url}: a design uses only its own files and eBill's fonts, and the kit fetches nothing`,
      });
    const body = merged(input.capture.body);
    for (const [name, css] of Object.entries(input.capture.colours)) {
      const hex = hexOf(css);
      if (hex && !Object.hasOwn(this.colours, camel(name))) this.colours[camel(name)] = hex;
    }
    this.binding = bindDesign(body, input.document);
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
    const margins = this.padding(body);
    const fill = this.fillOf(body);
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
    for (const node of [layout, ...this.regions.header, ...this.regions.footer]) conditions(node, new Set(["page"]));
    for (const [element, node] of this.nodes) {
      if (node.place !== undefined && hasFact(node))
        this.problem(
          element,
          "a fact inside a placed node: a placed node holds only decoration and fixed words, so a fact can never be pinned where it would be covered",
          "position",
        );
    }
    return { layout, page: { size: this.config.size, ...(margins && { margins }), ...(fill && { fill }) }, ...this.regions };
  }
}

/**
 * Each part that shows only an optional fact made conditional on it: the largest part whose only fact it is, below a
 * part that shows others. Inside a list's row only the discount column is (a cell hidden on one row would move the
 * row's other cells); a line without a value shows nothing there.
 */
function conditions(node: Node, parentFacts: Set<string>, inRow = false): void {
  const own = factsOf(node);
  if (own.size === 1 && parentFacts.size > 1) {
    const [fact = ""] = [...own];
    const condition = fact === "lines.discount" ? "lines:discounted" : fact === "invoice.discount" ? "invoice:discounted" : `has:${fact}`;
    if (OPTIONAL_FACTS.has(fact) && (!inRow || fact === "lines.discount")) {
      node.when = [...new Set([...(node.when ?? []), condition])];
      return;
    }
  }
  if (node.type === "frame") for (const child of node.children) conditions(child, own, inRow);
  if (node.type === "repeat") conditions(node.row, new Set([...own, "row"]), true);
}

function factsOf(node: Node): Set<string> {
  const out = new Set<string>();
  if (node.type === "field") out.add(node.fact);
  if (node.type === "frame") for (const child of node.children) for (const fact of factsOf(child)) out.add(fact);
  if (node.type === "repeat") for (const fact of factsOf(node.row)) out.add(fact);
  return out;
}

const hasFact = (node: Node): boolean => factsOf(node).size > 0 || (node.type === "slot" && node.slot !== "logo");

/** A row's discount cell, and the header cell above it, shown only when a line is discounted. */
function discountColumn(row: Node, header: Node | undefined): void {
  if (row.type !== "frame") return;
  row.children.forEach((cell, index) => {
    const facts = factsOf(cell);
    if (facts.size !== 1 || !facts.has("lines.discount")) return;
    if (header?.type === "frame" && header.children.length === row.children.length) {
      const above = header.children[index];
      if (above) above.when = ["lines:discounted"];
    }
  });
}

/** What makes two rows drawn alike: their nodes' kinds, facts, words and styles, not their sizes. */
function shapeOf(node: Node): unknown {
  switch (node.type) {
    case "frame":
      return ["frame", node.layout, node.children.map(shapeOf)];
    case "field":
      return ["field", node.fact, node.style];
    case "text":
      return ["text", node.style];
    case "repeat":
      return ["repeat", node.list, shapeOf(node.row)];
    case "slot":
      return ["slot", node.slot];
    case "shape":
      return ["shape", node.shape];
  }
}

function unite(rects: Rect[]): Rect {
  const real = rects.filter((rect) => rect.width > 0 || rect.height > 0);
  if (real.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...real.map((rect) => rect.x));
  const y = Math.min(...real.map((rect) => rect.y));
  return { x, y, width: Math.max(...real.map((rect) => rect.x + rect.width)) - x, height: Math.max(...real.map((rect) => rect.y + rect.height)) - y };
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

/** Each kind's design compiled into one template, with every problem found. */
export function compileDesigns(inputs: KindInput[], config: DesignConfig): Compiled {
  const compiler = new Compiler(config);
  const layouts: Template["layouts"] = {};
  const header: Node[] = [];
  const footer: Node[] = [];
  const art: Node[] = [];
  let page: Template["page"] | undefined;
  const pageOf: Partial<Record<Kind, Template["page"]>> = {};
  for (const input of inputs) {
    const compiled = compiler.compileKind(input);
    layouts[input.kind] = compiled.layout;
    pageOf[input.kind] = compiled.page;
    page ??= compiled.page;
    if (JSON.stringify(compiled.page) !== JSON.stringify(page))
      compiler.problems.push({
        kind: input.kind,
        selector: "body",
        reason: "every kind's page has the same margins (the body's padding) and background: they differ from the first design's",
      });
    const tag = (nodes: Node[], into: Node[]): void => {
      for (const node of nodes) into.push({ ...node, when: [...(node.when ?? []), `kind:${input.kind}`] });
    };
    tag(compiled.header, header);
    tag(compiled.footer, footer);
    tag(compiled.art, art);
  }
  /** A region drawn alike for every kind is one region; otherwise each kind's, by its condition. */
  const region = (nodes: Node[]): Node | undefined => {
    if (nodes.length === 0) return undefined;
    const bare = nodes.map((node) => ({ ...node, when: (node.when ?? []).filter((one) => !one.startsWith("kind:")) }));
    const same = inputs.length === nodes.length && bare.every((node) => JSON.stringify(node) === JSON.stringify(bare[0]));
    const one = (node: Node): Node => {
      const copy = { ...node };
      if (copy.when?.length === 0) delete copy.when;
      return copy;
    };
    if (same && bare[0]) return one(bare[0]);
    return nodes.length === 1 && nodes[0] ? nodes[0] : { type: "frame", layout: "stack", children: nodes };
  };
  const pageHeader = region(header);
  const pageFooter = region(footer);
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
  const template: Template = {
    format: FORMAT,
    theme: { colours, faces: compiler.faces, styles: compiler.styles },
    words: compiler.words,
    layouts,
    page: {
      ...(page ?? { size: config.size }),
      ...(pageHeader && { header: pageHeader }),
      ...(pageFooter && { footer: pageFooter }),
      ...(art.length > 0 && { art }),
    },
  };
  return { template, problems: compiler.problems };
}
