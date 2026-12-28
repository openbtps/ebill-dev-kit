/// <reference lib="dom" />
// The stress checks (spec 8.2), as far as the kit can make them before eBill's engine is published: every kind the
// template draws, with every sample and stress document, drawn by the interim renderer and checked in the browser.
// Each fact must be shown in full, at 8 px or more, at 4.5:1 against what is behind it (3:1 when large: 24 px, or
// 18.66 px bold), against every stop of a gradient; and each fact the kind requires must be shown.
//
// INTERIM (EBA-595). eBill's stress suite compiles with its own engine and runs the receiver's `checkBoundView`
// (ebill-sass slice 7). These checks find the same kinds of failure in the interim renderer's drawing, so a developer
// hears of them early; they are not the push checks, and `ebill app validate` says so beside them.
import type { Browser } from "playwright-core";
import type { Failure } from "../manifest.ts";
import { formatPath } from "../template-parts.ts";
import { loadHtml, newPage } from "./browser.ts";
import { KINDS, REQUIRED_FACTS, isList, type Kind } from "./facts.ts";
import { renderDocument, sampleImages } from "./render.ts";
import { samplesOf, type Sample } from "./samples.ts";
import { PAGE_SIZES, type Template } from "./schema.ts";

export interface Finding {
  fact: string;
  problem: string;
}

/** Runs in the browser: each drawn fact's size, contrast and whether it is shown whole. */
export function checkDrawnPage(): Finding[] {
  const findings: Finding[] = [];
  const channel = (value: number): number => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const parse = (css: string): [number, number, number, number] => {
    const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i.exec(css);
    if (hex) return [parseInt(hex[1] ?? "0", 16), parseInt(hex[2] ?? "0", 16), parseInt(hex[3] ?? "0", 16), hex[4] ? parseInt(hex[4], 16) / 255 : 1];
    const parts = (/rgba?\(([^)]+)\)/.exec(css)?.[1] ?? "0,0,0,0")
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number);
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
  };
  const luminance = ([r, g, b]: [number, number, number, number]): number => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const over = (top: [number, number, number, number], under: [number, number, number, number]): [number, number, number, number] => [
    top[0] * top[3] + under[0] * (1 - top[3]),
    top[1] * top[3] + under[1] * (1 - top[3]),
    top[2] * top[3] + under[2] * (1 - top[3]),
    1,
  ];
  /** Every colour that may be behind `element`, solid colours over the page, a gradient's every stop. */
  const behind = (element: Element): [number, number, number, number][] => {
    const layers: string[][] = [];
    for (let at: Element | null = element; at; at = at.parentElement) {
      const paint = at.getAttribute("data-paint");
      if (paint) layers.push(JSON.parse(paint) as string[]);
      else {
        const background = getComputedStyle(at).backgroundColor;
        if (parse(background)[3] > 0) layers.push([background]);
      }
      if (layers.at(-1)?.every((one) => parse(one)[3] >= 1)) break;
    }
    let colours: [number, number, number, number][] = [[255, 255, 255, 1]];
    for (const layer of layers.reverse()) colours = layer.flatMap((one) => colours.map((under) => over(parse(one), under)));
    return colours;
  };
  const page = document.getElementById("page")?.getBoundingClientRect();
  for (const element of Array.from(document.querySelectorAll("[data-fact]"))) {
    const fact = element.getAttribute("data-fact") ?? "";
    const text = element.textContent.trim();
    if (text === "") continue;
    const style = getComputedStyle(element);
    const size = parseFloat(style.fontSize);
    const bold = Number(style.fontWeight) >= 700;
    if (size < 8) findings.push({ fact, problem: `is ${String(size)} px: a fact is at least 8 px` });
    const ink = parse(style.color);
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    for (const colour of behind(element)) {
      const a = luminance(over(ink, colour));
      const b = luminance(colour);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < need) {
        findings.push({ fact, problem: `sits on a colour with ${ratio.toFixed(2)}:1 contrast: it needs ${String(need)}:1` });
        break;
      }
    }
    const box = element.getBoundingClientRect();
    if (page && (box.right > page.right + 0.5 || box.left < page.left - 0.5)) findings.push({ fact, problem: "runs off the page" });
    else if (element.scrollWidth > element.clientWidth + 1) findings.push({ fact, problem: "is cut off: it is wider than the space it has" });
  }
  return findings;
}

/** Which facts `sample` has that `kind` must show, and are not drawn. */
function missing(kind: Kind, sample: Sample, drawn: Set<string>, counts: Map<string, number>): string[] {
  const out: string[] = [];
  for (const fact of REQUIRED_FACTS[kind]) {
    const [list = ""] = fact.split(".");
    if (fact.startsWith("slot:")) {
      if (sample.document.slots[fact.slice(5) as "body"] !== undefined && !drawn.has(fact)) out.push(`the ${fact.slice(5)} is not shown`);
    } else if (isList(list)) {
      const items = (sample.document.lists[list] ?? []).filter((item) => item[fact.split(".")[1] ?? ""] !== undefined).length;
      if ((counts.get(fact) ?? 0) < items) out.push(`${fact} is shown for ${String(counts.get(fact) ?? 0)} of ${String(items)} items`);
    } else if (sample.document.facts[fact] !== undefined && !drawn.has(fact)) out.push(`${fact} is not shown`);
  }
  return out;
}

export interface Drawn {
  kind: Kind;
  sample: Sample;
  html: string;
  findings: Finding[];
  png?: Buffer;
}

/** Every kind the template draws, with every sample, drawn and checked; with `screenshots`, each drawn page as a PNG. */
export async function drawAll(template: Template, browser: Browser, screenshots = false): Promise<Drawn[]> {
  const images = await sampleImages();
  const size = PAGE_SIZES[template.page.size];
  const out: Drawn[] = [];
  for (const kind of KINDS) {
    for (const sample of samplesOf(kind)) {
      const html = renderDocument(template, kind, sample.document, images);
      if (!html) continue;
      const loaded = await newPage(browser, size.width, size.height);
      try {
        await loadHtml(loaded, html);
        const findings = await loaded.page.evaluate(checkDrawnPage);
        const facts = await loaded.page.evaluate(() =>
          Array.from(document.querySelectorAll("[data-fact]"))
            .filter((element) => element.textContent.trim() !== "")
            .map((element) => element.getAttribute("data-fact") ?? ""),
        );
        const counts = new Map<string, number>();
        for (const fact of facts) counts.set(fact, (counts.get(fact) ?? 0) + 1);
        for (const problem of missing(kind, sample, new Set(facts), counts)) findings.push({ fact: "", problem });
        out.push({ kind, sample, html, findings, ...(screenshots && { png: await loaded.page.screenshot({ fullPage: true }) }) });
      } finally {
        await loaded.page.close();
      }
    }
  }
  return out;
}

/** The stress findings as validate's failures, by the kind's layout: one for each finding, naming every sample it is found with. */
export function stressFailures(drawn: Drawn[]): Failure[] {
  const found = new Map<string, { kind: Kind; text: string; samples: string[] }>();
  for (const { kind, sample, findings } of drawn) {
    for (const finding of findings) {
      const text = `${finding.fact ? `${finding.fact} ` : ""}${finding.problem}`;
      const key = `${kind}\u0000${text}`;
      const entry = found.get(key) ?? { kind, text, samples: [] };
      if (!entry.samples.includes(`"${sample.name}"`)) entry.samples.push(`"${sample.name}"`);
      found.set(key, entry);
    }
  }
  return [...found.values()].map(({ kind, text, samples }) => ({
    check: "template-stress",
    path: formatPath(["layouts", kind]),
    reason: `with the sample${samples.length > 1 ? "s" : ""} ${samples.join(", ")}: ${text}`,
  }));
}
