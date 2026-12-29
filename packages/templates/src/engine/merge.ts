// Fewer elements for the same picture (Confluence 24248323, section 11: ArtF's 230 polygons are one path a colour):
// decoration drawn one after another in the same paint is joined into one element: paths whose outlines do not
// overlap, table rules that meet end to end, and stripes or fills side by side. Facts are never joined.
import { LIMITS } from "../limits.ts";
import type { Emitted } from "./emit.ts";
import type { Element } from "./shapes.ts";

type Path = Extract<Element, { type: "path" }>;
type Line = Extract<Element, { type: "line" }>;
type Rect = Extract<Element, { type: "rect" }>;

const samePaint = (a: Element, b: Element, keys: readonly string[]) =>
  keys.every((key) => JSON.stringify((a as Record<string, unknown>)[key]) === JSON.stringify((b as Record<string, unknown>)[key]));

/** The box a path's points reach (every number of eBill's own path data is a coordinate, in pairs). */
function reach(d: string): [number, number, number, number] {
  const numbers = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const xs = numbers.filter((_, at) => at % 2 === 0);
  const ys = numbers.filter((_, at) => at % 2 === 1);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

const apart = (a: readonly number[], b: readonly number[]) =>
  (a[2] ?? 0) <= (b[0] ?? 0) || (b[2] ?? 0) <= (a[0] ?? 0) || (a[3] ?? 0) <= (b[1] ?? 0) || (b[3] ?? 0) <= (a[1] ?? 0);

function joinPaths(a: Path, b: Path): Path | undefined {
  if (!samePaint(a, b, ["fill", "stroke", "strokeWidth", "opacity", "fillRule"]) || a.d.length + b.d.length > LIMITS.path) return undefined;
  return apart(reach(a.d), reach(b.d)) ? { ...a, d: a.d + b.d } : undefined;
}

const close = (a: number, b: number) => Math.abs(a - b) < 0.011;

function joinLines(a: Line, b: Line): Line | undefined {
  if (!samePaint(a, b, ["stroke", "strokeWidth", "dash", "opacity"]) || a.dash !== undefined) return undefined;
  const flat = close(a.from[1], a.to[1]) && close(b.from[1], b.to[1]) && close(a.from[1], b.from[1]) && close(a.to[0], b.from[0]);
  const upright = close(a.from[0], a.to[0]) && close(b.from[0], b.to[0]) && close(a.from[0], b.from[0]) && close(a.to[1], b.from[1]);
  return flat || upright ? { ...a, to: b.to } : undefined;
}

function joinRects(a: Rect, b: Rect): Rect | undefined {
  if (a.stroke !== undefined || b.stroke !== undefined || a.radius !== undefined || b.radius !== undefined || typeof a.fill !== "string") return undefined;
  if (!samePaint(a, b, ["fill", "opacity"]) || !close(a.y, b.y) || !close(a.height, b.height) || !close(a.x + a.width, b.x)) return undefined;
  return { ...a, width: Math.round((b.x + b.width - a.x) * 100) / 100 };
}

function join(a: Element, b: Element): Element | undefined {
  if (a.type === "path" && b.type === "path") return joinPaths(a, b);
  if (a.type === "line" && b.type === "line") return joinLines(a, b);
  if (a.type === "rect" && b.type === "rect") return joinRects(a, b);
  return undefined;
}

/** The box an element covers, roughly but never less: what a later element must not overlap to be drawn earlier. */
function boxOf(element: Element): [number, number, number, number] {
  switch (element.type) {
    case "path":
      return reach(element.d);
    case "line": {
      const half = element.strokeWidth / 2;
      const [[x1, y1], [x2, y2]] = [element.from, element.to];
      return [Math.min(x1, x2) - half, Math.min(y1, y2) - half, Math.max(x1, x2) + half, Math.max(y1, y2) + half];
    }
    case "text":
    case "label":
      return [element.x, element.y - element.size * 1.5, element.x + element.width, element.y + element.size];
    default: {
      const half = element.type === "rect" && element.stroke !== undefined ? (element.strokeWidth ?? 0) / 2 : 0;
      return [element.x - half, element.y - half, element.x + element.width + half, element.y + element.height + half];
    }
  }
}

const LOOK_BACK = 48;

/**
 * Decoration with same-paint elements joined: each element joins the latest earlier one it can, when nothing drawn
 * between the two touches it, so joining (drawing it earlier) changes nothing on the page.
 */
export function merged(decoration: readonly Emitted[]): Emitted[] {
  const out: Emitted[] = [];
  const boxes: [number, number, number, number][] = [];
  for (const item of decoration) {
    const box = boxOf(item.element);
    let joinedAt = -1;
    for (let at = out.length - 1; at >= Math.max(0, out.length - LOOK_BACK) && item.fact === undefined; at--) {
      const earlier = out[at];
      const joined = earlier && earlier.fact === undefined ? join(earlier.element, item.element) : undefined;
      if (earlier && joined) {
        earlier.element = joined;
        boxes[at] = boxOf(joined);
        joinedAt = at;
        break;
      }
      if (!apart(boxes[at] ?? [0, 0, 0, 0], box)) break;
    }
    if (joinedAt < 0) {
      out.push({ ...item });
      boxes.push(box);
    }
  }
  return out;
}
