// Decoration as BoundView draws it (Confluence 24248323, sections 4.1 and 11): a frame's fill and borders, a shape, the
// logo. A shape's rotate, scale, skew and flip are worked into its coordinates about its centre, and its view box (when
// it has one) is stretched over its box; a rectangle that is turned, an ellipse, a polygon and a path become path data
// of M, L, Q, C and Z. BoundView has no round caps: a dotted border is square dots. BoundView dashes lines only, so
// another shape's dashed outline is drawn as a path of dashes (dashes.ts).
import type { BTPBoundViewElement } from "@btps/sdk/boundview";
import type { Border, Transform } from "../node-parts.ts";
import type { FrameBox, ImageBox, ShapeBox } from "./boxes.ts";
import { dashedData, polylines } from "./dashes.ts";
import { IDENTITY, multiply, rotate, round2, scale, scaleOf, skew, translate, type Matrix, type Point } from "./numbers.ts";
import { pathData, toCommands, type Command } from "./path-commands.ts";
import type { Rect, Theme } from "./theme.ts";

export type Element = BTPBoundViewElement;

const K = 0.5522847498;

/** A rectangle, its corners rounded by `radius` (one, or top left, top right, bottom right, bottom left). */
function rectCommands(w: number, h: number, radius: number | readonly number[] | undefined): Command[] {
  const limit = Math.min(w, h) / 2;
  const [tl, tr, br, bl] = (Array.isArray(radius) ? radius : [radius ?? 0, radius ?? 0, radius ?? 0, radius ?? 0]).map((r: number) => Math.min(r, limit));
  const corner = (to: Point, c1: Point, c2: Point): Command => ({ type: "C", c1, c2, to });
  const out: Command[] = [
    { type: "M", to: [tl ?? 0, 0] },
    { type: "L", to: [w - (tr ?? 0), 0] },
  ];
  if (tr) out.push(corner([w, tr], [w - tr + tr * K, 0], [w, tr - tr * K]));
  out.push({ type: "L", to: [w, h - (br ?? 0)] });
  if (br) out.push(corner([w - br, h], [w, h - br + br * K], [w - br + br * K, h]));
  out.push({ type: "L", to: [bl ?? 0, h] });
  if (bl) out.push(corner([0, h - bl], [bl - bl * K, h], [0, h - bl + bl * K]));
  out.push({ type: "L", to: [0, tl ?? 0] });
  if (tl) out.push(corner([tl, 0], [0, tl - tl * K], [tl - tl * K, 0]));
  out.push({ type: "Z" });
  return out;
}

function ellipseCommands(w: number, h: number): Command[] {
  const [rx, ry] = [w / 2, h / 2];
  const at = (x: number, y: number): Point => [rx + x, ry + y];
  return [
    { type: "M", to: at(rx, 0) },
    { type: "C", c1: at(rx, ry * K), c2: at(rx * K, ry), to: at(0, ry) },
    { type: "C", c1: at(-rx * K, ry), c2: at(-rx, ry * K), to: at(-rx, 0) },
    { type: "C", c1: at(-rx, -ry * K), c2: at(-rx * K, -ry), to: at(0, -ry) },
    { type: "C", c1: at(rx * K, -ry), c2: at(rx, -ry * K), to: at(rx, 0) },
    { type: "Z" },
  ];
}

/** A shape's transform about its box's centre, its own extra turn (a decorative repeat's) included. */
function transformOf(transform: Transform | undefined, box: Rect, turn: number): Matrix {
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
  const flip = (on: boolean | undefined) => (on ? -1 : 1);
  const own = multiply(
    multiply(rotate((transform?.rotate ?? 0) + turn), skew(transform?.skewX ?? 0, transform?.skewY ?? 0)),
    scale((transform?.scaleX ?? 1) * flip(transform?.flipX), (transform?.scaleY ?? 1) * flip(transform?.flipY)),
  );
  return multiply(multiply(translate(cx, cy), own), translate(-cx, -cy));
}

const isIdentity = (m: Matrix) => m.every((value, at) => Math.abs(value - (IDENTITY[at] ?? 0)) < 1e-9);

function shapeCommands(box: ShapeBox): Command[] {
  const { shape } = box;
  if (shape.shape === "rect") return rectCommands(box.w, box.h, shape.radius);
  if (shape.shape === "ellipse") return ellipseCommands(box.w, box.h);
  const [vw, vh] = shape.viewBox ?? [box.w, box.h];
  const fit: Matrix = scale(vw > 0 ? box.w / vw : 1, vh > 0 ? box.h / vh : 1);
  const own: Command[] =
    shape.shape === "polygon"
      ? [...(shape.points ?? []).map(([x, y], at): Command => ({ type: at === 0 ? "M" : "L", to: [x, y] })), { type: "Z" }]
      : toCommands(shape.d ?? "");
  return own.map((command) => fitted(command, fit));
}

function fitted(command: Command, m: Matrix): Command {
  const p = ([x, y]: Point): Point => [m[0] * x + m[4], m[3] * y + m[5]];
  if (command.type === "Z") return command;
  if (command.type === "Q") return { type: "Q", c1: p(command.c1), to: p(command.to) };
  if (command.type === "C") return { type: "C", c1: p(command.c1), c2: p(command.c2), to: p(command.to) };
  return { type: command.type, to: p(command.to) };
}

const opacityOf = (opacity: number | undefined) => (opacity === undefined || opacity === 1 ? {} : { opacity });

function lineShape(box: ShapeBox, theme: Theme, m: Matrix): Element[] {
  const { shape } = box;
  if (shape.stroke === undefined || shape.strokeWidth === undefined) return [];
  const [vw, vh] = shape.viewBox ?? [box.w, box.h];
  const at = ([x, y]: readonly [number, number]): [number, number] => {
    const px = box.ax + (vw > 0 ? (x * box.w) / vw : x);
    const py = box.ay + (vh > 0 ? (y * box.h) / vh : y);
    return [round2(m[0] * px + m[2] * py + m[4]), round2(m[1] * px + m[3] * py + m[5])];
  };
  const from = at(shape.from ?? [0, 0]);
  const to = at(shape.grow ? [shape.viewBox ? vw : box.w, (shape.to ?? [0, 0])[1]] : (shape.to ?? [box.w, 0]));
  const stroke = theme.colour(shape.stroke);
  return [{ type: "line", from, to, stroke, strokeWidth: round2(shape.strokeWidth * scaleOf(m)), ...dashOf(shape.dash), ...opacityOf(shape.opacity) }];
}

const dashOf = (dash: readonly [number, number] | undefined) => (dash ? { dash: [round2(dash[0]), round2(dash[1])] as [number, number] } : {});

/** A shape on the page. */
export function shapeElements(box: ShapeBox, theme: Theme): Element[] {
  const { shape } = box;
  const rect = { x: box.ax, y: box.ay, w: box.w, h: box.h };
  const m = transformOf(shape.transform, rect, box.turn ?? 0);
  if (shape.shape === "line") return lineShape(box, theme, m);
  if (shape.dash !== undefined && shape.stroke !== undefined) return dashedShape(box, theme, m);
  const fill = shape.fill === undefined ? {} : { fill: theme.paint(shape.fill, rect) };
  const stroke = shape.stroke === undefined ? {} : { stroke: theme.colour(shape.stroke), strokeWidth: round2((shape.strokeWidth ?? 1) * scaleOf(m)) };
  if (shape.shape === "rect" && isIdentity(m)) {
    const radius = typeof shape.radius === "number" ? { radius: round2(shape.radius) } : {};
    return [
      {
        type: "rect",
        x: round2(rect.x),
        y: round2(rect.y),
        width: round2(rect.w),
        height: round2(rect.h),
        ...radius,
        ...fill,
        ...stroke,
        ...opacityOf(shape.opacity),
      },
    ];
  }
  const d = pathData(shapeCommands(box), multiply(m, translate(rect.x, rect.y)));
  return [{ type: "path", d, ...fill, ...stroke, ...opacityOf(shape.opacity) }];
}

/** A dashed outline (BoundView dashes lines alone): the shape's fill, then its outline as one path of dashes. */
function dashedShape(box: ShapeBox, theme: Theme, m: Matrix): Element[] {
  const { shape } = box;
  const filled =
    shape.fill === undefined ? [] : shapeElements({ ...box, shape: { ...shape, stroke: undefined, strokeWidth: undefined, dash: undefined } }, theme);
  const d = dashedData(polylines(shapeCommands(box), multiply(m, translate(box.ax, box.ay))), shape.dash ?? [0, 0]);
  if (d === "" || shape.stroke === undefined) return filled;
  const width = round2((shape.strokeWidth ?? 1) * scaleOf(m));
  return [...filled, { type: "path", d, stroke: theme.colour(shape.stroke), strokeWidth: width, ...opacityOf(shape.opacity) }];
}

/** One side's border as lines: solid, dashed, square dots, or a double line of two thirds' width. */
function sideLines(border: Border, from: Point, to: Point, inward: Point, theme: Theme): Element[] {
  const w = border.width;
  const stroke = theme.colour(border.colour);
  const line = (offset: number, width: number, dash?: [number, number]): Element => ({
    type: "line",
    from: [round2(from[0] + inward[0] * offset), round2(from[1] + inward[1] * offset)],
    to: [round2(to[0] + inward[0] * offset), round2(to[1] + inward[1] * offset)],
    stroke,
    strokeWidth: round2(width),
    ...(dash ? { dash: [round2(dash[0]), round2(dash[1])] as [number, number] } : {}),
  });
  if (w <= 0) return [];
  if (border.style === "double") return [line(w / 6, w / 3), line((5 * w) / 6, w / 3)];
  if (border.style === "dashed") return [line(w / 2, w, [3 * w, 2 * w])];
  if (border.style === "dotted") return [line(w / 2, w, [w, w])];
  return [line(w / 2, w)];
}

const sameBorder = (a: Border, b: Border | undefined) => a.width === b?.width && a.style === b.style && a.colour === b.colour;

/** A frame's fill and borders: one stroked rectangle when all four sides are one solid border, else a line a side. */
export function frameElements(box: FrameBox, theme: Theme): Element[] {
  const rect = { x: box.ax, y: box.ay, w: box.w, h: box.h };
  const out: Element[] = [];
  const radius =
    typeof box.radius === "number"
      ? { radius: round2(box.radius) }
      : Array.isArray(box.radius)
        ? { radius: box.radius.map(round2) as [number, number, number, number] }
        : {};
  const opacity = opacityOf(box.opacity);
  if (box.fill !== undefined && rect.w > 0 && rect.h > 0)
    out.push({
      type: "rect",
      x: round2(rect.x),
      y: round2(rect.y),
      width: round2(rect.w),
      height: round2(rect.h),
      ...radius,
      fill: theme.paint(box.fill, rect),
      ...opacity,
    });
  const { top, right, bottom, left } = box.borders;
  if (top?.style === "solid" && sameBorder(top, right) && sameBorder(top, bottom) && sameBorder(top, left)) {
    const half = top.width / 2;
    const inner = {
      type: "rect" as const,
      x: round2(rect.x + half),
      y: round2(rect.y + half),
      width: round2(rect.w - top.width),
      height: round2(rect.h - top.width),
    };
    return [...out, { ...inner, ...radius, stroke: theme.colour(top.colour), strokeWidth: round2(top.width), ...opacity }];
  }
  const [x0, y0, x1, y1] = [rect.x, rect.y, rect.x + rect.w, rect.y + rect.h];
  if (top) out.push(...sideLines(top, [x0, y0], [x1, y0], [0, 1], theme));
  if (bottom) out.push(...sideLines(bottom, [x0, y1], [x1, y1], [0, -1], theme));
  if (left) out.push(...sideLines(left, [x0, y0], [x0, y1], [1, 0], theme));
  if (right) out.push(...sideLines(right, [x1, y0], [x1, y1], [-1, 0], theme));
  return out;
}

/** An image: fitted inside its box and centred, keeping its proportions (the logo always), or filling the box. */
export function imageElement(box: ImageBox): Element {
  if (box.fit === "fill") return { type: "image", image: box.image, x: round2(box.ax), y: round2(box.ay), width: round2(box.w), height: round2(box.h) };
  const fit = Math.min(box.w / box.pixels.width, box.h / box.pixels.height);
  const [w, h] = [box.pixels.width * fit, box.pixels.height * fit];
  return { type: "image", image: box.image, x: round2(box.ax + (box.w - w) / 2), y: round2(box.ay + (box.h - h) / 2), width: round2(w), height: round2(h) };
}

/** The signature's box: the receiver draws the document's own signature in it, in `colour`. */
export const signatureElement = (box: ImageBox, colour: string): Element => ({
  type: "signature",
  x: round2(box.ax),
  y: round2(box.ay),
  width: round2(box.w),
  height: round2(box.h),
  colour,
});
