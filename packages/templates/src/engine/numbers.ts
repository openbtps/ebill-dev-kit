// Numbers as a BoundView writes them, and the affine transforms a shape's rotate, scale, skew and flip become
// (Confluence 24248323, section 4.1: transforms are worked into the coordinates). BoundView takes at most two decimals.

/** An affine transform, as SVG's matrix(a b c d e f). */
export type Matrix = readonly [number, number, number, number, number, number];
export type Point = readonly [number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

export const apply = (m: Matrix, [x, y]: Point): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

export const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
export const scale = (x: number, y: number): Matrix => [x, 0, 0, y, 0, 0];

const radians = (degrees: number) => (degrees * Math.PI) / 180;

export const rotate = (degrees: number): Matrix => {
  const cos = Math.cos(radians(degrees));
  const sin = Math.sin(radians(degrees));
  return [cos, sin, -sin, cos, 0, 0];
};

export const skew = (xDegrees: number, yDegrees: number): Matrix => [1, Math.tan(radians(yDegrees)), Math.tan(radians(xDegrees)), 1, 0, 0];

/** `value` to two decimals, never "-0". */
export function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

/** `value` up to the next hundredth: a width that is never less than what it holds. */
export const ceil2 = (value: number): number => round2(Math.ceil(value * 100 - 1e-6) / 100);

/** A number as path data writes it: at most two decimals, a digit before any point. */
export const num = (value: number): string => String(round2(value));

/** How much a matrix scales lengths, on average: a stroke's width through it. */
export const scaleOf = (m: Matrix): number => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
