// What compiling a template for one document found wrong: the check, the node it is about (`#id`, or its path in the
// template, as the static checks name one), and why, in the words the dev kit shows the developer.

export type CompileCheck =
  | "layout"
  | "fonts"
  | "pages"
  | "too-long"
  | "paths"
  | "images"
  | "well-formed"
  | "key-facts"
  | "shown-in-full"
  | "not-hidden"
  | "contrast"
  | "smallest-fact"
  | "size";

export interface CompileFailure {
  check: CompileCheck;
  node: string;
  reason: string;
}
