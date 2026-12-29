// Placement (Confluence 24248323, section 5, steps 3 to 5): with the flow laid out, its height is known; whatever
// should run full height is stretched; then every placed node is put where it is pinned: to its parent, the page, the
// first or last page, the whole document, or another node by `#id`; pinned to a page, it is the page its parent starts
// on. A placed node never moves anything else. Pinned top and bottom, it runs between them (a side rail).
import { childrenOf, type Box, type Laying } from "./boxes.ts";
import type { Rect } from "./theme.ts";

/** Sets every box's place on the page, from its place in its parent. */
export function absolutise(box: Box, x: number, y: number): void {
  box.ax = x;
  box.ay = y;
  for (const child of childrenOf(box)) absolutise(child, x + child.x, y + child.y);
}

/** Every box with an id, by its id: what `#id` placement pins to. */
function collectIds(box: Box, ids: Map<string, Box>): void {
  if (box.id !== undefined && !ids.has(box.id)) ids.set(box.id, box);
  for (const child of childrenOf(box)) collectIds(child, ids);
}

const rectOf = (box: Box): Rect => ({ x: box.ax, y: box.ay, w: box.w, h: box.h });

function lengthOf(value: number | string | undefined, room: number): number | undefined {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.endsWith("%")) return (room * parseFloat(value)) / 100;
  return undefined;
}

/** Lays a placed box out and puts it against `anchor`, as its `place` says. */
export function placeBox(box: Box, anchor: Rect, laying: Laying): void {
  const place = box.place ?? { to: "page" };
  const width =
    lengthOf(place.width, anchor.w) ??
    (place.left !== undefined && place.right !== undefined ? anchor.w - place.left - place.right : laying.widthIn(box, anchor.w, false));
  const height = lengthOf(place.height, anchor.h) ?? (place.top !== undefined && place.bottom !== undefined ? anchor.h - place.top - place.bottom : undefined);
  laying.lay(box, Math.max(0, width), height === undefined ? undefined : Math.max(0, height));
  const x = place.left !== undefined ? anchor.x + place.left : place.right !== undefined ? anchor.x + anchor.w - place.right - box.w : anchor.x;
  const y = place.top !== undefined ? anchor.y + place.top : place.bottom !== undefined ? anchor.y + anchor.h - place.bottom - box.h : anchor.y;
  absolutise(box, x, y);
}

export interface Surfaces {
  /** Every page, top to bottom, on the one BoundView; the whole document. */
  pages: readonly Rect[];
  document: Rect;
}

/** The page a node pinned to `to` is placed on: the first, the last, or the one its parent starts on. */
function pageFor(to: string, parent: Rect, { pages, document }: Surfaces): Rect {
  if (to === "first-page") return pages[0] ?? document;
  if (to === "last-page") return pages.at(-1) ?? document;
  return pages.find((page) => parent.y < page.y + page.h) ?? pages.at(-1) ?? document;
}

/**
 * Places every placed box in `roots`, parents before children, each against its anchor. A box pinned to an `#id` that
 * this document does not draw (its condition hid it) is not drawn either.
 */
export function placeAll(roots: readonly Box[], surfaces: Surfaces, laying: Laying): Box[] {
  const ids = new Map<string, Box>();
  for (const root of roots) collectIds(root, ids);
  const dropped: Box[] = [];
  const queue: { box: Box; parent: Rect }[] = [];
  const enqueue = (box: Box) => {
    if (box.kind === "frame") for (const placed of box.placed) queue.push({ box: placed, parent: rectOf(box) });
    for (const child of childrenOf(box)) enqueue(child);
  };
  roots.forEach(enqueue);
  for (let item = queue.shift(); item; item = queue.shift()) {
    const to = item.box.place?.to ?? "page";
    const pinned = to.startsWith("#") ? ids.get(to.slice(1)) : undefined;
    if (to.startsWith("#") && !pinned) {
      dropped.push(item.box);
      continue;
    }
    const anchor = pinned ? rectOf(pinned) : to === "parent" ? item.parent : to === "document" ? surfaces.document : pageFor(to, item.parent, surfaces);
    placeBox(item.box, anchor, laying);
    collectIds(item.box, ids);
    enqueue(item.box);
  }
  return dropped;
}
