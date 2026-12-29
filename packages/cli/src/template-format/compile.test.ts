// The compiler on real designs, in a real browser: each fixture is a design a developer could write, in plain HTML and
// CSS with eBill's sample typed in, and what it must compile to (or the pointed error it must give). What it compiles to
// is held to eBill's own static checks (@ebilladdress/templates).
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, describe, test } from "node:test";
import type { Node, Template } from "@ebilladdress/templates";
import type { Browser } from "playwright-core";
import { initApp } from "../init.ts";
import { openBrowser } from "./browser.ts";
import { transformOf, type Compiled } from "./compile.ts";
import { FONTS_DIR } from "./init.ts";
import { compileProject, type Rendering } from "./project.ts";
import { sampleImages } from "./sample-images.ts";
import { validateTemplateFormat } from "./validate.ts";

let browser: Browser;
let root: string;
let count = 0;

before(async () => {
  browser = await openBrowser();
  root = await mkdtemp(join(tmpdir(), "ebill-compile-"));
});

after(async () => {
  await browser.close();
  await rm(root, { recursive: true, force: true });
});

const BASE = `@import url("fonts/fonts.css"); html, body { margin: 0; } body { width: 794px; padding: 40px; box-sizing: border-box; font-family: "Geist"; font-size: 12px; line-height: 18px; color: #1b2330; }`;

/** Compiles one design: `html` is the body's content; `css` is added to template.css. The starter's fonts beside it. */
async function compile(html: string, css = "", kind = "invoice", toml = ""): Promise<Compiled> {
  const dir = join(root, String(++count));
  await mkdir(join(dir, "design"), { recursive: true });
  await cp(fileURLToPath(FONTS_DIR), join(dir, "design", "fonts"), { recursive: true });
  for (const [file, bytes] of Object.entries(sampleImages())) await writeFile(join(dir, "design", file), bytes);
  await writeFile(join(dir, "design", "template.css"), `${BASE}\n${css}`);
  await writeFile(
    join(dir, "design", `${kind}.html`),
    `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="template.css"></head><body>${html}</body></html>`,
  );
  if (toml) await writeFile(join(dir, "design", "template.toml"), toml);
  return compileProject(dir, { browser });
}

/** Every node under `node`, depth first. */
function* walk(node: Node): Generator<Node> {
  yield node;
  if (node.type === "frame") for (const child of node.children) yield* walk(child);
  if (node.type === "repeat" && node.child) yield* walk(node.child);
}

/** Every node of `kind`'s layout. */
const nodes = (template: Template, kind: "invoice" | "letter" = "invoice"): Node[] => {
  const layout = template.layouts?.[kind];
  return layout ? [...walk(layout)] : [];
};
const fields = (template: Template): string[] => nodes(template).flatMap((node) => (node.type === "field" ? [node.fact] : []));
const problems = (compiled: Compiled): string[] => compiled.problems.map((problem) => `${problem.selector} ${problem.property ?? ""}: ${problem.reason}`);

describe("the compiler", () => {
  test("a two-column layout: a grid with its tracks as written, each fact found by its value and the way it is written", async () => {
    const compiled = await compile(
      `<section class="two">
        <div><div class="label">From</div><div>Harbour &amp; Vine Studio Pty Ltd</div><div>Level 3, 18 Pier Street,<br>Pyrmont NSW 2009, Australia</div></div>
        <div><div class="label">Billed to</div><div>Kauri Constructions Pty Ltd</div><div>Invoice HV-2026-0412, due 31/12/2026, A$8,810.00</div></div>
      </section>`,
      `.two { display: grid; grid-template-columns: 2fr minmax(200px, 1fr); gap: 24px; } .label { font-weight: 600; color: #5b6676; }`,
    );
    assert.deepEqual(problems(compiled), []);
    const grid = nodes(compiled.template).find((node) => node.type === "frame" && node.layout === "grid");
    assert.ok(grid?.type === "frame");
    assert.deepEqual(grid.columns, ["2fr", { min: 200, max: "1fr" }]);
    assert.equal(grid.gap, 24);
    assert.deepEqual(fields(compiled.template).sort(), ["document.number", "invoice.due", "recipient.name", "sender.address", "sender.name", "totals.total"]);
    const formats = Object.fromEntries(nodes(compiled.template).flatMap((node) => (node.type === "field" && node.format ? [[node.fact, node.format]] : [])));
    assert.deepEqual(formats, { "invoice.due": "numeric", "totals.total": "symbol" });
    assert.deepEqual(compiled.template.words, { from: "From", billedTo: "Billed to", invoice: "Invoice ", due: ", due ", words: ", " });
    // Only what it leaves out: the lines, the tax and the notes an invoice must show.
    assert.deepEqual(
      validateTemplateFormat(compiled.template).map((failure) => failure.check),
      ["template-required-facts"],
    );
  });

  test("a band with text: a flex row with a gradient, rounded, its words and fact in the band's styles and faces", async () => {
    const compiled = await compile(
      `<header class="band"><h1>Invoice</h1><span class="number">HV-2026-0412</span></header>`,
      `.band { display: flex; justify-content: space-between; align-items: center; padding: 24px 28px; border-radius: 12px; background: linear-gradient(90deg, #0f4c81, #1a6bb0 80%); color: #ffffff; border-bottom: 4px double #e8a33d; }
       h1 { margin: 0; font-weight: 700; font-size: 30px; line-height: 36px; } .number { font-family: "Geist Mono"; }`,
    );
    assert.deepEqual(problems(compiled), []);
    const band = compiled.template.layouts?.invoice?.type === "frame" ? compiled.template.layouts.invoice.children[0] : undefined;
    assert.ok(band?.type === "frame");
    assert.equal(band.direction, "row");
    assert.equal(band.justify, "between");
    assert.equal(band.align, "centre");
    assert.deepEqual(band.padding, [24, 28, 24, 28]);
    assert.equal(band.radius, 12);
    assert.deepEqual(band.fill, {
      linear: {
        angle: 90,
        stops: [
          [0, "#0f4c81"],
          [0.8, "#1a6bb0"],
        ],
      },
    });
    assert.deepEqual(band.borders, { bottom: { width: 4, style: "double", colour: "#e8a33d" } });
    const [title, number] = band.children;
    assert.ok(title?.type === "text" && number?.type === "field");
    assert.equal(number.fact, "document.number");
    const { theme, fonts } = compiled.template;
    assert.deepEqual(theme.styles[title.style ?? ""], { face: "face2", size: 30, lineHeight: 1.2, colour: "page" });
    // Each face is a font the template carries, made from the design's own font file: Geist 400 (the body's), Geist 700, Geist Mono 400.
    assert.deepEqual(theme.faces, { body: "f1", face2: "f2", face3: "f3" });
    assert.deepEqual(Object.keys(fonts ?? {}), ["f1", "f2", "f3"]);
    assert.ok(Object.keys(fonts?.f3?.glyphs ?? {}).length > 200);
  });

  test("a lines table: the sample's four lines are one repeat over eBill's lines, styled as the design draws them", async () => {
    const row = (cells: string[]) =>
      `<tr>${cells.map((cell, index) => `<td class="${index === 4 ? "amount" : index > 0 ? "num" : ""}">${cell}</td>`).join("")}</tr>`;
    const compiled = await compile(
      `<table><thead><tr><th>Description</th><th>Qty</th><th>Price</th><th>Tax</th><th>Amount</th></tr></thead><tbody>
        ${row(["Brand identity: discovery workshop and research", "1", "A$2,400.00", "A$240.00", "A$2,640.00"])}
        ${row(["Logo design, three directions and refinement", "1", "A$3,850.00", "A$385.00", "A$4,235.00"])}
        ${row(["Stationery set: letterhead, cards, invoice", "3", "A$450.00", "A$135.00", "A$1,485.00"])}
        ${row(["Printing (GST-free export order)", "250", "A$1.80", "A$0.00", "A$450.00"])}
      </tbody></table>
      <div class="total">Total A$8,810.00</div>`,
      `table { width: 100%; border-collapse: collapse; } th { padding: 6px; font-size: 10px; text-transform: uppercase; background: #f4f6f9; }
       td { padding: 6px; border-bottom: 1px solid #d9dee5; } tbody tr:nth-child(even) td { background: #fbfcfd; }
       .num { font-family: "Geist Mono"; } .amount { font-weight: 600; }`,
    );
    assert.deepEqual(problems(compiled), []);
    const repeat = nodes(compiled.template).find((node) => node.type === "repeat");
    assert.ok(repeat?.type === "repeat");
    const { styles, faces } = compiled.template.theme;
    assert.equal(repeat.list, "lines");
    assert.equal(repeat.header, true);
    assert.equal(repeat.stripes, "#fbfcfd");
    assert.deepEqual(repeat.rules, { colour: "#d9dee5", width: 1 });
    assert.equal(repeat.cells?.headerFill, "#f4f6f9");
    assert.equal(repeat.cells.padding, 6);
    assert.equal(styles[repeat.cells.header ?? ""]?.case, "upper");
    // Faces in the order the compiler meets them: the body's Geist 400, the figures' Geist Mono, the amount's Geist 600.
    assert.equal(faces[styles[repeat.cells.body ?? ""]?.face ?? ""], "f1");
    assert.equal(faces[styles[repeat.cells.figures ?? ""]?.face ?? ""], "f2", "the figures in Geist Mono");
    assert.equal(faces[styles[repeat.cells.amount ?? ""]?.face ?? ""], "f3", "the amount in Geist 600");
    // The total is the total, not a line's amount: lines are bound inside their rows first.
    assert.deepEqual(fields(compiled.template), ["totals.total"]);
  });

  test("the totals one to a row are eBill's totals list; words in a line's row are not carried", async () => {
    const compiled = await compile(
      `<div class="lines">
        <div class="row"><span>Brand identity: discovery workshop and research</span><span>each</span></div>
        <div class="row"><span>Logo design, three directions and refinement</span><span>each</span></div>
        <div class="row"><span>Stationery set: letterhead, cards, invoice</span><span>each</span></div>
        <div class="row"><span>Printing (GST-free export order)</span><span>each</span></div>
      </div>
      <div class="totals"><div class="t"><span>Subtotal</span><span>A$8,050.00</span></div><div class="t"><span>GST</span><span>A$760.00</span></div><div class="t grand"><span>Total</span><span>A$8,810.00</span></div></div>`,
      `.row, .t { display: flex; justify-content: space-between; } .grand { border-top: 2px solid #0f4c81; font-weight: 700; font-size: 16px; }`,
    );
    const totals = nodes(compiled.template).find((node) => node.type === "repeat" && node.list === "totals");
    assert.ok(totals?.type === "repeat");
    assert.equal(totals.layout, "stack");
    assert.deepEqual(totals.rules, { colour: "#0f4c81", width: 2 });
    assert.equal(compiled.template.theme.styles[totals.cells?.figures ?? ""]?.size, 16);
    assert.deepEqual(
      compiled.problems.map((problem) => problem.reason),
      Array<string>(4).fill(`"each" in a row of lines is not carried: eBill draws each row from the document's own columns, and names them`),
    );
  });

  test("a page footer with facts: a fixed element at the bottom is the footer region on every page, inside the margins", async () => {
    const compiled = await compile(
      `<h1>Invoice</h1><footer class="foot"><span>Harbour &amp; Vine Studio Pty Ltd</span><span>Page {page} of {pages}</span></footer>`,
      `h1 { margin: 0; } .foot { position: fixed; bottom: 0; left: 0; right: 0; display: flex; justify-content: space-between; padding: 12px 40px; font-size: 10px; border-top: 1px dashed #d9dee5; }`,
    );
    assert.deepEqual(problems(compiled), []);
    const [region] = compiled.template.page.regions ?? [];
    assert.ok(region?.node.type === "frame");
    assert.deepEqual([region.area, region.on], ["footer", "every"]);
    assert.deepEqual(
      region.node.children.map((child) => (child.type === "field" ? child.fact : child.type === "text" ? compiled.template.words[child.words] : child.type)),
      ["sender.name", "Page {page} of {pages}"],
    );
    assert.deepEqual(region.node.padding, [12, 0, 0, 0], "the body's 40 px padding is the page's margin: the region sits inside it");
    assert.deepEqual(region.node.border, undefined);
    assert.deepEqual(region.node.borders, { top: { width: 1, style: "dashed", colour: "#d9dee5" } });
    assert.equal(
      nodes(compiled.template).some((node) => node.type === "field"),
      false,
      "the footer is the page's, not the layout's",
    );
  });

  test("CSS it cannot carry: an error at the developer's own element, property and rule; a font no file draws is one too", async () => {
    const compiled = await compile(
      `<div class="badge">HV-2026-0412</div><p class="note">Thank you</p><div class="art"></div>`,
      `.badge { box-shadow: 0 2px 4px #00000033; padding: 4px; } .note { font-family: "Comic Sans MS"; } .art { width: 40px; height: 40px; background: #e8a33d; transform: rotate(45deg); }`,
    );
    assert.deepEqual(
      compiled.problems.map((problem) => [problem.selector, problem.property, problem.rule]),
      [
        ["div.badge", "box-shadow", "`.badge` in template.css"],
        ["p.note", "font-family", undefined],
      ],
    );
    assert.match(compiled.problems[0]?.reason ?? "", /shadows are not carried/);
    assert.match(compiled.problems[1]?.reason ?? "", /no @font-face draws Comic Sans MS 400/);
    const art = nodes(compiled.template).find((node) => node.type === "shape");
    assert.ok(art?.type === "shape", "a transformed decoration is a shape, carried");
    assert.deepEqual(art.transform, { rotate: 45 });
  });

  test("a fact pinned with position: absolute is refused: a placed node holds no fact", async () => {
    const compiled = await compile(
      `<div class="stamp">A$8,810.00</div>`,
      `body { position: relative; } .stamp { position: absolute; top: 10px; right: 10px; }`,
    );
    assert.deepEqual(
      compiled.problems.map((problem) => [problem.selector, problem.property]),
      [["div.stamp", "position"]],
    );
  });

  test("a letter: its body is the body slot, styled from the design's paragraphs and headings; the signature image is its slot", async () => {
    const body = `<p>Dear Ms Rangi,</p><h2>Engagement for the Pier Street fit-out</h2><p>Thank you for meeting us last week. This letter sets out <strong>what we will do</strong>, when we will do it, and how we will keep you informed.</p><ul><li>A concept presentation within three weeks</li><li>Two rounds of revisions on the chosen direction</li><li>Final artwork in every format you need</li></ul><p>We look forward to working with you.</p>`;
    const compiled = await compile(
      `<div>3 December 2026</div><div class="body">${body}</div><img src="sample-signature.svg" width="180" height="54"><div>Amelia Hart</div><div>Managing Director</div>`,
      `h2 { font-size: 16px; font-weight: 700; } .body p { font-size: 13px; } strong { font-weight: 600; }`,
      "letter",
    );
    assert.deepEqual(problems(compiled), []);
    const slots = nodes(compiled.template, "letter").flatMap((node) => (node.type === "slot" ? [node] : []));
    assert.deepEqual(
      slots.map((slot) => slot.slot),
      ["body", "signature"],
    );
    const styles = slots[0]?.styles;
    assert.ok(styles?.paragraph && styles.heading && styles.bold);
    assert.equal(compiled.template.theme.styles[styles.paragraph]?.size, 13);
    assert.equal(compiled.template.theme.styles[styles.heading]?.size, 16);
    assert.deepEqual(validateTemplateFormat(compiled.template), []);
  });

  test("a transform about the centre is eBill's rotate, skew, scale and flip", () => {
    const turn = (degrees: number) => [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)] as const;
    const [cos, sin] = turn(30);
    assert.deepEqual(transformOf([cos, sin, -sin, cos, 0, 0]), { transform: { rotate: 30 }, moved: false });
    assert.deepEqual(transformOf([2, 0, 0, 0.5, 0, 0]), { transform: { scaleX: 2, scaleY: 0.5 }, moved: false });
    assert.deepEqual(transformOf([1, 0, Math.tan(Math.PI / 9), 1, 0, 0]), { transform: { skewX: 20 }, moved: false });
    assert.deepEqual(transformOf([1, 0, 0, -1, 0, 0]), { transform: { flipY: true }, moved: false });
    assert.equal(transformOf([1, 0, 0, 1, 12, 0]).moved, true);
  });

  test("the JSON is the same on every machine: another pixel density and other text rendering compile to the same template", async () => {
    // Text drawn differently (no kerning or ligatures, other hinting) and at twice the density, as another operating
    // system or browser would: nothing the compiler writes may come from what the browser measured.
    const other: Rendering = {
      deviceScaleFactor: 2,
      css: '* { font-kerning: none !important; font-feature-settings: "kern" 0, "liga" 0 !important; text-rendering: optimizeSpeed !important; -webkit-font-smoothing: none !important; }',
    };
    const starter = await initApp(join(root, "same-starter"), { template: true });
    const example = fileURLToPath(new URL("../../../../examples/tide-template/", import.meta.url));
    for (const dir of [starter.dir, example]) {
      const plain = await compileProject(dir, { browser });
      const varied = await compileProject(dir, { browser, rendering: other });
      assert.deepEqual(plain.problems, []);
      assert.equal(JSON.stringify(varied.template), JSON.stringify(plain.template), dir);
      assert.equal(
        JSON.stringify(plain.template),
        JSON.stringify(JSON.parse(await readFile(join(dir, "template.json"), "utf8"))),
        `${dir}: template.json is its design compiled`,
      );
    }
  });
});
