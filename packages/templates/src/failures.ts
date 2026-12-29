// What a check says is wrong: the check's name, where in the template (a JSON path such as `layouts.invoice.children[2]`),
// and why, in words the dev kit shows the developer unchanged. eBill and the dev kit say the same words.
import type { z } from "zod";

export type TemplateCheck = "schema" | "size" | "nodes" | "words" | "fonts" | "facts" | "required-facts" | "placed-node" | "conditions" | "limits";

export interface TemplateFailure {
  check: TemplateCheck;
  path: string;
  reason: string;
}

export type Path = readonly PropertyKey[];

/** A path as the developer reads it: `layouts.invoice.children[2].fact`. */
export function pathOf(path: Path): string {
  let out = "";
  for (const part of path) out += typeof part === "number" ? `[${String(part)}]` : `${out ? "." : ""}${String(part)}`;
  return out || "(the template)";
}

export function failure(check: TemplateCheck, path: Path, reason: string): TemplateFailure {
  return { check, path: pathOf(path), reason };
}

function reasonOf(issue: z.core.$ZodIssue): string {
  switch (issue.code) {
    case "invalid_type":
      return issue.input === undefined ? "is required" : `must be ${issue.expected === "array" ? "a list" : `a ${issue.expected}`}`;
    case "unrecognized_keys":
      return `unknown key${issue.keys.length > 1 ? "s" : ""}: ${issue.keys.join(", ")}`;
    case "invalid_value":
      return `must be one of: ${issue.values.map(String).join(", ")}`;
    case "invalid_union":
      return "is none of the shapes this place takes";
    default:
      return issue.message;
  }
}

/** Zod's issues as failures. A custom issue may name its own check in `params.check`. */
export function failuresOf(error: z.ZodError): TemplateFailure[] {
  return error.issues.map((issue) => {
    const params = issue.code === "custom" ? (issue.params as { check?: TemplateCheck } | undefined) : undefined;
    return failure(params?.check ?? "schema", issue.path, reasonOf(issue));
  });
}
