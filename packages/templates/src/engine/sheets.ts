// The pages of a paged document as one tall BoundView (Confluence 24248323, section 6): page `k` runs from `k` page
// heights down, and its flow lies inside the page's margins, below the page header regions it draws and above its page
// footer regions, which reserve their room on that page alone. Which regions a page draws depends on whether it is the
// first and whether it is the last; the last is a guess the pager settles (pages.ts).

/** Room kept at the top and bottom of a page's flow: by its header and footer regions, or by a cloned frame's edges. */
export interface Edges {
  top: number;
  bottom: number;
}

export const NO_EDGES: Edges = { top: 0, bottom: 0 };

/** Half a hundredth of a pixel: BoundView writes positions to two decimals. */
export const EPSILON = 0.005;

export class Sheets {
  /** A page's height. */
  readonly height: number;
  /** The page taken to be the last, from 0. */
  readonly last: number;
  /** The page's own top and bottom margins. */
  private readonly margin: Edges;
  /** The room a page's regions reserve, by whether it is the first and whether it is the last. */
  private readonly reserve: (first: boolean, last: boolean) => Edges;

  constructor(height: number, margin: Edges, reserve: (first: boolean, last: boolean) => Edges, last: number) {
    this.height = height;
    this.margin = margin;
    this.reserve = reserve;
    this.last = last;
  }

  private reserved(page: number): Edges {
    return this.reserve(page === 0, page === this.last);
  }

  /** Where the flow of `page` starts and ends on the BoundView. */
  flowTop(page: number): number {
    return page * this.height + this.margin.top + this.reserved(page).top;
  }

  flowBottom(page: number): number {
    return (page + 1) * this.height - this.margin.bottom - this.reserved(page).bottom;
  }

  /** The page `y` lies on. */
  pageOf(y: number): number {
    return Math.max(0, Math.floor((y + EPSILON) / this.height));
  }

  /** The height a piece may have and still be kept on one page, inside `edges`. */
  room(page: number, edges: Edges): number {
    return this.flowBottom(page) - this.flowTop(page) - edges.top - edges.bottom;
  }

  /** Whether a piece `h` tall drawn from `y` lies inside one page's flow, inside `edges`. */
  fits(y: number, h: number, edges: Edges): boolean {
    const page = this.pageOf(y);
    return y >= this.flowTop(page) + edges.top - EPSILON && y + h <= this.flowBottom(page) - edges.bottom + EPSILON;
  }

  /**
   * Where a piece `h` tall that would be drawn from `y` is drawn: there when it fits, else at the top of the first page
   * after whose flow holds it. A piece no page holds starts at the top of a page and runs past its end.
   */
  fitAt(y: number, h: number, edges: Edges): number {
    let page = this.pageOf(y);
    let from = y;
    for (;;) {
      const top = this.flowTop(page) + edges.top;
      const start = Math.max(from, top);
      if (start + h <= this.flowBottom(page) - edges.bottom + EPSILON) return start;
      if (h > this.room(page, edges) + EPSILON && start <= top + EPSILON) return start;
      page += 1;
      from = this.flowTop(page) + edges.top;
    }
  }

  /** The top of the next page's flow after the page `y` lies on, inside `edges`. */
  nextTop(y: number, edges: Edges): number {
    return this.flowTop(this.pageOf(y) + 1) + edges.top;
  }
}
