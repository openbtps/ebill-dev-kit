// The compiler on real designs, in a real browser: each fixture is a design a developer could write, in plain HTML and
// CSS with the sample's values typed in, and what it must compile to (or the pointed error it must give).
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, describe, test } from "node:test";
import type { Browser } from "playwright-core";
import { openBrowser } from "./browser.ts";
import type { Compiled } from "./compile.ts";
import { initApp } from "../init.ts";
import { compileProject, type Rendering } from "./project.ts";
import { walk, type Node, type Template } from "./schema.ts";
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

const BASE = `html, body { margin: 0; } body { width: 794px; padding: 40px; box-sizing: border-box; font-family: "Geist"; font-size: 12px; line-height: 18px; color: #1b2330; }`;

/** Compiles one design: `html` is the body's content; `css` is added to template.css. */
async function compile(html: string, css = "", kind = "invoice", toml = ""): Promise<Compiled> {
  const dir = join(root, String(++count));
  await mkdir(join(dir, "design"), { recursive: true });
  await writeFile(join(dir, "design", "template.css"), `${BASE}\n${css}`);
  await writeFile(
    join(dir, "design", `${kind}.html`),
    `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="template.css"></head><body>${html}</body></html>`,
  );
  if (toml) await writeFile(join(dir, "design", "template.toml"), toml);
  return compileProject(dir, { browser });
}

/** Every node of `kind`'s layout. */
const nodes = (template: Template, kind = "invoice"): Node[] => {
  const layout = template.layouts[kind as "invoice"];
  return layout ? [...walk(layout, [])].map(({ node }) => node) : [];
};
const fields = (template: Template, kind = "invoice"): string[] => nodes(template, kind).flatMap((node) => (node.type === "field" ? [node.fact] : []));
const problems = (compiled: Compiled): string[] => compiled.problems.map((problem) => `${problem.selector} ${problem.property ?? ""}: ${problem.reason}`);

describe("the compiler", () => {
  test("a two-column layout: a grid with its tracks as written, each fact found by its value", async () => {
    const compiled = await compile(
      `<section class="two">
        <div><div class="label">From</div><div>Kauri Harbour Studio Pty Ltd</div><div>Level 4, 88 Wharf Street<br>Brisbane QLD 4000</div></div>
        <div><div class="label">Billed to</div><div>Marlow &amp; Finch Architects</div><div>Invoice INV-2026-0042, due 31/12/2026</div></div>
      </section>`,
      `.two { display: grid; grid-template-columns: 2fr minmax(200px, 1fr); gap: 24px; } .label { font-weight: 600; color: #5b6676; }`,
    );
    assert.deepEqual(problems(compiled), []);
    const grid = nodes(compiled.template).find((node) => node.type === "frame" && node.layout === "grid");
    assert.ok(grid?.type === "frame");
    assert.deepEqual(grid.columns, ["2fr", "minmax(200px, 1fr)"]);
    assert.equal(grid.gap, 24);
    assert.deepEqual(fields(compiled.template).sort(), ["invoice.due", "invoice.number", "recipient.name", "sender.address", "sender.name"]);
    const due = nodes(compiled.template).find((node) => node.type === "field" && node.fact === "invoice.due");
    assert.ok(due?.type === "field");
    assert.deepEqual(due.format, { date: "dd/MM/yyyy" });
    assert.deepEqual(compiled.template.words, { from: "From", "billed-to": "Billed to", invoice: "Invoice ", due: ", due " });
    assert.deepEqual(
      validateTemplateFormat(compiled.template).map((failure) => failure.check),
      Array(5).fill("template-required-facts"),
      "only the facts it does not show",
    );
  });

  test("a full-height sidebar: an absolute element pinned top and bottom to the page, decoration only", async () => {
    const compiled = await compile(
      `<div class="rail"></div><h1>Tax invoice</h1><div>INV-2026-0042</div>`,
      `:root { --primary: #0f4c81; } body { position: relative; padding-left: 64px; } .rail { position: absolute; top: 0; bottom: 0; left: 0; width: 24px; background: var(--primary); } h1 { margin: 0; font-size: 28px; }`,
      "invoice",
      `[colours.primary]\nlabel = "Main brand colour"\n`,
    );
    assert.deepEqual(problems(compiled), []);
    const rail = nodes(compiled.template).find((node) => node.place !== undefined);
    assert.ok(rail?.type === "frame");
    assert.deepEqual(rail.place, { to: "page", top: 0, bottom: 0, left: 0 });
    assert.equal(rail.width, 24);
    assert.equal(rail.fill, "primary");
    assert.deepEqual(compiled.template.theme.colours.primary, { value: "#0f4c81", editable: true, label: "Main brand colour" });
    assert.deepEqual(compiled.template.page.margins, [40, 40, 40, 64]);
  });

  test("a band with text: a flex row with a gradient, rounded, its words and fact in the band's style", async () => {
    const compiled = await compile(
      `<header class="band"><h1>Tax invoice</h1><span class="number">INV-2026-0042</span></header>`,
      `.band { display: flex; justify-content: space-between; align-items: center; padding: 24px 28px; border-radius: 12px; background: linear-gradient(90deg, #0f4c81, #1a6bb0 80%); color: #ffffff; border-bottom: 4px double #e8a33d; }
       h1 { margin: 0; font-family: "Source Serif 4"; font-weight: 700; font-size: 30px; } .number { font-family: "Geist Mono"; }`,
    );
    assert.deepEqual(problems(compiled), []);
    const band = compiled.template.layouts.invoice?.type === "frame" ? compiled.template.layouts.invoice.children[0] : undefined;
    assert.ok(band?.type === "frame");
    assert.equal(band.direction, "row");
    assert.equal(band.justify, "space-between");
    assert.equal(band.align, "center");
    assert.deepEqual(band.padding, [24, 28, 24, 28]);
    assert.deepEqual(band.radius, [12, 12, 12, 12]);
    assert.deepEqual(band.fill, { linear: { angle: 90, stops: [{ colour: "#0f4c81" }, { colour: "#1a6bb0", at: 0.8 }] } });
    assert.deepEqual(band.border, { bottom: { width: 4, style: "double", colour: "#e8a33d" } });
    const [title, number] = band.children;
    assert.ok(title?.type === "text" && number?.type === "field");
    assert.equal(number.fact, "invoice.number");
    assert.deepEqual(compiled.template.theme.styles[title.style], { face: "source-serif-4-700", size: 30, colour: "#ffffff", lineHeight: 18 });
    assert.equal(compiled.template.theme.faces[compiled.template.theme.styles[number.style]?.face ?? ""], "geist-mono/400");
  });

  test("a repeated lines table: the sample's three lines are one repeat, with its header, stripes and discount column", async () => {
    const row = (cells: string[]) => `<div class="row">${cells.map((cell) => `<span>${cell}</span>`).join("")}</div>`;
    const compiled = await compile(
      `<div class="lines">
        ${row(["Description", "Qty", "Discount", "Amount"]).replace('class="row"', 'class="row head"')}
        ${row(["Concept design and site survey", "1", "240.00", "$2,160.00"])}
        ${row(["Structural drawings, revision B", "3", "115.50", "$1,039.50"])}
        ${row(["Council lodgement fee", "2", "27.75", "$527.25"])}
      </div>
      <div class="total">Total $3,886.58</div>`,
      `.row { display: grid; grid-template-columns: 1fr 60px 90px 110px; padding: 6px 0; } .row:nth-child(odd) { background: #f4f6f9; } .head { font-weight: 600; background: #ffffff; }`,
    );
    assert.deepEqual(problems(compiled), []);
    const repeat = nodes(compiled.template).find((node) => node.type === "repeat");
    assert.ok(repeat?.type === "repeat");
    assert.equal(repeat.list, "lines");
    assert.equal(repeat.stripes, "#f4f6f9");
    assert.ok(repeat.row.type === "frame" && repeat.header?.type === "frame");
    assert.deepEqual(repeat.row.columns, ["1fr", "60px", "90px", "110px"]);
    assert.deepEqual(
      repeat.row.children.map((cell) => (cell.type === "field" ? cell.fact : cell.type)),
      ["lines.description", "lines.quantity", "lines.discount", "lines.amount"],
    );
    assert.deepEqual(repeat.row.children[2]?.when, ["lines:discounted"]);
    assert.deepEqual(repeat.header.children[2]?.when, ["lines:discounted"]);
    const amount = repeat.row.children[3];
    assert.ok(amount?.type === "field");
    assert.deepEqual(amount.format, { money: { group: ",", decimal: ".", prefix: "$" } });
    // The total is the total, not a line's amount: lines are bound inside their rows first.
    assert.deepEqual(
      fields(compiled.template).filter((fact) => !fact.startsWith("lines.")),
      ["invoice.total"],
    );
  });

  test("a page footer with facts: a fixed element at the bottom is the footer region on every page, and may hold facts", async () => {
    const compiled = await compile(
      `<h1>Tax invoice</h1><footer class="foot"><span>Kauri Harbour Studio Pty Ltd</span><span>Page {page} of {pages}</span></footer>`,
      `h1 { margin: 0; } .foot { position: fixed; bottom: 0; left: 0; right: 0; display: flex; justify-content: space-between; padding: 12px 40px; font-size: 10px; border-top: 1px dashed #d9dee5; }`,
    );
    assert.deepEqual(problems(compiled), []);
    const footer = compiled.template.page.footer;
    assert.ok(footer?.type === "frame");
    assert.deepEqual(
      footer.children.map((child) => (child.type === "field" ? child.fact : child.type === "text" ? compiled.template.words[child.words] : child.type)),
      ["sender.name", "Page {page} of {pages}"],
    );
    assert.deepEqual(footer.border, { top: { width: 1, style: "dashed", colour: "#d9dee5" } });
    assert.equal(
      nodes(compiled.template).some((node) => node.type === "field"),
      false,
      "the footer is the page's, not the layout's",
    );
  });

  test("CSS it cannot carry: an error at the developer's own element, property and rule, and nothing else refused", async () => {
    const compiled = await compile(
      `<div class="badge">INV-2026-0042</div><p class="note">Thank you</p><div class="art"></div>`,
      `.badge { box-shadow: 0 2px 4px #00000033; padding: 4px; } .note { font-family: "Comic Sans MS"; } .art { width: 40px; height: 40px; background: #e8a33d; transform: rotate(45deg); }`,
    );
    assert.deepEqual(
      compiled.problems.map((problem) => [problem.selector, problem.property, problem.rule]),
      [
        ["div.badge", "box-shadow", "`.badge` in template.css"],
        ["p.note", "font-family", "`.note` in template.css"],
      ],
    );
    assert.match(compiled.problems[0]?.reason ?? "", /shadows are not carried/);
    assert.match(compiled.problems[1]?.reason ?? "", /not in eBill's font catalogue/);
    const art = nodes(compiled.template).find((node) => node.type === "shape");
    assert.ok(art?.type === "shape", "a transformed decoration is a shape, carried");
    assert.equal(art.transform?.map((n) => Math.round(n * 100) / 100).join(","), "0.71,0.71,-0.71,0.71,0,0");
  });

  test("a fact pinned with position: absolute is refused: a placed node holds no fact", async () => {
    const compiled = await compile(`<div class="stamp">$3,886.58</div>`, `body { position: relative; } .stamp { position: absolute; top: 10px; right: 10px; }`);
    assert.deepEqual(
      compiled.problems.map((problem) => [problem.selector, problem.property]),
      [["div.stamp", "position"]],
    );
  });

  test("a letter: its body is the body slot, styled from the design's paragraphs and headings; the signature image is its slot", async () => {
    const body = `<p>Dear Ms Finch,</p><h2>The renewal</h2><p>Thank you for meeting us at the harbour office last week. As agreed, we propose to renew the lease of the <strong>north shed</strong> for a further term, on the terms below.</p><ul><li>The rent stays as it is for the <em>first year</em> of the term.</li><li>The shed is repainted before the term begins.</li><li>Either of us may end the lease with three months' notice.</li></ul><p>We would be glad to have your answer before the end of the month.</p><p>Kind regards,</p>`;
    const compiled = await compile(
      `<div>18 December 2026</div><div class="body">${body}</div><img src="sample-signature.svg" width="180" height="60"><div>Mereana Tipoki</div><div>Director of Operations</div>`,
      `h2 { font-size: 16px; font-weight: 700; } .body p { font-family: "Source Serif 4"; font-size: 13px; }`,
      "letter",
    );
    assert.deepEqual(problems(compiled), []);
    const slots = nodes(compiled.template, "letter").filter((node) => node.type === "slot");
    assert.deepEqual(
      slots.map((slot) => slot.slot),
      ["body", "signature"],
    );
    const bodySlot = slots[0];
    assert.ok(bodySlot?.styles?.paragraph && bodySlot.styles.heading);
    assert.equal(compiled.template.theme.styles[bodySlot.styles.paragraph]?.face, "source-serif-4-400");
    assert.deepEqual(validateTemplateFormat(compiled.template), []);
  });

  test("the JSON is the same on every machine: another pixel density and other text rendering compile to the same template", async () => {
    // Text drawn differently (no kerning or ligatures, tabular digits, other hinting) and at twice the density, as another
    // operating system or browser would: nothing the compiler writes may come from what the browser measured.
    const other: Rendering = {
      deviceScaleFactor: 2,
      css: '* { font-kerning: none !important; font-feature-settings: "kern" 0, "liga" 0 !important; font-variant-numeric: tabular-nums !important; text-rendering: optimizeSpeed !important; -webkit-font-smoothing: none !important; }',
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
