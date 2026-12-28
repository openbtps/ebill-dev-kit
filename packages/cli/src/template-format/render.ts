// INTERIM RENDERER (EBA-595): draws a compiled template with a document, as HTML, for `ebill app preview` and the
// kit's stress checks, until eBill's own engine and viewer (ebill-sass slices 3 to 7) are published as a package.
//
// It is not eBill's engine. It lays the JSON out with the browser's flexbox and grid rather than eBill's TypeScript
// engine, draws one continuous page (eBill makes the pages), measures text with the browser rather than BoundView's
// rule, and never writes a BoundView. It is here so a developer sees the JSON they will push, drawn, beside their own
// HTML. Everything that calls it goes through `renderDocument`, so swapping in eBill's engine is one import.
import { readFile } from "node:fs/promises";
import { bodyText } from "./bind.ts";
import { isList, type Kind, type Value } from "./facts.ts";
import { CATALOGUE } from "./fonts.ts";
import { SAMPLE_IMAGES, type SampleDocument } from "./samples.ts";
import { PAGE_SIZES, type BorderSide, type Common, type Node, type Paint, type Template } from "./schema.ts";
import { written } from "./writing.ts";

export const INTERIM_NOTICE =
  "Drawn by the dev kit's interim renderer, not eBill's engine: eBill draws and pages it with its own engine when that is published.";

const escapeHtml = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A letter's markdown body as HTML: headings, paragraphs, lists, bold and italic. */
export function bodyHtml(markdown: string): string {
  const inline = (text: string): string =>
    escapeHtml(text)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");
  const out: string[] = [];
  let list: string[] = [];
  const flush = (): void => {
    if (list.length > 0) out.push(`<ul>${list.map((item) => `<li>${item}</li>`).join("")}</ul>`);
    list = [];
  };
  for (const block of markdown.split(/\n{2,}/)) {
    const lines = block.split("\n");
    if (lines.every((line) => /^[-*]\s+/.test(line))) {
      list.push(...lines.map((line) => inline(line.replace(/^[-*]\s+/, ""))));
      continue;
    }
    flush();
    const heading = /^(#{1,6})\s+(.*)$/.exec(block);
    if (heading) out.push(`<h2>${inline(heading[2] ?? "")}</h2>`);
    else if (block.trim() !== "") out.push(`<p>${inline(lines.join(" "))}</p>`);
  }
  flush();
  return out.join("\n");
}

interface Context {
  template: Template;
  kind: Kind;
  document: SampleDocument;
  item?: { list: string; values: Record<string, Value> };
  images: Record<string, string>;
  /** Nodes placed on the page, drawn at the page's level. */
  pagePlaced: string[];
}

function colourCss(template: Template, colour: string): string {
  if (colour.startsWith("#")) return colour;
  const value = template.theme.colours[colour];
  return typeof value === "string" ? value : (value?.value ?? "#ff00ff");
}

export function paintCss(template: Template, paint: Paint): string {
  if (typeof paint === "string") return colourCss(template, paint);
  const stops = ("linear" in paint ? paint.linear.stops : paint.radial.stops)
    .map((stop) => `${colourCss(template, stop.colour)}${stop.at === undefined ? "" : ` ${String(stop.at * 100)}%`}`)
    .join(", ");
  return "linear" in paint ? `linear-gradient(${String(paint.linear.angle)}deg, ${stops})` : `radial-gradient(circle, ${stops})`;
}

/** Every solid colour a paint draws: a gradient's stops. */
export function paintColours(template: Template, paint: Paint): string[] {
  if (typeof paint === "string") return [colourCss(template, paint)];
  return ("linear" in paint ? paint.linear.stops : paint.radial.stops).map((stop) => colourCss(template, stop.colour));
}

const lengthCss = (value: Common["width"]): string | undefined =>
  value === undefined ? undefined : typeof value === "number" ? `${String(value)}px` : value === "hug" ? "fit-content" : value === "fill" ? "100%" : value;

function holds(context: Context, condition: string): boolean {
  const { document } = context;
  if (condition.startsWith("kind:")) return condition.slice(5) === context.kind;
  if (condition.startsWith("has:")) return valueOf(context, condition.slice(4)) !== undefined;
  switch (condition) {
    case "lines:discounted":
      return (document.lists.lines ?? []).some((line) => line.discount !== undefined);
    case "invoice:discounted":
      return document.facts["invoice.discount"] !== undefined;
    case "document:email-recipient":
      return document.facts["recipient.ebillAddress"] === undefined;
    case "page:first":
    case "page:last":
      return true;
    default:
      return false;
  }
}

function valueOf(context: Context, fact: string): Value | undefined {
  const [list = "", ...rest] = fact.split(".");
  if (isList(list)) return context.item?.list === list ? context.item.values[rest.join(".")] : undefined;
  return context.document.facts[fact];
}

function commonCss(node: Node): string[] {
  const css: string[] = [];
  const width = lengthCss(node.width);
  const height = lengthCss(node.height);
  if (width) css.push(`width:${width}`, "flex-shrink:0");
  if (height) css.push(`height:${height}`);
  if (node.minWidth !== undefined) css.push(`min-width:${String(node.minWidth)}px`);
  if (node.maxWidth !== undefined) css.push(`max-width:${String(node.maxWidth)}px`);
  if (node.minHeight !== undefined) css.push(`min-height:${String(node.minHeight)}px`);
  if (node.maxHeight !== undefined) css.push(`max-height:${String(node.maxHeight)}px`);
  if (node.grow !== undefined) css.push(`flex-grow:${String(node.grow)}`, "flex-basis:0", "min-width:0");
  if (node.alignSelf) css.push(`align-self:${node.alignSelf}`);
  if (node.opacity !== undefined) css.push(`opacity:${String(node.opacity)}`);
  const track = (span: Common["gridColumn"]): string | undefined =>
    span ? `${span.start === undefined ? "" : `${String(span.start)} / `}span ${String(span.span)}` : undefined;
  const column = track(node.gridColumn);
  const row = track(node.gridRow);
  if (column) css.push(`grid-column:${column}`);
  if (row) css.push(`grid-row:${row}`);
  if (node.place) {
    css.push("position:absolute");
    for (const side of ["top", "right", "bottom", "left"] as const) {
      const value = node.place[side];
      if (value !== undefined) css.push(`${side}:${typeof value === "number" ? `${String(value)}px` : value}`);
    }
  }
  return css;
}

function textCss(template: Template, styleName: string): string[] {
  const style = template.theme.styles[styleName];
  if (!style) return [];
  const [familyId = "geist", weight = "400"] = (template.theme.faces[style.face] ?? "geist/400").split("/");
  const family = CATALOGUE.find((one) => one.id === familyId);
  return [
    `font-family:"${family?.css ?? "Geist"}"`,
    `font-weight:${weight}`,
    `font-size:${String(style.size)}px`,
    `color:${colourCss(template, style.colour)}`,
    ...(style.lineHeight === undefined ? [] : [`line-height:${String(style.lineHeight)}px`]),
    ...(style.letterSpacing === undefined ? [] : [`letter-spacing:${String(style.letterSpacing)}px`]),
    ...(style.case ? [`text-transform:${{ upper: "uppercase", lower: "lowercase", title: "capitalize" }[style.case]}`] : []),
  ];
}

const sideCss = (template: Template, side: string, border: BorderSide | undefined): string[] =>
  border ? [`border-${side}:${String(border.width)}px ${border.style} ${colourCss(template, border.colour)}`] : [];

function render(node: Node, context: Context): string {
  if (node.when && !node.when.every((condition) => holds(context, condition))) return "";
  const { template } = context;
  const css = commonCss(node);
  const id = node.id ? ` id="${node.id}"` : "";
  const toPage = node.place && node.place.to !== "parent" && !node.place.to.startsWith("#");
  const placed = (html: string): string => {
    if (toPage) {
      context.pagePlaced.push(html);
      return "";
    }
    return html;
  };
  switch (node.type) {
    case "frame": {
      if (node.layout === "stack") css.push("display:flex", `flex-direction:${node.direction ?? "column"}`);
      // A cell hidden by its condition, in a grid with one track per cell, takes its track with it (a discount column).
      const shown = node.children.map((child) => !child.when || child.when.every((condition) => holds(context, condition)));
      const columns = node.columns?.length === node.children.length ? node.columns.filter((_, index) => shown[index]) : node.columns;
      if (node.layout === "grid")
        css.push(
          "display:grid",
          `grid-template-columns:${(columns ?? ["1fr"]).join(" ")}`,
          ...(node.rows ? [`grid-template-rows:${node.rows.join(" ")}`] : []),
        );
      if (node.layout === "free") css.push("position:relative");
      if (node.children.some((child) => child.place?.to === "parent") || node.id) css.push(...(node.place ? [] : ["position:relative"]));
      if (node.gap !== undefined)
        css.push(`gap:${typeof node.gap === "number" ? `${String(node.gap)}px` : `${String(node.gap[0])}px ${String(node.gap[1])}px`}`);
      if (node.wrap) css.push("flex-wrap:wrap");
      if (node.align) css.push(`align-items:${node.align}`);
      if (node.justify) css.push(`justify-content:${node.justify}`);
      if (node.padding) css.push(`padding:${node.padding.map((value) => `${String(value)}px`).join(" ")}`);
      if (node.fill) css.push(`background:${paintCss(template, node.fill)}`);
      if (node.border) for (const side of ["top", "right", "bottom", "left"] as const) css.push(...sideCss(template, side, node.border[side]));
      if (node.radius) css.push(`border-radius:${node.radius.map((value) => `${String(value)}px`).join(" ")}`);
      css.push("box-sizing:border-box");
      const paint = node.fill ? ` data-paint="${escapeHtml(JSON.stringify(paintColours(template, node.fill)))}"` : "";
      return placed(`<div${id}${paint} style="${escapeHtml(css.join(";"))}">${node.children.map((child) => render(child, context)).join("")}</div>`);
    }
    case "shape": {
      const [vx, vy, vw, vh] = node.viewBox ?? [0, 0, typeof node.width === "number" ? node.width : 100, typeof node.height === "number" ? node.height : 100];
      const width = typeof node.width === "number" ? node.width : vw;
      const height = typeof node.height === "number" ? node.height : vh;
      let defs = "";
      let fill = "none";
      if (node.fill && typeof node.fill !== "string") {
        const stops = ("linear" in node.fill ? node.fill.linear.stops : node.fill.radial.stops)
          .map(
            (stop, index, all) => `<stop offset="${String(stop.at ?? index / Math.max(1, all.length - 1))}" stop-color="${colourCss(template, stop.colour)}"/>`,
          )
          .join("");
        defs =
          "linear" in node.fill
            ? `<defs><linearGradient id="g" gradientTransform="rotate(${String(node.fill.linear.angle - 90)} .5 .5)">${stops}</linearGradient></defs>`
            : `<defs><radialGradient id="g">${stops}</radialGradient></defs>`;
        fill = "url(#g)";
      } else if (node.fill) fill = colourCss(template, node.fill);
      const stroke = node.stroke
        ? ` stroke="${colourCss(template, node.stroke.colour)}" stroke-width="${String(node.stroke.width)}"${node.stroke.dash ? ` stroke-dasharray="${node.stroke.dash.join(" ")}"` : ""}`
        : "";
      const r = node.radius?.[0] ?? 0;
      const geometry =
        node.shape === "path"
          ? `<path d="${escapeHtml(node.d ?? "")}" fill="${fill}"${stroke}/>`
          : node.shape === "ellipse"
            ? `<ellipse cx="${String(vx + vw / 2)}" cy="${String(vy + vh / 2)}" rx="${String(vw / 2)}" ry="${String(vh / 2)}" fill="${fill}"${stroke}/>`
            : node.shape === "rect"
              ? `<rect x="${String(vx)}" y="${String(vy)}" width="${String(vw)}" height="${String(vh)}" rx="${String(r)}" fill="${fill}"${stroke}/>`
              : `<polyline points="${(node.points ?? []).map((point) => point.join(",")).join(" ")}" fill="${node.shape === "polygon" ? fill : "none"}"${stroke}/>`;
      if (node.transform) css.push(`transform:matrix(${node.transform.join(",")})`, "transform-origin:center");
      css.push("display:block", "overflow:visible", "flex-shrink:0");
      return placed(
        `<svg${id} width="${String(width)}" height="${String(height)}" viewBox="${[vx, vy, vw, vh].join(" ")}" preserveAspectRatio="none" style="${escapeHtml(css.join(";"))}">${defs}${geometry}</svg>`,
      );
    }
    case "text": {
      const words = (template.words[node.words] ?? "").replace(/\{page\}|\{pages\}|\{n\}/g, "1");
      css.push(...textCss(template, node.style), "white-space:pre-wrap");
      if (node.align) css.push(`text-align:${node.align}`);
      if (node.maxLines) css.push("display:-webkit-box", "-webkit-box-orient:vertical", `-webkit-line-clamp:${String(node.maxLines)}`, "overflow:hidden");
      return placed(`<div${id} style="${escapeHtml(css.join(";"))}">${escapeHtml(words)}</div>`);
    }
    case "field": {
      const value = valueOf(context, node.fact);
      css.push(...textCss(template, node.style), "white-space:pre-wrap");
      if (node.align) css.push(`text-align:${node.align}`);
      const text = value === undefined ? "" : written(value, node.format);
      return placed(`<div${id} data-fact="${escapeHtml(node.fact)}" style="${escapeHtml(css.join(";"))}">${escapeHtml(text)}</div>`);
    }
    case "repeat": {
      const items = context.document.lists[node.list] ?? [];
      css.push("display:flex", "flex-direction:column");
      if (node.gap !== undefined) css.push(`gap:${String(node.gap)}px`);
      const rows = items.map((values, index) => {
        const inner: Context = { ...context, item: { list: node.list, values } };
        const row = node.stripes && index % 2 === 1 && node.row.type === "frame" ? { ...node.row, fill: node.stripes } : node.row;
        return render(row, inner);
      });
      return placed(`<div${id} style="${escapeHtml(css.join(";"))}">${node.header ? render(node.header, context) : ""}${rows.join("")}</div>`);
    }
    case "slot": {
      if (node.slot === "body") {
        const markdown = context.document.slots.body ?? "";
        const style = (name: string | undefined): string => (name ? escapeHtml(textCss(template, name).join(";")) : "");
        const html = bodyHtml(markdown)
          .replace(/<p>/g, `<p style="margin:0 0 10px;${style(node.styles?.paragraph)}">`)
          .replace(/<h2>/g, `<h2 style="margin:14px 0 6px;${style(node.styles?.heading ?? node.styles?.paragraph)}">`)
          .replace(/<ul>/g, `<ul style="margin:0 0 10px;padding-left:18px;${style(node.styles?.list ?? node.styles?.paragraph)}">`);
        return placed(`<div${id} data-fact="slot:body" data-text="${escapeHtml(bodyText(markdown))}" style="${escapeHtml(css.join(";"))}">${html}</div>`);
      }
      const source = context.document.slots[node.slot];
      if (node.slot === "signature" && source === undefined) {
        const name = context.document.facts["signatory.name"];
        css.push('font-family:"Source Serif 4"', "font-size:22px", "color:#1b2330");
        return placed(`<div${id} style="${escapeHtml(css.join(";"))}">${typeof name === "string" ? escapeHtml(name) : ""}</div>`);
      }
      if (source === undefined) return placed(`<div${id} style="${escapeHtml(css.join(";"))}"></div>`);
      css.push("object-fit:contain", "object-position:left center", "display:block");
      return placed(`<img${id} alt="" src="${context.images[node.slot] ?? ""}" style="${escapeHtml(css.join(";"))}"/>`);
    }
  }
}

/** The sample images as data URLs, so a drawn page fetches nothing. */
export async function sampleImages(): Promise<Record<string, string>> {
  const folder = new URL("../../templates/template-format/design/", import.meta.url);
  const out: Record<string, string> = {};
  for (const [slot, file] of Object.entries(SAMPLE_IMAGES))
    out[slot] = `data:image/svg+xml;base64,${(await readFile(new URL(file, folder))).toString("base64")}`;
  return out;
}

/** `kind` of `document` drawn with `template`, as a page of HTML. Undefined when the template has no layout for `kind`. */
export function renderDocument(template: Template, kind: Kind, document: SampleDocument, images: Record<string, string>): string | undefined {
  const layout = template.layouts[kind];
  if (!layout) return undefined;
  const context: Context = { template, kind, document, images, pagePlaced: [] };
  const size = PAGE_SIZES[template.page.size];
  const margins = template.page.margins ?? [0, 0, 0, 0];
  const header = template.page.header ? render(template.page.header, context) : "";
  const footer = template.page.footer ? render(template.page.footer, context) : "";
  const body = render(layout, context);
  const art = (template.page.art ?? []).map((node) => render(node, context)).join("");
  const fill = template.page.fill ? `background:${paintCss(template, template.page.fill)};` : "background:#ffffff;";
  const paint = template.page.fill
    ? ` data-paint="${escapeHtml(JSON.stringify(paintColours(template, template.page.fill)))}"`
    : ' data-paint="[&quot;#ffffff&quot;]"';
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}body{width:${String(size.width)}px}*{box-sizing:border-box}</style></head><body>
<div id="page"${paint} style="position:relative;width:${String(size.width)}px;min-height:${String(size.height)}px;display:flex;flex-direction:column;${fill}">
<div style="flex-shrink:0">${header}</div>
<div style="flex-grow:1;display:flex;flex-direction:column;padding:${margins.map((value) => `${String(value)}px`).join(" ")}">${body}</div>
<div style="flex-shrink:0">${footer}</div>
${art}${context.pagePlaced.join("")}
</div></body></html>`;
}
