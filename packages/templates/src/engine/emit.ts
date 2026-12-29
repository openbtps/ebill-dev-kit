// The BoundView's elements, in the safe order (Confluence 24248323, section 5, step 6): the page's background, then all
// decoration (fills, borders, shapes, the logo and every label, in the order the tree paints them), then every fact,
// then the signature. Nothing but the signature is drawn after a fact, so no decoration can cover one. Text is one
// element per run of a line (a note's marks left out, a bold word in its own face); a fact that wraps is one fact
// across its lines, each run bound to the range of the value it shows.
import { childrenOf, type Box, type TextBox } from "./boxes.ts";
import { pieceOf } from "./cut.ts";
import { ceil2, round2 } from "./numbers.ts";
import { frameElements, imageElement, shapeElements, signatureElement, type Element } from "./shapes.ts";
import { charsOf } from "./text.ts";
import type { Theme } from "./theme.ts";

export interface Emitted {
  element: Element;
  /** The node it comes from, as a failure names it. */
  origin: string;
  /** The fact it shows, by catalogue name: a bound value, or eBill's own words (an Ebill address). */
  fact?: string | undefined;
  /** Its characters as drawn (after the case transform is applied by the receiver): for the fonts' glyphs. */
  text?: string | undefined;
}

export interface Layers {
  decoration: Emitted[];
  facts: Emitted[];
  /** The signature's box: drawn last, after every fact. */
  signature: Emitted[];
}

const alignOffset = (align: TextBox["type"]["align"], free: number) => (align === "centre" ? free / 2 : align === "end" ? free : 0);

/** How a run is set: the box's own type, or in rich text its run's style (a bold or italic word, in its face and colour). */
function setOf(box: TextBox, style: number) {
  const own = box.styled?.styles[style];
  const type = own?.type ?? box.type;
  return {
    font: own?.fontKey ?? box.fontKey,
    size: round2(type.size),
    colour: type.colour,
    ...(type.letterSpacing === 0 ? {} : { letterSpacing: round2(type.letterSpacing) }),
    ...(type.transform ? { transform: type.transform } : {}),
  };
}

function emitText(box: TextBox, layers: Layers): void {
  const { type, content } = box;
  const total = charsOf(content.source).length;
  box.lines.forEach((line, index) => {
    const y = round2(box.ay + index * box.lineHeight + (box.lineShift?.[index] ?? 0) + box.baseline);
    const left = box.ax + alignOffset(type.align, box.w - line.width);
    line.runs.forEach((run, at) => {
      if (run.text.trim() === "") return;
      const x = round2(left + run.x);
      const next = line.runs[at + 1];
      // Runs of one line meet end to end: a run's box stops where the next begins, so neither covers the other.
      const width = next ? Math.min(ceil2(run.width), round2(round2(left + next.x) - x)) : ceil2(run.width);
      const common = { x, y, width, align: "start" as const, ...setOf(box, run.style) };
      const fact = content.fact;
      if (fact?.field !== undefined) {
        const range: [number, number] | undefined = run.from === 0 && run.to === total ? undefined : [run.from, run.to];
        const bind = { field: fact.field, ...(fact.format ? { format: fact.format } : {}), ...(range ? { range } : {}) };
        layers.facts.push({ element: { type: "text", bind, ...common }, origin: box.origin, fact: fact.name, text: run.text });
      } else {
        layers.decoration.push({ element: { type: "label", text: run.text, ...common }, origin: box.origin, fact: fact?.name, text: run.text });
      }
    });
  });
}

/** A box and everything in it, in paint order: its own decoration, its children, then its placed children. */
export function emitBox(box: Box, theme: Theme, layers: Layers): void {
  const decorate = (elements: Element[]) => {
    for (const element of elements) layers.decoration.push({ element, origin: box.origin });
  };
  if (box.kind === "frame") decorate((box.fragments ?? [undefined]).flatMap((piece) => frameElements(piece ? pieceOf(box, piece) : box, theme)));
  else if (box.kind === "shape") decorate(shapeElements(box, theme));
  else if (box.kind === "image" && box.signature !== undefined) layers.signature.push({ element: signatureElement(box, box.signature), origin: box.origin });
  else if (box.kind === "image") decorate([imageElement(box)]);
  else if (box.kind === "text") emitText(box, layers);
  for (const child of childrenOf(box)) emitBox(child, theme, layers);
  if (box.kind === "frame") for (const child of box.placed) emitBox(child, theme, layers);
}

/** The elements in the safe order: page background, decoration, facts, the signature. */
export const ordered = (background: Emitted[], layers: Layers): Emitted[] => [...background, ...layers.decoration, ...layers.facts, ...layers.signature];
