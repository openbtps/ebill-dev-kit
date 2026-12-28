// `ebill app preview` for a template: the developer's HTML beside the compiled template drawn, for every kind the design
// draws, with the full sample, each "missing optional" variant and each stress document; with what the compiler could
// not carry and what the stress checks found, under each. Written as a folder of PNGs and an index.html to open.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Browser } from "playwright-core";
import { loadDesign, newPage, serveFolder } from "./browser.ts";
import type { Compiled } from "./compile.ts";
import { DESIGN_DIR, type Design } from "./project.ts";
import { INTERIM_NOTICE } from "./render.ts";
import { PAGE_SIZES } from "./schema.ts";
import { drawAll, type Drawn } from "./stress.ts";
import { validateTemplateFormat } from "./validate.ts";

export const PREVIEW_DIR = ".ebill-preview";

const escapeHtml = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface PreviewResult {
  index: string;
  drawn: Drawn[];
}

/** Writes the preview of `compiled` (made from `design`) into `dir`/.ebill-preview, and returns its index page. */
export async function writePreview(dir: string, design: Design, compiled: Compiled, browser: Browser): Promise<PreviewResult> {
  const out = join(dir, PREVIEW_DIR);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const size = PAGE_SIZES[design.config.size];

  // The developer's own pages, as their browser draws them.
  const served = await serveFolder(join(dir, DESIGN_DIR));
  try {
    for (const { kind } of design.kinds) {
      const loaded = await newPage(browser, size.width, size.height, served.url);
      try {
        await loadDesign(loaded, `${served.url}${kind}.html`);
        await writeFile(join(out, `${kind}-design.png`), await loaded.page.screenshot({ fullPage: true }));
      } finally {
        await loaded.page.close();
      }
    }
  } finally {
    await served.close();
  }

  const drawn = await drawAll(compiled.template, browser, true);
  for (const one of drawn) if (one.png) await writeFile(join(out, `${one.kind}-${one.sample.name}.png`), one.png);
  const statics = validateTemplateFormat(compiled.template);

  const sections = design.kinds.map(({ kind }) => {
    const problems = compiled.problems.filter((problem) => problem.kind === kind);
    const rows = drawn
      .filter((one) => one.kind === kind)
      .map(
        (one) => `<section class="pair">
  <h3>${escapeHtml(one.sample.title)} <span class="tag ${one.sample.group}">${one.sample.group}</span></h3>
  <div class="sides">
    <figure><figcaption>Your HTML (written with the full sample)</figcaption><img src="${kind}-design.png" alt=""></figure>
    <figure><figcaption>Compiled template.json, drawn (interim renderer)</figcaption><img src="${kind}-${one.sample.name}.png" alt=""></figure>
  </div>
  ${one.findings.length > 0 ? `<ul class="bad">${one.findings.map((finding) => `<li>${escapeHtml(`${finding.fact ? `${finding.fact} ` : ""}${finding.problem}`)}</li>`).join("")}</ul>` : '<p class="ok">The stress checks found nothing.</p>'}
</section>`,
      )
      .join("\n");
    return `<h2>${kind}</h2>
${problems.length > 0 ? `<ul class="bad">${problems.map((problem) => `<li><code>${escapeHtml(problem.selector)}</code>${problem.property ? ` <code>${escapeHtml(problem.property)}</code>` : ""}${problem.rule ? ` (${escapeHtml(problem.rule)})` : ""}: ${escapeHtml(problem.reason)}</li>`).join("")}</ul>` : '<p class="ok">Everything in this design was carried.</p>'}
${rows}`;
  });
  const covered = new Set(design.kinds.map(({ kind }) => kind));
  const defaults = ["invoice", "receipt", "payslip", "letter", "agreement"].filter((kind) => !covered.has(kind as never));
  const index = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Template preview</title><style>
body{font-family:system-ui,sans-serif;margin:24px;color:#1b2330;background:#f4f6f9}
.notice{background:#fff4d6;border:1px solid #e8a33d;padding:12px 16px;border-radius:8px}
.sides{display:grid;grid-template-columns:1fr 1fr;gap:16px}
figure{margin:0;background:#fff;padding:8px;border-radius:8px}
figure img{width:100%;border:1px solid #d9dee5}
figcaption{font-size:12px;color:#5b6676;margin-bottom:6px}
.bad{color:#9b1c1c}.ok{color:#1f6f43}
.tag{font-size:11px;padding:2px 6px;border-radius:4px;background:#d9dee5}
.pair{margin:24px 0}
</style></head><body>
<h1>Template preview</h1>
<p class="notice">${escapeHtml(INTERIM_NOTICE)} Only template.json is pushed; your HTML and CSS stay on your machine.</p>
${statics.length > 0 ? `<h2>Push checks</h2><ul class="bad">${statics.map((failure) => `<li><code>${escapeHtml(failure.path)}</code> (${escapeHtml(failure.check)}): ${escapeHtml(failure.reason)}</li>`).join("")}</ul>` : '<p class="ok">template.json passes the push checks the kit makes.</p>'}
${defaults.length > 0 ? `<p>Kinds this design does not draw (${defaults.join(", ")}) are drawn with eBill's default layout in this theme. The kit cannot draw those until eBill's engine is published.</p>` : ""}
${sections.join("\n")}
</body></html>`;
  const file = join(out, "index.html");
  await writeFile(file, index);
  return { index: file, drawn };
}
