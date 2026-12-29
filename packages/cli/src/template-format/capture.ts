/// <reference lib="dom" />
// What the compiler reads of a design: the page as the browser laid it out. `capturePage` runs inside the browser
// (Playwright sends it as source), so it is self-contained: no imports, no closures, nothing but the DOM. It reads
// every rendered element's box, its computed style (and, through the Typed OM, its sizes and grid tracks as the CSS
// wrote them, `2fr` and `50%` rather than pixels), its text, and for each property the compiler may refuse, the rule
// that set it, so that an error names the developer's own selector.

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CapturedText {
  kind: "text";
  /** As drawn: white space collapsed, a `<br>` as a line break. */
  text: string;
  rect: Rect;
}

export interface CapturedElement {
  kind: "element";
  tag: string;
  /** A selector for the element, from the body down, for messages. */
  selector: string;
  rect: Rect;
  /** Computed (resolved) values, by CSS property name. */
  style: Record<string, string>;
  /** Computed values as the CSS wrote them (Typed OM): sizes, offsets, grid tracks and lines. */
  typed: Record<string, string>;
  /** For properties set to something other than their initial value: the rule that set it ("`.badge` in template.css"). */
  rules: Record<string, string>;
  /** `::before` and `::after` content, when either draws something. */
  generated?: string;
  /** An image's source, resolved; an SVG element's attributes. */
  src?: string;
  attributes?: Record<string, string>;
  children: (CapturedElement | CapturedText)[];
}

/** An `@font-face` rule of the page: the family it names, the weights and style it draws, and its file. */
export interface CapturedFontFace {
  family: string;
  /** `400`, or a range `100 900`. */
  weight: string;
  style: string;
  /** The file's address, as the page resolved it; undefined when the rule names no file by URL. */
  url?: string;
  /** The stylesheet the rule is in, for messages. */
  sheet: string;
}

export interface Capture {
  body: CapturedElement;
  fontFaces: CapturedFontFace[];
  /** The custom properties set on `:root`, by name without `--`, as written. */
  variables: Record<string, string>;
  /** The `:root` custom properties resolved to colours, where they are colours. */
  colours: Record<string, string>;
  width: number;
  height: number;
}

/** The properties read with getComputedStyle. */
export const STYLE_PROPERTIES = [
  "display",
  "width",
  "height",
  "box-sizing",
  "position",
  "visibility",
  "flex-direction",
  "flex-wrap",
  "justify-content",
  "align-items",
  "align-self",
  "justify-self",
  "row-gap",
  "column-gap",
  "flex-grow",
  "order",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-style",
  "border-right-style",
  "border-bottom-style",
  "border-left-style",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
  "background-color",
  "background-image",
  "color",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "font-variant-numeric",
  "line-height",
  "letter-spacing",
  "text-align",
  "text-transform",
  "opacity",
  "transform",
  "transform-origin",
  "-webkit-line-clamp",
  "list-style-type",
  "white-space",
  "box-shadow",
  "text-shadow",
  "filter",
  "backdrop-filter",
  "mix-blend-mode",
  "clip-path",
  "mask-image",
  "float",
  "column-count",
  "writing-mode",
  "text-decoration-line",
  "outline-style",
  "grid-template-areas",
  "break-inside",
  "page-break-inside",
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-opacity",
] as const;

/** The properties read through the Typed OM, as written. */
export const TYPED_PROPERTIES = [
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
  "top",
  "right",
  "bottom",
  "left",
  "grid-template-columns",
  "grid-template-rows",
  "grid-column-start",
  "grid-column-end",
  "grid-row-start",
  "grid-row-end",
  "flex-basis",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
] as const;

/** Each property's initial value, so a rule is looked up only for what was set. */
export const INITIAL: Record<string, string> = {
  "box-shadow": "none",
  "text-shadow": "none",
  filter: "none",
  "backdrop-filter": "none",
  "mix-blend-mode": "normal",
  "clip-path": "none",
  "mask-image": "none",
  float: "none",
  "column-count": "auto",
  "writing-mode": "horizontal-tb",
  "text-decoration-line": "none",
  "outline-style": "none",
  "grid-template-areas": "none",
  transform: "none",
  "text-transform": "none",
  "background-image": "none",
  "list-style-type": "disc",
  order: "0",
  "font-style": "normal",
  "font-family": "",
  position: "static",
  "border-top-style": "none",
  "border-right-style": "none",
  "border-bottom-style": "none",
  "border-left-style": "none",
  "flex-direction": "row",
  "margin-top": "0px",
  "margin-right": "0px",
  "margin-bottom": "0px",
  "margin-left": "0px",
};

/**
 * Runs in the browser: the page as laid out. Arguments are passed in, because the function is sent as source and can
 * reach nothing of the module it is written in.
 */
export function capturePage(args: { style: readonly string[]; typed: readonly string[]; initial: Record<string, string> }): Capture {
  const round = (value: number): number => Math.round(value * 100) / 100;
  const rectOf = (rect: DOMRect): Rect => ({
    x: round(rect.left + window.scrollX),
    y: round(rect.top + window.scrollY),
    width: round(rect.width),
    height: round(rect.height),
  });

  const sheetName = (sheet: CSSStyleSheet): string => {
    if (sheet.href) return sheet.href.split("/").pop() ?? sheet.href;
    return sheet.ownerNode instanceof HTMLStyleElement ? "a <style> element" : "a stylesheet";
  };
  /** Every style rule of the page, in order, @media and @supports opened. */
  const rules: { rule: CSSStyleRule; sheet: string }[] = [];
  const fontFaces: CapturedFontFace[] = [];
  const collect = (list: CSSRuleList, sheet: string): void => {
    for (const rule of Array.from(list)) {
      if (rule instanceof CSSStyleRule) rules.push({ rule, sheet });
      else if (rule instanceof CSSGroupingRule) collect(rule.cssRules, sheet);
      else if (rule instanceof CSSImportRule && rule.styleSheet) {
        try {
          collect(rule.styleSheet.cssRules, sheetName(rule.styleSheet));
        } catch {
          // An imported sheet the page may not read.
        }
      } else if (rule instanceof CSSFontFaceRule) {
        const src = rule.style.getPropertyValue("src");
        const url = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(src)?.[1];
        const base = rule.parentStyleSheet?.href ?? document.baseURI;
        fontFaces.push({
          family: rule.style
            .getPropertyValue("font-family")
            .trim()
            .replace(/^["']|["']$/g, ""),
          weight: rule.style.getPropertyValue("font-weight").trim() || "400",
          style: rule.style.getPropertyValue("font-style").trim() || "normal",
          ...(url === undefined ? {} : { url: new URL(url, base).href }),
          sheet,
        });
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      collect(sheet.cssRules, sheetName(sheet));
    } catch {
      // A sheet the page may not read (another origin): nothing of it can be named.
    }
  }
  /** The last rule that sets `property` (or a shorthand of it) on `element`: the one that won, as near as can be said. */
  const ruleFor = (element: Element, property: string): string | undefined => {
    const inline = (element as HTMLElement).style as CSSStyleDeclaration | undefined;
    if (inline?.getPropertyValue(property)) return "its style attribute";
    const family = property.split("-")[0] ?? property;
    let found: string | undefined;
    for (const { rule, sheet } of rules) {
      let matches: boolean;
      try {
        matches = element.matches(rule.selectorText);
      } catch {
        matches = false;
      }
      if (!matches) continue;
      const sets =
        rule.style.getPropertyValue(property) !== "" ||
        Array.from(rule.style).some((name) => name === property || name.startsWith(`${family}-`) || name === family);
      if (sets) found = `\`${rule.selectorText}\` in ${sheet}`;
    }
    return found;
  };

  const selectorOf = (element: Element): string => {
    const parts: string[] = [];
    let at: Element | null = element;
    while (at && at !== document.body && at !== document.documentElement) {
      if (at.id) {
        parts.unshift(`#${at.id}`);
        break;
      }
      const current: Element = at;
      const tag = current.tagName.toLowerCase();
      const classes = Array.from(current.classList)
        .map((name) => `.${name}`)
        .join("");
      let part = `${tag}${classes}`;
      const parent: Element | null = current.parentElement;
      if (parent) {
        const sameTag = Array.from(parent.children).filter((one) => one.tagName === current.tagName);
        if (sameTag.filter((one) => one.className === current.className).length > 1) part += `:nth-of-type(${String(sameTag.indexOf(current) + 1)})`;
      }
      parts.unshift(part);
      at = parent;
    }
    return parts.length > 0 ? parts.slice(-4).join(" > ") : "body";
  };

  const SVG_ATTRIBUTES = [
    "d",
    "points",
    "x",
    "y",
    "width",
    "height",
    "cx",
    "cy",
    "r",
    "rx",
    "ry",
    "x1",
    "y1",
    "x2",
    "y2",
    "viewBox",
    "transform",
    "preserveAspectRatio",
  ];

  const read = (element: Element, insideSvg: boolean): CapturedElement | undefined => {
    const computed = getComputedStyle(element);
    if (computed.display === "none") return undefined;
    const style: Record<string, string> = {};
    for (const property of args.style) style[property] = computed.getPropertyValue(property);
    const typed: Record<string, string> = {};
    const map = element.computedStyleMap();
    for (const property of args.typed) {
      try {
        typed[property] = String(map.get(property));
      } catch {
        // A property the browser does not read through the Typed OM: the resolved value stands in.
        typed[property] = computed.getPropertyValue(property);
      }
    }
    const set: Record<string, string> = {};
    for (const [property, initial] of Object.entries(args.initial)) {
      const value = style[property] ?? "";
      const inherited = element.parentElement ? getComputedStyle(element.parentElement).getPropertyValue(property) : "";
      const changed = property === "font-family" || property === "text-transform" || property === "font-style" ? value !== inherited : value !== initial;
      if (changed && value !== "") {
        const rule = ruleFor(element, property);
        if (rule) set[property] = rule;
      }
    }
    const before = getComputedStyle(element, "::before").content;
    const after = getComputedStyle(element, "::after").content;
    const generated = [before, after].filter((content) => content !== "none" && content !== "normal" && content !== '""' && content !== "''").join(" ");
    const tag = element.tagName.toLowerCase();
    const out: CapturedElement = {
      kind: "element",
      tag,
      selector: selectorOf(element),
      rect: rectOf(element.getBoundingClientRect()),
      style,
      typed,
      rules: set,
      children: [],
    };
    if (generated) out.generated = generated;
    if (element instanceof HTMLImageElement) out.src = element.currentSrc || element.src;
    const svg = insideSvg || tag === "svg";
    if (svg) {
      const attributes: Record<string, string> = {};
      for (const name of SVG_ATTRIBUTES) {
        const value = element.getAttribute(name);
        if (value !== null) attributes[name] = value;
      }
      out.attributes = attributes;
    }
    const whiteSpace = computed.whiteSpace;
    for (const child of Array.from(element.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const raw = child.textContent ?? "";
        const text = whiteSpace.startsWith("pre") ? raw : raw.replace(/[ \t\n\r\f]+/g, " ");
        if (text.trim() === "" && !whiteSpace.startsWith("pre")) {
          if (text !== "") out.children.push({ kind: "text", text: " ", rect: { x: 0, y: 0, width: 0, height: 0 } });
          continue;
        }
        const range = document.createRange();
        range.selectNodeContents(child);
        out.children.push({ kind: "text", text, rect: rectOf(range.getBoundingClientRect()) });
      } else if (child instanceof Element) {
        if (child.tagName === "BR") {
          out.children.push({ kind: "text", text: "\n", rect: rectOf(child.getBoundingClientRect()) });
          continue;
        }
        if (["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "LINK", "META"].includes(child.tagName)) continue;
        if (getComputedStyle(child).visibility === "hidden") continue;
        const inner = read(child, svg);
        if (inner) out.children.push(inner);
      }
    }
    return out;
  };

  const variables: Record<string, string> = {};
  const colours: Record<string, string> = {};
  const rootStyle = getComputedStyle(document.documentElement);
  const probe = document.createElement("span");
  document.body.appendChild(probe);
  for (const { rule } of rules) {
    if (rule.selectorText !== ":root" && rule.selectorText !== "html") continue;
    for (const name of Array.from(rule.style)) {
      if (!name.startsWith("--")) continue;
      const value = rootStyle.getPropertyValue(name).trim();
      variables[name.slice(2)] = value;
      probe.style.color = "";
      probe.style.color = value;
      if (probe.style.color !== "") colours[name.slice(2)] = getComputedStyle(probe).color;
    }
  }
  probe.remove();

  const body = read(document.body, false);
  if (!body) throw new Error("The page has no body to read.");
  return { body, fontFaces, variables, colours, width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight };
}
