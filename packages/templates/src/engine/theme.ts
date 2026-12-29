// A template's theme, resolved for compiling: colours by role, paints in page coordinates, type styles with their
// faces, and spacing (Confluence 24248323, sections 4 and 4.2). A business's colours are used exactly as picked: eBill
// never deepens, lightens or swaps one. `readableOn:<role>` is the designer's own choice of text for a colour: of the
// template's text and page colours, the one that reads best on it.
import type { BTPBoundViewElement } from "@btps/sdk/boundview";
import type { Spacing } from "../node-parts.ts";
import type { Paint, TextColour } from "../paint.ts";
import type { Template } from "../schema.ts";
import { contrast, rgbaOf } from "./colour.ts";

export type ViewPaint = NonNullable<Extract<BTPBoundViewElement, { type: "rect" }>["fill"]>;
export type Side4 = [number, number, number, number];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How a piece of text is set: its face (a catalogue id), size and the rest, resolved from the theme. */
export interface TypeSpec {
  face: string;
  weight: number;
  size: number;
  letterSpacing: number;
  transform?: "uppercase" | "lowercase" | undefined;
  lineHeight?: number | undefined;
  align: "start" | "centre" | "end";
  colour: string;
}

export interface TypeNode {
  style?: string | undefined;
  face?: string | undefined;
  fontSize?: number | undefined;
  letterSpacing?: number | undefined;
  case?: "upper" | "lower" | "none" | undefined;
  lineHeight?: number | undefined;
  align?: "start" | "centre" | "end" | undefined;
  colour?: TextColour | undefined;
}

const CASES = { upper: "uppercase", lower: "lowercase", none: undefined } as const;

export class Theme {
  private readonly colours = new Map<string, string>();
  private readonly template: Template;

  // A field and an assignment, not a parameter property: node runs this file by stripping its types.
  constructor(template: Template) {
    this.template = template;
    for (const [role, entry] of Object.entries(template.theme.colours)) this.colours.set(role, typeof entry === "string" ? entry : entry.value);
  }

  /** A role or hex colour as hex; an unknown role (refused statically) as the text colour. */
  colour(colour: string): string {
    return colour.startsWith("#") ? colour : (this.colours.get(colour) ?? this.colours.get("text") ?? "#000000");
  }

  /** A text's solid colour. `readableOn:<role>`: the template's text or page colour, whichever reads better on that role. */
  textColour(colour: TextColour): string {
    if (!colour.startsWith("readableOn:")) return this.colour(colour).slice(0, 7);
    const on = rgbaOf(this.colour(colour.slice("readableOn:".length)));
    const choices = [this.colour("text"), this.colour("page")].map((hex) => hex.slice(0, 7));
    const score = (hex: string) => contrast(rgbaOf(hex).slice(0, 3) as [number, number, number], [on[0], on[1], on[2]]);
    return choices.reduce((best, hex) => (score(hex) > score(best) ? hex : best));
  }

  /** A paint over `box`, in page coordinates: a gradient's line or circle placed on the page as BoundView draws it. */
  paint(paint: Paint, box: Rect): ViewPaint {
    if (typeof paint === "string") return this.colour(paint);
    if ("linear" in paint) {
      const angle = (paint.linear.angle * Math.PI) / 180;
      const [dx, dy] = [Math.sin(angle), -Math.cos(angle)];
      const half = (Math.abs(box.w * dx) + Math.abs(box.h * dy)) / 2;
      const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
      return {
        linear: {
          from: [round(cx - dx * half), round(cy - dy * half)],
          to: [round(cx + dx * half), round(cy + dy * half)],
          stops: this.stops(paint.linear.stops),
        },
      };
    }
    const [fx, fy] = paint.radial.centre ?? [0.5, 0.5];
    const centre: [number, number] = [box.x + fx * box.w, box.y + fy * box.h];
    const farthest = Math.max(...[box.x, box.x + box.w].flatMap((x) => [box.y, box.y + box.h].map((y) => Math.hypot(x - centre[0], y - centre[1]))));
    const radius = paint.radial.radius === undefined ? farthest : paint.radial.radius * Math.max(box.w, box.h);
    return { radial: { centre: [round(centre[0]), round(centre[1])], radius: round(radius), stops: this.stops(paint.radial.stops) } };
  }

  private stops(stops: readonly (readonly [number, string])[]): [number, string][] {
    return stops.map(([offset, colour]) => [offset, this.colour(colour)]);
  }

  /** Space as four sides (top, right, bottom, left). */
  spacing(spacing: Spacing | undefined): Side4 {
    if (spacing === undefined) return [0, 0, 0, 0];
    if (typeof spacing === "number") return [spacing, spacing, spacing, spacing];
    if (Array.isArray(spacing)) return [...spacing];
    const named = this.template.theme.spacing?.[spacing] ?? 0;
    return [named, named, named, named];
  }

  /** How `node` is set: its own overrides over its style, its style over `fallback`. */
  type(node: TypeNode, fallback: string): TypeSpec {
    const styles = this.template.theme.styles;
    const style: Style = styles[node.style ?? fallback] ?? styles[fallback] ?? styles.body ?? { face: "body", size: 13 };
    const own = { ...style, ...definedOf(node) };
    const face = this.template.theme.faces[own.face] ?? this.template.theme.faces.body ?? "";
    return {
      face,
      weight: Number(face.split("/")[1] ?? 400),
      size: node.fontSize ?? style.size,
      letterSpacing: own.letterSpacing ?? 0,
      transform: CASES[own.case ?? "none"],
      lineHeight: own.lineHeight,
      align: node.align ?? "start",
      colour: this.textColour(own.colour ?? "text"),
    };
  }

  /** The page's background, when it has one. */
  get pageBackground(): Paint | undefined {
    return this.template.page.background;
  }
}

const round = (value: number) => Math.round(value * 100) / 100;

type Style = Template["theme"]["styles"][string];

/** A node's own type overrides, those it sets: each wins over its style's. */
const definedOf = (node: TypeNode): Partial<Style> =>
  Object.fromEntries(
    Object.entries({ face: node.face, letterSpacing: node.letterSpacing, case: node.case, lineHeight: node.lineHeight, colour: node.colour }).filter(
      ([, value]) => value !== undefined,
    ),
  );
