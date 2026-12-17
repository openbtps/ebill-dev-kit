// The parts every template format shares (template.ts), as eBill's own checks have them (kept the same word for word): the words a template may print, its page and logo, how lines
// and totals are styled, where a failure is, and the checks a JSON Schema cannot say (each section once, the sections
// with signed fields shown, text given for a section that shows it, and WCAG AA contrast).
import { z } from "zod";

export const TEMPLATE_FILE = "template.json";
/** The fonts eBill draws documents in: served by eBill itself, so nothing is fetched from anywhere else. */
export const TEMPLATE_FONTS = ["geist", "source-serif-4", "atkinson-hyperlegible-next", "geist-mono"] as const;

export interface TemplateFailure {
  check: string;
  path: string;
  reason: string;
}

const COLOUR = /^#[0-9a-f]{6}$/;

// Characters that make text read differently from how it is stored: direction overrides and isolates, zero-width ones.
const HIDDEN = new Set([0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069, 0xfeff]);

/** Printable text and line breaks, and no angle brackets or hidden characters: words, never markup. */
export function isWords(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if ((code < 0x20 && char !== "\n") || code === 0x7f || char === "<" || char === ">" || HIDDEN.has(code)) return false;
  }
  return true;
}

// A template's words are printed on every sender's documents drawn with it, so they may not say where to pay or who
// to contact: no run of four or more digits (an account, BSB or phone number), no web, email or BTPS address.
const PAYMENT_DETAIL = /\d(?:[\s.-]?\d){3}|https?:|www\.|\S@\S|\S\$\S/i;
const isNotPaymentDetail = (text: string): boolean => !PAYMENT_DETAIL.test(text);

export const words = (min: number, max: number) =>
  z
    .string()
    .min(min, { message: `must be ${String(min)} to ${String(max)} characters` })
    .max(max, { message: `must be ${String(min)} to ${String(max)} characters` })
    .refine(isWords, { message: "must be plain text: no markup, control or hidden characters" })
    .refine(isNotPaymentDetail, { message: "must not hold numbers of four or more digits, or a web, email or BTPS address" });
const colour = z.string().regex(COLOUR, { message: 'must be a colour like "#1a2b3c", in lower case' });

export const pageSchema = z.strictObject({
  font: z.enum(TEMPLATE_FONTS),
  size: z.enum(["small", "normal", "large"]),
  density: z.enum(["compact", "comfortable"]),
  background: colour,
  text: colour,
  muted: colour,
  accent: colour,
});
export const logoSchema = z.strictObject({ position: z.enum(["top-left", "top-center", "top-right", "none"]), size: z.enum(["small", "medium", "large"]) });
export const linesSchema = z.strictObject({ style: z.enum(["plain", "striped", "boxed"]), header: z.enum(["plain", "accent"]) });
export const totalsSchema = z.strictObject({ style: z.enum(["plain", "boxed", "accent"]) });
export const textSchema = z.strictObject({ terms: words(1, 2000).optional(), footer: words(1, 300).optional() }).optional();
export const alignSchema = z.enum(["start", "center", "end"]);

export type TemplatePage = z.infer<typeof pageSchema>;

export function formatPath(path: readonly PropertyKey[]): string {
  let out = "";
  for (const part of path) out += typeof part === "number" ? `[${String(part)}]` : `${out ? "." : ""}${String(part)}`;
  return out ? `${TEMPLATE_FILE}:${out}` : TEMPLATE_FILE;
}

/** The WCAG relative luminance of `hex`. */
function luminance(hex: string): number {
  const channel = (at: number): number => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** The WCAG contrast ratio of two colours. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** What is printed can be read (WCAG AA: 4.5 for text, 3 for the accent). */
export function contrastFailures(page: TemplatePage): TemplateFailure[] {
  const failures: TemplateFailure[] = [];
  for (const [key, least] of [
    ["text", 4.5],
    ["muted", 4.5],
    ["accent", 3],
  ] as const) {
    const ratio = contrast(page[key], page.background);
    if (ratio < least) {
      failures.push({
        check: "contrast",
        path: formatPath(["page", key]),
        reason: `must contrast with background at least ${String(least)}:1; it is ${ratio.toFixed(2)}:1`,
      });
    }
  }
  return failures;
}

/** Every section carrying a signed field is shown, and each once; text a section shows is given. */
export function sectionFailures(
  sections: readonly string[],
  required: readonly string[],
  text: { terms?: string | undefined; footer?: string | undefined } | undefined,
): TemplateFailure[] {
  const failures: TemplateFailure[] = [];
  const seen = new Set<string>();
  sections.forEach((section, index) => {
    if (seen.has(section)) failures.push({ check: "section-once", path: formatPath(["sections", index]), reason: `"${section}" is listed twice` });
    seen.add(section);
  });
  const missing = required.filter((section) => !seen.has(section));
  if (missing.length > 0) {
    failures.push({
      check: "section-required",
      path: formatPath(["sections"]),
      reason: `must show every section with signed fields; missing: ${missing.join(", ")}`,
    });
  }
  for (const section of ["terms", "footer"] as const) {
    if (seen.has(section) && text?.[section] === undefined) {
      failures.push({ check: "section-text", path: formatPath(["text", section]), reason: `is required when sections lists "${section}"` });
    }
  }
  return failures;
}

/** Each item of `list` once. */
export function onceFailures(list: readonly string[], key: string): TemplateFailure[] {
  const seen = new Set<string>();
  const failures: TemplateFailure[] = [];
  list.forEach((item, index) => {
    if (seen.has(item)) failures.push({ check: "item-once", path: formatPath([...key.split("."), index]), reason: `"${item}" is listed twice` });
    seen.add(item);
  });
  return failures;
}
