// The real browser the compiler reads a design in, on the developer's own machine. Playwright's `playwright-core`:
// it downloads no browser when installed, drives Chromium (Playwright's own, once `npx playwright-core install
// chromium` has fetched it) or the Google Chrome or Microsoft Edge already installed, and is one dependency with none of
// its own. The design is served from its own folder on 127.0.0.1 (a page from file:// may not read its own stylesheets'
// rules, which name the developer's selectors in errors). The page may load only that folder's files and data URLs:
// every other request is refused and reported, so a design never depends on anything fetched from a third party.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, sep } from "node:path";
import type { Browser, Page } from "playwright-core";
import { INITIAL, STYLE_PROPERTIES, TYPED_PROPERTIES, capturePage, type Capture } from "./capture.ts";
import { CATALOGUE, fontFaceCss } from "./fonts.ts";

export class NoBrowserError extends Error {
  override readonly name = "NoBrowserError";
  constructor() {
    super(
      "No browser to read the design in. Install Google Chrome, or run `npx playwright-core install chromium` once, then try again. " +
        "(EBILL_BROWSER may name a Chromium-based browser's executable.)",
    );
  }
}

/** Opens a headless browser: EBILL_BROWSER's, Playwright's Chromium, then Chrome, then Edge. */
export async function openBrowser(env: Record<string, string | undefined> = process.env): Promise<Browser> {
  const { chromium } = await import("playwright-core");
  const attempts: (() => Promise<Browser>)[] = [
    ...(env.EBILL_BROWSER ? [() => chromium.launch({ executablePath: env.EBILL_BROWSER })] : []),
    () => chromium.launch(),
    () => chromium.launch({ channel: "chrome" }),
    () => chromium.launch({ channel: "msedge" }),
  ];
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch {
      // The next one.
    }
  }
  throw new NoBrowserError();
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

export interface Served {
  /** The folder's address, ending in /. */
  url: string;
  close: () => Promise<void>;
}

/** Serves `dir`'s files, and nothing outside it, on 127.0.0.1 at a free port. */
export async function serveFolder(dir: string): Promise<Served> {
  const root = normalize(dir);
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
    const file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) {
      response.writeHead(403).end();
      return;
    }
    readFile(file).then(
      (body) => {
        response.writeHead(200, { "content-type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" }).end(body);
      },
      () => {
        response.writeHead(404).end();
      },
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${String(port)}/`,
    close: () =>
      new Promise<void>((resolve) =>
        server.close(() => {
          resolve();
        }),
      ),
  };
}

export interface Loaded {
  page: Page;
  /** What the page asked the network for and was refused. */
  refused: string[];
}

/** A page `width` wide, refusing every request that is not to `origin` (the design's folder) or a data URL. */
export async function newPage(browser: Browser, width: number, height: number, origin?: string, deviceScaleFactor = 1): Promise<Loaded> {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
  const refused: string[] = [];
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    if ((origin !== undefined && url.startsWith(origin)) || url.startsWith("data:") || url.startsWith("about:")) await route.continue();
    else {
      refused.push(url);
      await route.abort();
    }
  });
  return { page, refused };
}

/** Adds the catalogue's faces to the page and waits until each is loaded, so text is laid out in them. */
async function withFonts(page: Page): Promise<void> {
  await page.addStyleTag({ content: await fontFaceCss() });
  const names = CATALOGUE.map((family) => family.css);
  await page.evaluate(async (families) => {
    await Promise.all(families.flatMap((family) => ["400", "700"].map((weight) => document.fonts.load(`${weight} 16px "${family}"`))));
    await document.fonts.ready;
  }, names);
}

/** Loads `url` (an HTML file of the developer's, as served) and waits for its fonts. */
export async function loadDesign(loaded: Loaded, url: string, extraCss?: string): Promise<void> {
  await loaded.page.goto(url, { waitUntil: "load" });
  await withFonts(loaded.page);
  if (extraCss) await loaded.page.addStyleTag({ content: extraCss });
}

/** Loads `html` as the page's content (the interim renderer's), with the catalogue's fonts. */
export async function loadHtml(loaded: Loaded, html: string): Promise<void> {
  await loaded.page.setContent(html, { waitUntil: "load" });
  await withFonts(loaded.page);
}

/** The loaded page as laid out. */
export async function capture(page: Page): Promise<Capture> {
  return page.evaluate(capturePage, { style: [...STYLE_PROPERTIES], typed: [...TYPED_PROPERTIES], initial: INITIAL });
}
