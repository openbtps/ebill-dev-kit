// The layout tree: a template's nodes for one document, with every condition decided, every fact written and every
// list expanded into rows (Confluence 24248323, section 5). Layout sets each box's size and its place in its parent;
// placement then sets every box's place on the page.
import type { Border, Cell, Place, Size, Track } from "../node-parts.ts";
import type { FrameNode, ShapeNode } from "../nodes.ts";
import type { Paint } from "../paint.ts";
import type { LaidLine, Setter } from "./text.ts";
import type { Side4, TypeSpec } from "./theme.ts";
import type { BindFormat } from "./values.ts";

interface Common {
  /** Where the box comes from, as a failure names it: `#id`, or its path in the template. */
  origin: string;
  id?: string | undefined;
  size: Size;
  place?: Place | undefined;
  at?: { x: number; y: number } | undefined;
  cell?: Cell | undefined;
  /** Its widest is its narrowest: a table's header wraps rather than widen its column. */
  narrow?: boolean | undefined;
  /** Paged (pages.ts): kept on the page of what follows it in its column (a frame that says so, a letter's heading). */
  keepWithNext?: boolean | undefined;
  /** A decorative repeat's turn of this copy, in degrees, about its centre. */
  turn?: number | undefined;
  /** Laid out: its size, and its place in its parent's box. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Placed: its place on the page. */
  ax: number;
  ay: number;
  intrinsic?: { min: number; max: number } | undefined;
}

export interface Borders4 {
  top?: Border | undefined;
  right?: Border | undefined;
  bottom?: Border | undefined;
  left?: Border | undefined;
}

export interface FrameBox extends Common {
  kind: "frame";
  layout: FrameNode["layout"];
  direction: "row" | "column";
  gap: number;
  rowGap: number;
  columnGap: number;
  align?: FrameNode["align"];
  justify?: FrameNode["justify"];
  wrap: boolean;
  columns?: readonly Track[] | undefined;
  /** A document's table: its columns sized as a browser sizes an automatic table's (grid.ts). */
  table?: boolean | undefined;
  rows?: readonly Track[] | undefined;
  padding: Side4;
  fill?: Paint | undefined;
  borders: Borders4;
  radius?: number | readonly number[] | undefined;
  opacity?: number | undefined;
  children: Box[];
  /** Children placed anywhere (`place`): out of the flow, placed after it. */
  placed: Box[];
  /** Pages (pages.ts): kept on one page, and how a break that cuts it draws it. */
  keepTogether?: boolean | undefined;
  cut?: "slice" | "clone" | undefined;
  /** A document's table whose first row is its header, drawn again at the top of each page the table continues on. */
  header?: boolean | undefined;
  /** Paged: the pieces a break cut it into, each drawn on its own page; none when it lies on one page. */
  fragments?: Fragment[] | undefined;
}

/** A piece of a frame on one page: its top and height, and whether it is where the frame starts or ends. */
export interface Fragment {
  y: number;
  h: number;
  first: boolean;
  last: boolean;
}

/** What a text box draws: fixed words, eBill's own words, or a fact under its binding. */
export interface TextContent {
  source: string;
  paragraphs: number[][];
  /** The fact it shows, by its catalogue name, and the binding it is drawn under (none for eBill's own words). */
  fact?: { name: string; field?: string | undefined; format?: BindFormat | undefined } | undefined;
}

/** How one stretch of text is set: its type, its font's key in the BoundView and how it is measured. */
export interface RunStyle {
  type: TypeSpec;
  fontKey: string;
  set: Setter;
}

export interface TextBox extends Common {
  kind: "text";
  content: TextContent;
  type: TypeSpec;
  /** The font's key in the BoundView, and how text is measured in it. */
  fontKey: string;
  set: Setter;
  /**
   * Rich text (a letter's body, a document's notes): the styles its characters are set in, the first its own, and each
   * drawn character's style by its index in the source (bold and italic words). Absent, every character is set as `set`.
   */
  styled?: { styles: RunStyle[]; marks: readonly number[] } | undefined;
  maxLines?: number | undefined;
  lines: LaidLine[];
  /** Paged: how far each line moved down, where a break fell between its lines. */
  lineShift?: number[] | undefined;
  /** A line's height, and the baseline's distance from its top. */
  lineHeight: number;
  baseline: number;
}

export interface ShapeBox extends Common {
  kind: "shape";
  shape: ShapeNode;
}

export interface ImageBox extends Common {
  kind: "image";
  /** Its key in the BoundView's images: `logo`, or `art-<name>` for one of the template's own. */
  image: string;
  pixels: { width: number; height: number };
  fit: "contain" | "fill";
  /** The signature's box instead of an image: the receiver draws the document's own signature in it, in this colour. */
  signature?: string | undefined;
}

export interface RepeatBox extends Common {
  kind: "repeat";
  /** A copy of the child for its `n`th drawing, from 1. */
  make: (n: number) => Box | undefined;
  count?: number | undefined;
  fill?: "width" | "height" | undefined;
  step: { x: number; y: number; rotate: number };
  copies: Box[];
}

export type Box = FrameBox | TextBox | ShapeBox | ImageBox | RepeatBox;

/** The parts of a box set by layout and placement, before either has run. */
export const UNPLACED = { x: 0, y: 0, w: 0, h: 0, ax: 0, ay: 0 } as const;

/** A frame's own children in the flow, then its placed ones. */
export const childrenOf = (box: Box): Box[] => (box.kind === "frame" ? box.children : box.kind === "repeat" ? box.copies : []);

/** Space a frame keeps inside its edge on each side: its padding and its border. */
export function insetsOf(box: FrameBox): Side4 {
  const [top, right, bottom, left] = box.padding;
  const side = (border: Border | undefined) => border?.width ?? 0;
  return [top + side(box.borders.top), right + side(box.borders.right), bottom + side(box.borders.bottom), left + side(box.borders.left)];
}

/** Layout's own steps, handed to the stack and grid layouts so that neither imports layout back. */
export interface Laying {
  lay: (box: Box, width: number, height?: number) => void;
  widthIn: (box: Box, room: number, stretch: boolean) => number;
  intrinsic: (box: Box) => { min: number; max: number };
  baselineOf: (box: Box) => number;
  ownHeight: (box: Box, room?: number) => number | undefined;
}
