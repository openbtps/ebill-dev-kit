// The checks on facts (Confluence 24248323, sections 5, 7 and 8.1): every fact, list and slot a template names is one
// eBill knows, of each kind that draws it; none sits in a placed node, in art or in decoration; a money or date format
// is given only to a money or date fact; and every fact a kind's receivers demand is bound with no condition that
// could hide it.
import { FACTS, isFactName, isListName, KINDS, LISTS, requiredOf, SLOTS, type Kind } from "./facts.ts";
import { failure, type TemplateFailure } from "./failures.ts";
import { FIELD_FORMATS, type Node } from "./nodes.ts";
import type { Template } from "./schema.ts";
import { allTrees, drawnFor, treesOf, visits, type Tree, type Visit } from "./walk.ts";

const ARTICLE: Record<Kind, string> = { invoice: "an invoice", receipt: "a receipt", payslip: "a payslip", letter: "a letter", agreement: "an agreement" };

/** What a node binds, by name: a field's fact, a list repeat's list, a slot. */
function boundName(node: Node): { what: "fact" | "list" | "slot"; name: string } | undefined {
  if (node.type === "field") return { what: "fact", name: node.fact };
  if (node.type === "repeat" && node.list !== undefined) return { what: "list", name: node.list };
  if (node.type === "slot") return { what: "slot", name: node.slot };
  return undefined;
}

function kindsOf(what: "fact" | "list" | "slot", name: string): readonly Kind[] | undefined {
  if (what === "fact") return isFactName(name) ? FACTS[name].kinds : undefined;
  if (what === "list") return isListName(name) ? LISTS[name].kinds : undefined;
  return SLOTS[name as keyof typeof SLOTS].kinds;
}

/** A field's format against its fact's value: money formats on money, date formats on dates. */
function formatFailure(node: Node, visit: Visit): TemplateFailure | undefined {
  if (node.type !== "field" || node.format === undefined || !isFactName(node.fact)) return undefined;
  const value = FACTS[node.fact].value;
  const allowed: readonly string[] = value === "money" ? FIELD_FORMATS.money : value === "date" ? FIELD_FORMATS.date : [];
  if (allowed.includes(node.format)) return undefined;
  return failure("facts", [...visit.path, "format"], `"${node.format}" is not a format for ${node.fact}, a ${value} fact`);
}

/** Facts placed where a fact may never be, named where they are. */
function whereFailures(visit: Visit, bound: { what: string; name: string }): TemplateFailure[] {
  if (visit.decorative) return [failure("facts", visit.path, `a decorative repeat draws only shapes and fixed words, not the ${bound.what} "${bound.name}"`)];
  if (visit.placed) {
    return [
      failure("placed-node", visit.path, `a placed node, page art or theme art holds only decoration and fixed words, never the ${bound.what} "${bound.name}"`),
    ];
  }
  return [];
}

/** Each bound name is one eBill knows, of every kind that draws it, and sits where a fact may. */
function bindingFailures(template: Template): TemplateFailure[] {
  const failures: TemplateFailure[] = [];
  for (const tree of allTrees(template)) {
    for (const visit of visits(tree)) {
      const bound = boundName(visit.node);
      if (!bound) continue;
      const formatted = formatFailure(visit.node, visit);
      if (formatted) failures.push(formatted);
      failures.push(...whereFailures(visit, bound));
      const kinds = kindsOf(bound.what, bound.name);
      if (!kinds) {
        failures.push(failure("facts", visit.path, `"${bound.name}" is not a ${bound.what} in eBill's catalogue`));
        continue;
      }
      for (const kind of drawingKinds(template, tree).filter((k) => drawnFor(k, visit.conditions) && !kinds.includes(k))) {
        failures.push(failure("facts", visit.path, `"${bound.name}" is not a ${bound.what} of ${ARTICLE[kind]}: show it under "kind:${kinds[0] ?? kind}"`));
      }
    }
  }
  return failures;
}

/** The kinds that draw a tree. */
function drawingKinds(template: Template, tree: Tree): Kind[] {
  return KINDS.filter((kind) => treesOf(template, kind).some((drawn) => drawn.node === tree.node));
}

/** Conditions that cannot hide `name` from a document of `kind` that has it: its own `has:`, its kind, a page it is on. */
function cannotHide(condition: string, name: string, kind: Kind): boolean {
  return condition === `has:${name}` || condition === `kind:${kind}` || condition === "page:first" || condition === "page:last";
}

/** The names a kind draws unconditionally, its covered facts included (the totals list draws the totals). */
function shownAlways(template: Template, kind: Kind): Set<string> {
  const shown = new Set<string>();
  for (const tree of treesOf(template, kind)) {
    if (tree.on === "rest") continue;
    for (const visit of visits(tree)) {
      const bound = boundName(visit.node);
      if (!bound || visit.placed || visit.decorative) continue;
      if (!visit.conditions.every((condition) => cannotHide(condition, bound.name, kind))) continue;
      shown.add(bound.name);
      if (bound.what === "list" && isListName(bound.name))
        for (const covered of (LISTS[bound.name] as { covers?: readonly string[] }).covers ?? []) shown.add(covered);
    }
  }
  return shown;
}

/** What a kind must show, when the template designs that kind: every fact, list and slot its receivers demand. */
function owedBy(template: Template, kind: Kind): { names: string[]; path: PropertyKey[] }[] {
  if (!template.layouts?.[kind]) return [];
  const { facts, lists, slots } = requiredOf(kind);
  return [{ names: [...facts, ...lists, ...slots], path: ["layouts", kind] }];
}

/** Every fact a kind's receivers demand is bound, and with no condition that could hide it. */
function requiredFailures(template: Template): TemplateFailure[] {
  const failures: TemplateFailure[] = [];
  for (const kind of KINDS) {
    const shown = shownAlways(template, kind);
    for (const { names, path } of owedBy(template, kind)) {
      const missing = names.filter((name) => !shown.has(name));
      if (missing.length === 0) continue;
      failures.push(
        failure(
          "required-facts",
          path,
          `${ARTICLE[kind]} must show ${missing.join(", ")}, with no condition that could hide ${missing.length > 1 ? "them" : "it"}: receivers demand ${missing.length > 1 ? "them" : "it"}`,
        ),
      );
    }
  }
  return failures;
}

export const factFailures = (template: Template): TemplateFailure[] => [...bindingFailures(template), ...requiredFailures(template)];
