// A shape's path data as a template may write it (Confluence 24248323, section 4.1): SVG's path commands, arcs and
// relative commands included. eBill's compiler turns it into the only commands BoundView carries (M, L, H, V, Q, C, Z);
// here it is only read, never run, and refused unless every command has its full count of numbers.
import { z } from "zod";
import { LIMITS } from "./limits.ts";

const ARITY: Readonly<Record<string, number>> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
const TOKEN = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)|([\s,]+)|(.)/gy;
const LARGEST = 100_000;

/** Whether `d` is path data: it starts with a move, and each command has whole groups of numbers, each finite. */
export function isPathData(d: string): boolean {
  let command: string | undefined;
  let numbers = 0;
  const complete = () => command === undefined || (ARITY[command] === 0 ? numbers === 0 : numbers > 0 && numbers % (ARITY[command] ?? 1) === 0);
  TOKEN.lastIndex = 0;
  for (let match = TOKEN.exec(d); match !== null; match = TOKEN.exec(d)) {
    const [, letter, number, , other] = match;
    if (other !== undefined) return false;
    if (letter !== undefined) {
      if (!complete() || (command === undefined && letter.toLowerCase() !== "m")) return false;
      command = letter.toLowerCase();
      numbers = 0;
    } else if (number !== undefined) {
      if (command === undefined || command === "z" || Math.abs(Number(number)) > LARGEST) return false;
      numbers++;
    }
  }
  return command !== undefined && complete();
}

export const pathDataSchema = z
  .string()
  .min(2)
  .max(LIMITS.path, { message: `must be at most ${String(LIMITS.path)} characters` })
  .refine(isPathData, { message: "must be path data: M, L, H, V, C, S, Q, T, A and Z commands, absolute or relative, each with its numbers" });
