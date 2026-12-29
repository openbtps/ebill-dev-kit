// `ebill app preview` for a template: the developer's HTML beside the compiled template as receivers see it, for every
// kind the design draws, with the full sample, each "missing optional" variant and each stress document. The compiled
// side is eBill's engine (@ebilladdress/templates) drawn by BTPS's own viewer (@btps/boundview's renderBoundView, the
// one eBill's web app draws a BoundView with). Under each, what the compiler could not carry and what the checks found.
// Written as a folder of pictures and an index.html to open.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { boundViewToSvg, renderBoundView } from "@btps/boundview";
import { PAGE_SIZES } from "@ebilladdress/templates";
import type { Browser } from "playwright-core";
import { loadDesign, newPage, serveFolder } from "./browser.ts";
import type { Compiled } from "./compile.ts";
import { DESIGN_DIR, type Design } from "./project.ts";
import { stressAll, type Stressed } from "./stress.ts";
import { validateTemplateFormat } from "./validate.ts";

export const PREVIEW_DIR = ".ebill-preview";

const escapeHtml = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface PreviewResult {
  index: string;
  stressed: Stressed[];
  /** How many samples' compiles found a problem. */
  failing: number;
}

/** A compiled sample drawn: as the receiver draws it, or, when the receiver would not show it, as it was compiled. */
async function drawn(stressed: Stressed): Promise<{ file: string; bytes: Uint8Array | string; shown: boolean } | undefined> {
  const view = stressed.result.view;
  if (!view) return undefined;
  const name = stressed.sample.id.replace("/", "-");
  const document = { ...stressed.sample.document, boundView: view };
  const png = await renderBoundView(document, { scale: 1 });
  if (png) return { file: `${name}.png`, bytes: png, shown: true };
  return { file: `${name}.svg`, bytes: boundViewToSvg(stressed.sample.document as Record<string, unknown>, view), shown: false };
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

  const statics = validateTemplateFormat(compiled.template);
  const stressed = statics.length === 0 ? stressAll(compiled.template) : [];
  let failing = 0;
  const sections: string[] = [];
  for (const { kind } of design.kinds) {
    const problems = compiled.problems.filter((problem) => problem.kind === kind);
    const rows: string[] = [];
    for (const one of stressed.filter((entry) => entry.sample.kind === kind)) {
      const picture = await drawn(one);
      if (picture) await writeFile(join(out, picture.file), picture.bytes);
      const failures = one.result.ok ? [] : one.result.failures;
      if (failures.length > 0) failing++;
      const caption =
        picture?.shown === false
          ? "Compiled template.json: a receiver would not show this, for the reasons below"
          : "Compiled template.json, as receivers see it";
      rows.push(`<section class="pair">
  <h3>${escapeHtml(one.sample.title)} <span class="tag">${escapeHtml(one.sample.id)}</span> <span class="tag ${one.sample.variant}">${one.sample.variant}</span></h3>
  <div class="sides">
    <figure><figcaption>Your HTML (written with the full sample)</figcaption><img src="${kind}-design.png" alt=""></figure>
    <figure><figcaption>${caption}</figcaption>${picture ? `<img src="${picture.file}" alt="">` : "<p>Nothing could be drawn.</p>"}</figure>
  </div>
  ${failures.length > 0 ? `<ul class="bad">${failures.map((failure) => `<li><code>${escapeHtml(failure.node)}</code> (${escapeHtml(failure.check)}): ${escapeHtml(failure.reason)}</li>`).join("")}</ul>` : '<p class="ok">It passes every check eBill makes at push and Send.</p>'}
</section>`);
    }
    sections.push(`<h2>${kind}</h2>
${problems.length > 0 ? `<ul class="bad">${problems.map((problem) => `<li><code>${escapeHtml(problem.selector)}</code>${problem.property ? ` <code>${escapeHtml(problem.property)}</code>` : ""}${problem.rule ? ` (${escapeHtml(problem.rule)})` : ""}: ${escapeHtml(problem.reason)}</li>`).join("")}</ul>` : '<p class="ok">Everything in this design was carried.</p>'}
${rows.join("\n")}`);
  }
  const index = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Template preview</title><style>
body{font-family:system-ui,sans-serif;margin:24px;color:#1b2330;background:#f4f6f9}
.sides{display:grid;grid-template-columns:1fr 1fr;gap:16px}
figure{margin:0;background:#fff;padding:8px;border-radius:8px}
figure img{width:100%;border:1px solid #d9dee5}
figcaption{font-size:12px;color:#5b6676;margin-bottom:6px}
.bad{color:#9b1c1c}.ok{color:#1f6f43}
.tag{font-size:11px;padding:2px 6px;border-radius:4px;background:#d9dee5}
.pair{margin:24px 0}
</style></head><body>
<h1>Template preview</h1>
<p>The compiled side is eBill's own engine, drawn by BTPS's viewer: what a receiver sees. Only template.json is pushed; your HTML and CSS stay on your machine.</p>
${statics.length > 0 ? `<h2>Push checks</h2><ul class="bad">${statics.map((failure) => `<li><code>${escapeHtml(failure.path)}</code> (${escapeHtml(failure.check)}): ${escapeHtml(failure.reason)}</li>`).join("")}</ul>` : '<p class="ok">template.json passes the static checks eBill makes at push.</p>'}
${sections.join("\n")}
</body></html>`;
  const file = join(out, "index.html");
  await writeFile(file, index);
  return { index: file, stressed, failing };
}
