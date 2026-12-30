// Walking a template's trees: every node with where it is, the conditions it is shown under, whether it sits in a
// placed node or in a decorative repeat, and how many times decoration around it is drawn. Which trees a kind draws:
// its own layout (a template covers only the kinds its developer designed), and the page's regions and art, and the
// theme's art, for every kind.
import { KINDS, type Kind } from "./facts.ts";
import type { Path } from "./failures.ts";
import { LIMITS } from "./limits.ts";
import type { Node, RepeatNode } from "./nodes.ts";
import type { Template } from "./schema.ts";

export interface Visit {
  node: Node;
  path: Path;
  /** Every condition from the tree's root down to this node, its own included. */
  conditions: readonly string[];
  /** In a node with `place`, or in page or theme art: never a fact. */
  placed: boolean;
  /** In a decorative repeat's child. */
  decorative: boolean;
  /** How many times this node is drawn by the decorative repeats around it. */
  times: number;
  depth: number;
}

export type TreeRole = "layout" | "region" | "page-art" | "theme-art";

export interface Tree {
  node: Node;
  path: Path;
  role: TreeRole;
  /** A page region's pages: `rest` may be no page at all. */
  on?: "every" | "first" | "rest" | "last";
}

function childrenOf(node: Node): [Node, PropertyKey[]][] {
  if (node.type === "frame") return node.children.map((child, index) => [child, ["children", index]]);
  if (node.type === "repeat" && node.child) return [[node.child, ["child"]]];
  return [];
}

// The most times a repeat that fills its parent draws: its parent is at most the widest page (LIMITS.pageWidth) long.
function fillTimes(node: RepeatNode): number {
  const step = Math.abs((node.fill === "height" ? node.step?.y : node.step?.x) ?? 0);
  return Math.min(LIMITS.repeatCount, Math.ceil(LIMITS.pageWidth / Math.max(step, 4)));
}

/** Every node of a tree, depth first, each once. Iterative, so a deep tree cannot exhaust the stack. */
export function* visits(tree: Tree): Generator<Visit> {
  const art = tree.role === "page-art" || tree.role === "theme-art";
  const stack: Visit[] = [{ node: tree.node, path: tree.path, conditions: [], placed: art, decorative: false, times: 1, depth: 1 }];
  for (let visit = stack.pop(); visit; visit = stack.pop()) {
    const { node } = visit;
    const own: Visit = {
      ...visit,
      conditions: node.when === undefined ? visit.conditions : [...visit.conditions, node.when],
      placed: visit.placed || node.place !== undefined,
    };
    yield own;
    const decorative = own.decorative || (node.type === "repeat" && node.child !== undefined);
    const times = node.type === "repeat" && node.child ? own.times * (node.count ?? fillTimes(node)) : own.times;
    for (const [child, at] of childrenOf(node).reverse()) {
      stack.push({ node: child, path: [...own.path, ...at], conditions: own.conditions, placed: own.placed, decorative, times, depth: own.depth + 1 });
    }
  }
}

/** Whether a kind draws a node shown under `conditions`: a `kind:` condition for another kind leaves it out. */
export const drawnFor = (kind: Kind, conditions: readonly string[]): boolean =>
  conditions.every((condition) => !condition.startsWith("kind:") || condition === `kind:${kind}`);

/** The trees every kind draws: the page's regions and art, and the theme's art. */
function sharedTrees(template: Template): Tree[] {
  const trees: Tree[] = [];
  template.page.regions?.forEach((region, index) => trees.push({ node: region.node, path: ["page", "regions", index, "node"], role: "region", on: region.on }));
  template.page.art?.forEach((node, index) => trees.push({ node, path: ["page", "art", index], role: "page-art" }));
  for (const [name, node] of Object.entries(template.theme.art ?? {})) trees.push({ node, path: ["theme", "art", name], role: "theme-art" });
  return trees;
}

/** The tree of a kind's own layout, when the template designs that kind. */
export function layoutTrees(template: Template, kind: Kind): Tree[] {
  const own = template.layouts?.[kind];
  return own ? [{ node: own, path: ["layouts", kind], role: "layout" }] : [];
}

/** Every tree a kind draws. */
export const treesOf = (template: Template, kind: Kind): Tree[] => [...layoutTrees(template, kind), ...sharedTrees(template)];

/** Every tree in the template, each once, whichever kinds draw it. */
export const allTrees = (template: Template): Tree[] => [...KINDS.flatMap((kind) => layoutTrees(template, kind)), ...sharedTrees(template)];
