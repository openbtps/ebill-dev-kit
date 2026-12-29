// Dashes on a shape's outline (Confluence 24248323, section 4.1). BoundView draws a dash only on a line, so a dashed
// rectangle, ellipse, polygon or path is drawn as its fill (when it has one) and its outline cut into dashes: one path of
// short strokes, the pattern carried round corners as a pen would. Curves are cut into sixteen straight steps, as the
// receiver reads them.
import { apply, num, type Matrix, type Point } from "./numbers.ts";
import type { Command } from "./path-commands.ts";

const STEPS = 16;

/** The outline's points on the page, one list a subpath; a closed one ends where it began. */
export function polylines(commands: readonly Command[], matrix: Matrix): Point[][] {
  const lines: Point[][] = [];
  let [at, start]: [Point, Point] = [
    [0, 0],
    [0, 0],
  ];
  const add = (point: Point) => {
    const line = lines.at(-1);
    if (line) line.push(apply(matrix, point));
    else lines.push([apply(matrix, at), apply(matrix, point)]);
    at = point;
  };
  for (const command of commands) {
    if (command.type === "M") {
      lines.push([apply(matrix, command.to)]);
      [at, start] = [command.to, command.to];
    } else if (command.type === "Z") {
      add(start);
      lines.push([apply(matrix, start)]);
    } else if (command.type === "Q" || command.type === "C") {
      const from = at;
      for (let step = 1; step <= STEPS; step++) add(curveAt(from, command, step / STEPS));
    } else add(command.to);
  }
  return lines.filter((line) => line.length > 1);
}

function curveAt(from: Point, command: Extract<Command, { type: "Q" | "C" }>, t: number): Point {
  const u = 1 - t;
  const mix = (axis: 0 | 1) =>
    command.type === "Q"
      ? u * u * from[axis] + 2 * u * t * command.c1[axis] + t * t * command.to[axis]
      : u * u * u * from[axis] + 3 * u * u * t * command.c1[axis] + 3 * u * t * t * command.c2[axis] + t * t * t * command.to[axis];
  return [mix(0), mix(1)];
}

/** Path data of the dashes along `lines`: `on` drawn, `off` left, from the start of each subpath. */
export function dashedData(lines: readonly Point[][], [on, off]: readonly [number, number]): string {
  const period = on + off;
  if (on <= 0 || period <= 0) return "";
  const parts: string[] = [];
  for (const line of lines) {
    let phase = 0;
    let drawing = false;
    for (let at = 1; at < line.length; at++) {
      const [a, b] = [line[at - 1] ?? [0, 0], line[at] ?? [0, 0]];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const point = (along: number): string => `${num(a[0] + ((b[0] - a[0]) * along) / length)} ${num(a[1] + ((b[1] - a[1]) * along) / length)}`;
      for (let done = 0; done < length - 1e-9;) {
        const into = phase % period;
        const inDash = into < on;
        const step = Math.min((inDash ? on : period) - into, length - done);
        if (inDash && !drawing) parts.push(`M${point(done)}`);
        if (inDash) parts.push(`L${point(done + step)}`);
        drawing = inDash && into + step < on;
        done += step;
        phase += step;
      }
    }
  }
  return parts.join("");
}
