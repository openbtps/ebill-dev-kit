// The limits that add up over a template: its nodes, how deep they nest, and per kind what everything that kind can
// draw adds up to: decoration elements, path characters, pieces of fixed words. Counted over the whole of what a kind
// draws, so a template within them is within them on any one page.
import { KINDS, type Kind } from "./facts.ts";
import { failure, type TemplateFailure } from "./failures.ts";
import { LIMITS } from "./limits.ts";
import type { Node } from "./nodes.ts";
import type { Template } from "./schema.ts";
import { allTrees, treesOf, visits } from "./walk.ts";
import { placeholdersOf, wordsLimitOf, wordsProblems } from "./words.ts";

/** About how many characters of BoundView path data a polygon of `points` becomes. */
const POLYGON_POINT_CHARACTERS = 14;

/** The decoration a node draws: elements and path characters, once. */
function decorationOf(node: Node): { elements: number; path: number } {
  if (node.type === "shape") {
    const path = node.d?.length ?? (node.points ? node.points.length * POLYGON_POINT_CHARACTERS : 0);
    return { elements: 1, path };
  }
  if (node.type === "image") return { elements: 1, path: 0 };
  if (node.type === "frame") {
    const borders = node.borders ? Object.keys(node.borders).length : 0;
    return { elements: (node.fill === undefined ? 0 : 1) + (node.border === undefined ? borders : 1), path: 0 };
  }
  return { elements: 0, path: 0 };
}

function nodeCountFailures(template: Template): TemplateFailure[] {
  let nodes = 0;
  let deepest = 0;
  for (const tree of allTrees(template)) {
    for (const visit of visits(tree)) {
      nodes++;
      deepest = Math.max(deepest, visit.depth);
    }
  }
  const failures: TemplateFailure[] = [];
  if (nodes > LIMITS.nodes) failures.push(failure("nodes", [], `has ${String(nodes)} nodes; a template has at most ${String(LIMITS.nodes)}`));
  if (deepest > LIMITS.depth) failures.push(failure("nodes", [], `nests ${String(deepest)} deep; at most ${String(LIMITS.depth)}`));
  return failures;
}

function kindFailures(template: Template, kind: Kind): TemplateFailure[] {
  let elements = 0;
  let path = 0;
  let words = 0;
  for (const tree of treesOf(template, kind)) {
    for (const { node, times } of visits(tree)) {
      const decoration = decorationOf(node);
      elements += decoration.elements * times;
      path += decoration.path * times;
      if (node.type === "text") words += times;
    }
  }
  const failures: TemplateFailure[] = [];
  const at = template.layouts?.[kind] ? ["layouts", kind] : [];
  const over = (count: number, limit: number, what: string) => {
    if (count > limit) failures.push(failure("limits", at, `${kind}: draws ${String(count)} ${what}; at most ${String(limit)} a page`));
  };
  over(elements, LIMITS.decorationElements, "decoration elements");
  over(path, LIMITS.decorationPath, "characters of decoration paths");
  over(words, LIMITS.wordPieces, "pieces of fixed words");
  return failures;
}

/** A font set's name and its line, by the words' rules: the business reads them. */
function fontSetWords(template: Template): TemplateFailure[] {
  return Object.entries(template.theme.fontSets ?? {}).flatMap(([name, set]) =>
    (["label", "about"] as const).flatMap((key) => {
      const text = set[key];
      return text === undefined ? [] : wordsProblems(text).map((reason) => failure("words", ["theme", "fontSets", name, key], reason));
    }),
  );
}

/** Every piece of words, every colour's label and every font set's words, by the words' rules; `{n}` only in a decorative repeat. */
function wordsFailures(template: Template): TemplateFailure[] {
  const failures: TemplateFailure[] = [];
  for (const [key, text] of Object.entries(template.words)) {
    for (const reason of wordsProblems(text, wordsLimitOf(key))) failures.push(failure("words", ["words", key], reason));
  }
  for (const [role, colour] of Object.entries(template.theme.colours)) {
    if (typeof colour === "string" || colour.label === undefined) continue;
    for (const reason of wordsProblems(colour.label)) failures.push(failure("words", ["theme", "colours", role, "label"], reason));
  }
  failures.push(...fontSetWords(template));
  for (const tree of allTrees(template)) {
    for (const { node, path, decorative } of visits(tree)) {
      if (node.type !== "text" || decorative) continue;
      if (placeholdersOf(template.words[node.words] ?? "").includes("n"))
        failures.push(failure("words", [...path, "words"], "{n} is filled only in a decorative repeat"));
    }
  }
  return failures;
}

export const limitChecks = (template: Template): TemplateFailure[] => [
  ...nodeCountFailures(template),
  ...KINDS.flatMap((kind) => kindFailures(template, kind)),
  ...wordsFailures(template),
];
