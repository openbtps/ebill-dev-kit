// The small rules every part of an app's files shares (manifest.ts; the settings components, settings.ts). eBill
// checks the same, with the same names and words (openbtps/ebill-sass, packages/domain/marketplace/src/check-rules.ts).
import { z } from "zod";

export function fail(ctx: z.RefinementCtx, check: string, reason: string, path: PropertyKey[] = []): void {
  ctx.addIssue({ code: "custom", message: reason, params: { check }, path });
}

export function httpsProblem(value: string): string | undefined {
  if (!URL.canParse(value)) return "must be a full URL starting with https://";
  const url = new URL(value);
  if (url.protocol !== "https:") return "must use https://";
  if (url.username || url.password) return "must not contain a user name or password";
  return undefined;
}

const segmenter = new Intl.Segmenter();

function characters(value: string): number {
  let count = 0;
  for (const segment of segmenter.segment(value)) if (segment.segment) count++;
  return count;
}

export const text = (min: number, max: number) =>
  z.string().superRefine((value, ctx) => {
    if (characters(value.trim()) < min || characters(value) > max)
      fail(ctx, "length", min === 0 ? `must be at most ${String(max)} characters` : `must be ${String(min)} to ${String(max)} characters`);
  });

export const https = z.string().superRefine((value, ctx) => {
  const problem = httpsProblem(value);
  if (problem) fail(ctx, "https-url", problem);
});

export const count = <T extends z.ZodType>(item: T, min: number, max: number) =>
  z.array(item).superRefine((value, ctx) => {
    if (value.length < min || value.length > max) {
      fail(ctx, "count", min === 0 ? `must have at most ${String(max)} entries` : `must have ${String(min)} to ${String(max)} entries`);
    }
  });

export function noDuplicates(check: string) {
  return (values: string[], ctx: z.RefinementCtx): void => {
    values.forEach((value, index) => {
      if (values.indexOf(value) !== index) fail(ctx, check, `"${value}" is listed more than once`, [index]);
    });
  };
}
