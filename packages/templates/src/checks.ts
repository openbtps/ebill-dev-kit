// The static checks (Confluence 24248323, section 8.1): what eBill's push job and the dev kit's `validate` run on a
// template's JSON, with the same words. Nesting and size first, so nothing deeper or larger is read; then the schema; then what a schema
// cannot say. A template with no failures is one eBill may compile; compiling the stress documents checks the rest.
import { factFailures } from "./check-facts.ts";
import { limitChecks } from "./check-limits.ts";
import { referenceChecks } from "./check-refs.ts";
import { failure, failuresOf, type TemplateFailure } from "./failures.ts";
import { LIMITS } from "./limits.ts";
import { templateSchema, type Template } from "./schema.ts";

/** How deeply `value` nests, counted without recursion, stopping once past `limit`. */
function nesting(value: unknown, limit: number): number {
  let deepest = 0;
  const stack: [unknown, number][] = [[value, 1]];
  for (let item = stack.pop(); item; item = stack.pop()) {
    const [inner, depth] = item;
    if (typeof inner !== "object" || inner === null) continue;
    deepest = Math.max(deepest, depth);
    if (deepest > limit) return deepest;
    for (const child of Object.values(inner)) stack.push([child, depth + 1]);
  }
  return deepest;
}

// A node is at most four objects deep beneath its parent node (a repeat's child, a frame's children list), and the
// template's own parts take a few more.
const RAW_DEPTH = LIMITS.depth * 4 + 8;

/** `raw` read as a template, or why it cannot be. */
export function parseTemplate(raw: unknown): { template: Template; failures: [] } | { template?: undefined; failures: TemplateFailure[] } {
  if (nesting(raw, RAW_DEPTH) > RAW_DEPTH) return { failures: [failure("nodes", [], `nests more than ${String(LIMITS.depth)} nodes deep`)] };
  let json: string | undefined;
  try {
    json = JSON.stringify(raw);
  } catch {
    return { failures: [failure("schema", [], "must be JSON")] };
  }
  const bytes = new TextEncoder().encode(json).length;
  if (bytes > LIMITS.json) return { failures: [failure("size", [], `is ${String(bytes)} bytes as JSON; a template is at most ${String(LIMITS.json)}`)] };
  const result = templateSchema.safeParse(raw, { reportInput: true });
  return result.success ? { template: result.data, failures: [] } : { failures: failuresOf(result.error) };
}

/** Every static check on `raw`: none when it is a template eBill may compile. */
export function checkTemplate(raw: unknown): TemplateFailure[] {
  const { template, failures } = parseTemplate(raw);
  if (!template) return failures;
  return [...referenceChecks(template), ...factFailures(template), ...limitChecks(template)];
}

/** `raw` as a template, when every static check passes. */
export function templateOf(raw: unknown): Template | undefined {
  const { template } = parseTemplate(raw);
  return template && checkTemplate(template).length === 0 ? template : undefined;
}
