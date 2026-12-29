// eBill makes the pages (Confluence 24248323, section 6; steps 2 to 5 of section 5, paged). The flow is laid out once,
// then paged (paginate.ts): each page's header and footer regions reserve their room on that page, so nothing flows
// under them, and the last page's (a remittance slip) are known only once the pages are, so the pager pages again until
// the page it took to be the last is. Every page is one band of one tall BoundView, its breaks written for print. Page
// regions and page art are drawn for each page they are on (`every`, `first`, `rest`, `last`; art pinned to `page`,
// `first-page`, `last-page` or once over the whole `document`), with `{page}` and `{pages}` filled.
import { LIMITS, COMPILED } from "../limits.ts";
import { PAGE_SIZES, type PageRegion, type Template } from "../schema.ts";
import type { Box } from "./boxes.ts";
import { buildNode } from "./build.ts";
import type { BuildContext } from "./context.ts";
import { applyPlan, cutFrames } from "./cut.ts";
import type { CompileFailure } from "./failures.ts";
import { LAYING } from "./layout.ts";
import { Pager } from "./paginate.ts";
import { absolutise, placeAll, placeBox } from "./place.ts";
import { EPSILON, Sheets, type Edges } from "./sheets.ts";
import type { Rect } from "./theme.ts";
import type { PageAt } from "./values.ts";

export interface Laid {
  /** The flow, then each page's regions. */
  roots: Box[];
  art: Box[];
  /** The whole BoundView, and each page on it. */
  page: Rect;
  pages: Rect[];
}

export function pageSize(template: Template): { width: number; height: number } {
  const size = template.page.size;
  return typeof size === "string" ? PAGE_SIZES[size] : size;
}

/** The most pages the pager makes before it stops: past BoundView's height, a document is too long whatever follows. */
const MOST_PAGES = Math.ceil(LIMITS.length / 200) + 1;

const drawsOn = (on: PageRegion["on"], page: PageAt) =>
  on === "every" || (on === "first" && page.index === 0) || (on === "rest" && page.index > 0) || (on === "last" && page.index === page.count - 1);

/** The regions `page` draws, each laid out `width` wide, with its area. */
function regionsOf(template: Template, ctx: BuildContext, width: number, page: PageAt): { box: Box; area: PageRegion["area"] }[] {
  return (template.page.regions ?? []).flatMap((region, index) => {
    if (!drawsOn(region.on, page)) return [];
    const box = buildNode(region.node, ["page", "regions", index, "node"], { ...ctx, page });
    if (!box) return [];
    LAYING.lay(box, width, region.height);
    return [{ box, area: region.area }];
  });
}

/** The room each kind of page keeps for its regions (the first or not, the last or not), measured once each. */
function reserves(template: Template, ctx: BuildContext, width: number): (first: boolean, last: boolean) => Edges {
  const known = new Map<string, Edges>();
  return (first, last) => {
    const key = `${String(first)}:${String(last)}`;
    const found = known.get(key);
    if (found) return found;
    const page = { index: first ? 0 : 1, count: (first ? 1 : 2) + (last ? 0 : 1) };
    const edges = { top: 0, bottom: 0 };
    for (const { box, area } of regionsOf(template, { ...ctx, failures: [] }, width, page)) edges[area === "header" ? "top" : "bottom"] += box.h;
    known.set(key, edges);
    return edges;
  };
}

/** Pages the flow until the page taken to be the last is the last: its regions' room is then reserved on it alone. */
function paged(root: Box, height: number, margin: Edges, reserve: (first: boolean, last: boolean) => Edges): { sheets: Sheets; pager: Pager; count: number } {
  for (let last = 0; ;) {
    const sheets = new Sheets(height, margin, reserve, last);
    const pager = new Pager(sheets);
    const start = sheets.flowTop(0);
    const moved = pager.flow(root, start);
    const end = sheets.pageOf(root.ay + start + moved + root.h - 2 * EPSILON);
    if (end <= last || end >= MOST_PAGES) return { sheets, pager, count: Math.max(end, last) + 1 };
    last = end;
  }
}

/** Each page's regions, put on their page: headers down from its top margin, footers up from its bottom margin. */
function placeRegions(template: Template, ctx: BuildContext, pages: readonly Rect[], margin: readonly number[], width: number): Box[] {
  return pages.flatMap((rect, index) => {
    const edges = { top: 0, bottom: 0 };
    return regionsOf(template, ctx, width, { index, count: pages.length }).map(({ box, area }) => {
      const y = area === "header" ? rect.y + (margin[0] ?? 0) + edges.top : rect.y + rect.h - (margin[2] ?? 0) - edges.bottom - box.h;
      absolutise(box, margin[3] ?? 0, y);
      edges[area === "header" ? "top" : "bottom"] += box.h;
      return box;
    });
  });
}

/** Page art on every page it is pinned to, or once over the whole document. */
function artOf(template: Template, ctx: BuildContext, pages: readonly Rect[], document: Rect): Box[] {
  return pages.flatMap((rect, index) =>
    (template.page.art ?? []).flatMap((node, at) => {
      const to = node.place?.to ?? "page";
      if ((to === "first-page" || to === "document") && index > 0) return [];
      if (to === "last-page" && index < pages.length - 1) return [];
      const box = buildNode(node, ["page", "art", at], { ...ctx, page: { index, count: pages.length } });
      if (!box) return [];
      placeBox(box, to === "document" ? document : rect, LAYING);
      return [box];
    }),
  );
}

const tooLong = (count: number, height: number): CompileFailure => ({
  check: "too-long",
  node: "page",
  reason: `the document takes ${String(count)} pages, ${String(Math.ceil(count * height))} px; a BoundView is at most ${String(COMPILED.pageHeight)} px tall (about 17 A4 pages): it is too long for a BoundView`,
});

/** What paging found wrong: a piece no page holds, and the page number said in a flow that took more than one page. */
function pagingFailures(pager: Pager, count: number, ctx: BuildContext): CompileFailure[] {
  const overflow = pager.plan.overflow.map((box) => ({
    check: "pages" as const,
    node: box.origin,
    reason: `it is ${String(Math.ceil(box.h))} px tall, taller than a page's flow: no page holds it`,
  }));
  const numbered =
    count > 1
      ? (ctx.numbered ?? []).map((node) => ({
          check: "pages" as const,
          node,
          reason: "it says {page} or {pages} in the flow, which is laid out before it is paged: put it in a page region or page art",
        }))
      : [];
  return [...overflow, ...numbered];
}

/** Steps 2 to 5: the flow laid out and paged, each page's regions and art, everything placed. */
export function layOut(template: Template, root: Box, ctx: BuildContext): Laid | CompileFailure {
  const { width, height } = pageSize(template);
  const margin = ctx.theme.spacing(template.page.margin);
  const inner = width - margin[1] - margin[3];
  // The layout's own frame repeats its padding on every page unless it says otherwise: a design whose page margin is 0
  // keeps its padding as its margin on each page.
  if (root.kind === "frame") root.cut ??= "clone";
  LAYING.lay(root, LAYING.widthIn(root, inner, true));
  absolutise(root, margin[3], 0);
  const { sheets, pager, count } = paged(root, height, { top: margin[0], bottom: margin[2] }, reserves(template, ctx, inner));
  if (count * height > COMPILED.pageHeight) return tooLong(count, height);
  ctx.failures.push(...pagingFailures(pager, count, ctx));
  if (count === 1) {
    if (root.size.height === "fill") LAYING.lay(root, root.w, sheets.flowBottom(0) - sheets.flowTop(0));
    absolutise(root, margin[3], sheets.flowTop(0));
  } else {
    const end = root.ay + (pager.plan.shift.get(root) ?? 0) + root.h + (pager.plan.grow.get(root) ?? 0);
    if (root.size.height === "fill") pager.stretch(root, sheets.flowBottom(count - 1) - end);
    applyPlan(root, pager.plan);
    cutFrames(root, sheets);
  }
  const pages = Array.from({ length: count }, (_, index) => ({ x: 0, y: index * height, w: width, h: height }));
  const document = { x: 0, y: 0, w: width, h: count * height };
  const regions = placeRegions(template, ctx, pages, margin, inner);
  const art = artOf(template, ctx, pages, document);
  placeAll([root, ...regions, ...art], { pages, document }, LAYING);
  return { roots: [root, ...regions], art, page: document, pages };
}
