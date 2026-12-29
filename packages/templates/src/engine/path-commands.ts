// A shape's path data as a template writes it (SVG's commands, arcs and relative ones included) turned into the only
// commands BoundView carries (Confluence 24248323, section 4.1): absolute M, L, Q, C and Z. Arcs become cubic curves,
// S and T their reflected curves, H and V lines. Read, never run: path-data.ts has already refused anything else.
import { apply, num, type Matrix, type Point } from "./numbers.ts";

export type Command = { type: "M" | "L"; to: Point } | { type: "Q"; c1: Point; to: Point } | { type: "C"; c1: Point; c2: Point; to: Point } | { type: "Z" };

const ARITY: Readonly<Record<string, number>> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
const TOKEN = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)|[\s,]+/gy;

interface State {
  out: Command[];
  at: Point;
  start: Point;
  lastC?: Point | undefined;
  lastQ?: Point | undefined;
}

/** Each command letter with its numbers. */
function segments(d: string): { letter: string; numbers: number[] }[] {
  const found: { letter: string; numbers: number[] }[] = [];
  TOKEN.lastIndex = 0;
  for (let match = TOKEN.exec(d); match !== null; match = TOKEN.exec(d)) {
    const [, letter, number] = match;
    if (letter !== undefined) found.push({ letter, numbers: [] });
    else if (number !== undefined) found.at(-1)?.numbers.push(Number(number));
  }
  return found;
}

const reflect = (point: Point | undefined, about: Point): Point => (point ? [2 * about[0] - point[0], 2 * about[1] - point[1]] : about);

/** One arc segment of at most a quarter turn, as a cubic curve. */
function arcSegment(centre: Point, radii: Point, phi: number, from: number, to: number): Command {
  const [rx, ry] = radii;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const at = (angle: number): Point => [
    centre[0] + rx * Math.cos(angle) * cos - ry * Math.sin(angle) * sin,
    centre[1] + rx * Math.cos(angle) * sin + ry * Math.sin(angle) * cos,
  ];
  const slope = (angle: number): Point => [-rx * Math.sin(angle) * cos - ry * Math.cos(angle) * sin, -rx * Math.sin(angle) * sin + ry * Math.cos(angle) * cos];
  const k = (4 / 3) * Math.tan((to - from) / 4);
  const [p1, p2, d1, d2] = [at(from), at(to), slope(from), slope(to)];
  return { type: "C", c1: [p1[0] + k * d1[0], p1[1] + k * d1[1]], c2: [p2[0] - k * d2[0], p2[1] - k * d2[1]], to: p2 };
}

const angleBetween = (u: Point, v: Point): number => {
  const sign = u[0] * v[1] - u[1] * v[0] < 0 ? -1 : 1;
  const dot = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v));
  return sign * Math.acos(Math.min(1, Math.max(-1, dot)));
};

interface Ellipse {
  centre: Point;
  radii: Point;
  phi: number;
  start: number;
  turn: number;
}

/** The ellipse an arc lies on, its radii grown if they cannot reach, and where on it the arc starts and how far it turns. */
function ellipseOf(from: Point, [rxIn, ryIn, degrees, large, sweep]: readonly number[], to: Point): Ellipse {
  let [rx, ry] = [Math.abs(rxIn ?? 0), Math.abs(ryIn ?? 0)];
  const phi = ((degrees ?? 0) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const [dx, dy] = [(from[0] - to[0]) / 2, (from[1] - to[1]) / 2];
  const [x1, y1] = [cos * dx + sin * dy, -sin * dx + cos * dy];
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) [rx, ry] = [rx * Math.sqrt(lambda), ry * Math.sqrt(lambda)];
  const top = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const coefficient = ((large ?? 0) === (sweep ?? 0) ? -1 : 1) * Math.sqrt(Math.max(0, top / (rx * rx * y1 * y1 + ry * ry * x1 * x1)));
  const [cx1, cy1] = [(coefficient * rx * y1) / ry, (-coefficient * ry * x1) / rx];
  const centre: Point = [cos * cx1 - sin * cy1 + (from[0] + to[0]) / 2, sin * cx1 + cos * cy1 + (from[1] + to[1]) / 2];
  const start = angleBetween([1, 0], [(x1 - cx1) / rx, (y1 - cy1) / ry]);
  let turn = angleBetween([(x1 - cx1) / rx, (y1 - cy1) / ry], [(-x1 - cx1) / rx, (-y1 - cy1) / ry]);
  if (sweep === 0 && turn > 0) turn -= 2 * Math.PI;
  if (sweep !== 0 && turn < 0) turn += 2 * Math.PI;
  return { centre, radii: [rx, ry], phi, start, turn };
}

/** An SVG arc as cubic curves (SVG 1.1, appendix F.6.5: from endpoints to a centre), a quarter turn at most each. */
export function arcToCurves(from: Point, parameters: readonly number[], to: Point): Command[] {
  if (from[0] === to[0] && from[1] === to[1]) return [];
  if ((parameters[0] ?? 0) === 0 || (parameters[1] ?? 0) === 0) return [{ type: "L", to }];
  const { centre, radii, phi, start, turn } = ellipseOf(from, parameters, to);
  const count = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-9));
  const curves = Array.from({ length: count }, (_, at) => arcSegment(centre, radii, phi, start + (turn * at) / count, start + (turn * (at + 1)) / count));
  const last = curves.at(-1);
  if (last?.type === "C") last.to = to;
  return curves;
}

type Step = (state: State, n: number[], relative: boolean) => void;

const point = (state: State, x: number | undefined, y: number | undefined, relative: boolean): Point =>
  relative ? [state.at[0] + (x ?? 0), state.at[1] + (y ?? 0)] : [x ?? 0, y ?? 0];

const lineTo = (state: State, to: Point) => {
  state.out.push({ type: "L", to });
  state.at = to;
};

const STEPS: Readonly<Record<string, Step>> = {
  m: (state, [x, y], relative) => {
    const to = point(state, x, y, relative);
    state.out.push({ type: "M", to });
    state.at = to;
    state.start = to;
  },
  l: (state, [x, y], relative) => {
    lineTo(state, point(state, x, y, relative));
  },
  h: (state, [x], relative) => {
    lineTo(state, [relative ? state.at[0] + (x ?? 0) : (x ?? 0), state.at[1]]);
  },
  v: (state, [y], relative) => {
    lineTo(state, [state.at[0], relative ? state.at[1] + (y ?? 0) : (y ?? 0)]);
  },
  c: (state, [x1, y1, x2, y2, x, y], relative) => {
    const [c1, c2, to] = [point(state, x1, y1, relative), point(state, x2, y2, relative), point(state, x, y, relative)];
    state.out.push({ type: "C", c1, c2, to });
    [state.at, state.lastC] = [to, c2];
  },
  s: (state, [x2, y2, x, y], relative) => {
    const [c1, c2, to] = [reflect(state.lastC, state.at), point(state, x2, y2, relative), point(state, x, y, relative)];
    state.out.push({ type: "C", c1, c2, to });
    [state.at, state.lastC] = [to, c2];
  },
  q: (state, [x1, y1, x, y], relative) => {
    const [c1, to] = [point(state, x1, y1, relative), point(state, x, y, relative)];
    state.out.push({ type: "Q", c1, to });
    [state.at, state.lastQ] = [to, c1];
  },
  t: (state, [x, y], relative) => {
    const [c1, to] = [reflect(state.lastQ, state.at), point(state, x, y, relative)];
    state.out.push({ type: "Q", c1, to });
    [state.at, state.lastQ] = [to, c1];
  },
  a: (state, n, relative) => {
    const to = point(state, n[5], n[6], relative);
    state.out.push(...arcToCurves(state.at, n.slice(0, 5), to));
    state.at = to;
  },
};

/** Path data as absolute M, L, Q, C and Z commands. */
export function toCommands(d: string): Command[] {
  const state: State = { out: [], at: [0, 0], start: [0, 0] };
  for (const { letter, numbers } of segments(d)) {
    const lower = letter.toLowerCase();
    const relative = letter === lower;
    if (lower === "z") {
      state.out.push({ type: "Z" });
      state.at = state.start;
      continue;
    }
    const arity = ARITY[lower] ?? 2;
    for (let at = 0; at + arity <= numbers.length; at += arity) {
      const [keepC, keepQ] = [state.lastC, state.lastQ];
      state.lastC = undefined;
      state.lastQ = undefined;
      if (lower === "s") state.lastC = keepC;
      if (lower === "t") state.lastQ = keepQ;
      // A move's further pairs are lines (SVG): `M 0 0 10 10` is a move, then a line.
      (STEPS[at > 0 && lower === "m" ? "l" : lower] ?? STEPS.l)?.(state, numbers.slice(at, at + arity), relative);
    }
  }
  return state.out;
}

/** Commands through `matrix`, written as BoundView path data. */
export function pathData(commands: readonly Command[], matrix: Matrix): string {
  const xy = (p: Point) => {
    const [x, y] = apply(matrix, p);
    return `${num(x)} ${num(y)}`;
  };
  return commands
    .map((command) => {
      if (command.type === "Z") return "Z";
      if (command.type === "Q") return `Q${xy(command.c1)} ${xy(command.to)}`;
      if (command.type === "C") return `C${xy(command.c1)} ${xy(command.c2)} ${xy(command.to)}`;
      return `${command.type}${xy(command.to)}`;
    })
    .join("");
}

/** The smallest box that holds every point the commands name (control points too: never smaller than the shape). */
export function boundsOf(commands: readonly Command[]): { left: number; top: number; right: number; bottom: number } {
  const points = commands.flatMap((command): Point[] => {
    if (command.type === "Z") return [];
    if (command.type === "Q") return [command.c1, command.to];
    if (command.type === "C") return [command.c1, command.c2, command.to];
    return [command.to];
  });
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return points.length === 0
    ? { left: 0, top: 0, right: 0, bottom: 0 }
    : { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}
