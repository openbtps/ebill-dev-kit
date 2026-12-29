// An app's settings as blocks: `[[settings.sections]]`, each a list of `components`. eBillAddress draws every one in its
// own design and never any HTML, so everything a component says is plain text. Every component names a `type`, and a type
// eBillAddress does not draw is refused with the types it does, so a later block is an addition, never a new contract.
// The same rules, names, paths and words as eBill's own (openbtps/ebill-sass, packages/domain/marketplace/src:
// setting-values.ts, settings-components.ts, settings-checks.ts), so a developer is told the same thing by
// `ebill app validate` and by a push.
import { z } from "zod";
import { count, fail, https, httpsProblem, text } from "./rules.ts";

// What a value may be, for a default here and for a save in eBill alike.
/** The longest text a `text` input takes, and its own `max_length` when it has none. */
export const TEXT_LENGTH = 200;
/** The longest text a `textarea` takes, and its own `max_length` when it has none. */
export const TEXTAREA_LENGTH = 2000;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LINE_BREAK = /[\r\n\u2028\u2029]/;

/** What a value is held to: the input's type and the options it declares. */
export interface ValueRules {
  type: string;
  min?: number | string | undefined;
  max?: number | string | undefined;
  step?: number | undefined;
  max_length?: number | undefined;
  options?: readonly { value: string }[] | undefined;
}

/** A real day written YYYY-MM-DD (2027-02-30 is not one). */
export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
}

/** How many decimal places a number is written with (1e-7 and smaller count as too many for any step). */
export function decimalsOf(value: number): number {
  const written = String(value);
  if (written.includes("e-")) return Number.POSITIVE_INFINITY;
  return written.split(".")[1]?.length ?? 0;
}

function numberProblem(rules: ValueRules, value: unknown): string | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return "must be a number";
  if (typeof rules.min === "number" && value < rules.min) return `must be at least ${String(rules.min)}`;
  if (typeof rules.max === "number" && value > rules.max) return `must be at most ${String(rules.max)}`;
  // Whole numbers, unless the step has decimals: then as many places as the step has.
  const places = rules.step === undefined ? 0 : decimalsOf(rules.step);
  if (decimalsOf(value) > places) return places === 0 ? "must be a whole number" : `must have at most ${String(places)} decimal places`;
  return undefined;
}

function textProblem(value: unknown, longest: number, oneLine: boolean): string | undefined {
  if (typeof value !== "string") return "must be text";
  if (oneLine && LINE_BREAK.test(value)) return "must be one line";
  return value.length > longest ? `must be at most ${String(longest)} characters` : undefined;
}

function dateProblem(rules: ValueRules, value: unknown): string | undefined {
  if (!isDate(value)) return 'must be a date written "YYYY-MM-DD"';
  if (typeof rules.min === "string" && value < rules.min) return `must be on or after ${rules.min}`;
  if (typeof rules.max === "string" && value > rules.max) return `must be on or before ${rules.max}`;
  return undefined;
}

/** What is wrong with a value for its input's type, by type. A button holds no value. */
const PROBLEM: Readonly<Record<string, (rules: ValueRules, value: unknown) => string | undefined>> = {
  text: (rules, value) => textProblem(value, rules.max_length ?? TEXT_LENGTH, true),
  textarea: (rules, value) => textProblem(value, rules.max_length ?? TEXTAREA_LENGTH, false),
  number: numberProblem,
  switch: (_rules, value) => (typeof value === "boolean" ? undefined : "must be on or off"),
  checkbox: (_rules, value) => (typeof value === "boolean" ? undefined : "must be ticked or not"),
  select: (rules, value) => (typeof value === "string" && rules.options?.some((option) => option.value === value) ? undefined : "must be one of the choices"),
  date: dateProblem,
  email: (_rules, value) => (typeof value === "string" && EMAIL.test(value) && value.length <= 320 ? undefined : "must be an email address"),
  url: (_rules, value) => (typeof value === "string" ? httpsProblem(value) : "must be a full URL starting with https://"),
};

/** What is wrong with `value` for an input of these rules; undefined when it is right. */
export function valueProblem(rules: ValueRules, value: unknown): string | undefined {
  const problem = Object.hasOwn(PROBLEM, rules.type) ? PROBLEM[rules.type] : undefined;
  return problem ? problem(rules, value) : "is not a setting that holds a value";
}

// The components and their options.
export const COMPONENT_TYPES = ["text", "textarea", "number", "switch", "checkbox", "select", "date", "email", "url", "button"] as const;
export type ComponentType = (typeof COMPONENT_TYPES)[number];

/** A type an earlier contract had, refused with what it is now called. */
const RENAMED_TYPES: Readonly<Record<string, string>> = { boolean: "switch" };

/** How many sections an app may have, how many components each, and how many in all. */
export const SETTINGS_LIMITS = { sections: 10, perSection: 25, total: 80 } as const;

const SETTING_KEY = /^[a-z][a-z0-9_]{0,39}$/;

const key = z.string().superRefine((value, ctx) => {
  if (!SETTING_KEY.test(value)) fail(ctx, "settings-key-format", "must start with a lowercase letter and use only a-z, 0-9 and _, up to 40 characters");
});

const whole = (min: number, max: number) =>
  z.number().superRefine((value, ctx) => {
    if (!Number.isInteger(value) || value < min || value > max) fail(ctx, "settings-options", `must be a whole number from ${String(min)} to ${String(max)}`);
  });

const step = z.number().superRefine((value, ctx) => {
  if (!Number.isFinite(value) || value <= 0 || decimalsOf(value) > 6) fail(ctx, "settings-options", "must be a number above 0, with at most 6 decimal places");
});

const day = z.string().superRefine((value, ctx) => {
  if (!isDate(value)) fail(ctx, "settings-options", 'must be a date written as a quoted string, "YYYY-MM-DD"');
});

/** A key the developer wrote in an earlier contract, refused with what to write now. */
const renamed = (to: string) =>
  z
    .unknown()
    .superRefine((_value, ctx) => {
      fail(ctx, "settings-renamed", `was renamed to "${to}": rename it`);
    })
    .optional();

const optionSchema = z.strictObject({ value: z.string().min(1), label: text(1, 60) });
const scalar = z.union([z.string(), z.number(), z.boolean()]);

// What every input has: the key the app reads its value by, a label, and optionally help and a default.
const input = { key, label: text(1, 60), help: text(0, 200).optional(), default: scalar.optional() };
const required = { required: z.boolean().optional() };

const componentSchemas = [
  z.strictObject({ type: z.literal("text"), ...input, ...required, max_length: whole(1, 200).optional(), placeholder: text(0, 60).optional() }),
  z.strictObject({ type: z.literal("textarea"), ...input, ...required, max_length: whole(1, 2000).optional(), rows: whole(3, 8).optional() }),
  z.strictObject({ type: z.literal("number"), ...input, ...required, min: z.number().optional(), max: z.number().optional(), step: step.optional() }),
  // A switch is always on or off: nothing to require.
  z.strictObject({ type: z.literal("switch"), ...input }),
  // A single tick ("I agree"); required, it must be ticked.
  z.strictObject({ type: z.literal("checkbox"), ...input, ...required }),
  z.strictObject({ type: z.literal("select"), ...input, ...required, options: count(optionSchema, 2, 50) }),
  z.strictObject({ type: z.literal("date"), ...input, ...required, min: day.optional(), max: day.optional() }),
  z.strictObject({ type: z.literal("email"), ...input, ...required }),
  z.strictObject({ type: z.literal("url"), ...input, ...required }),
  // Display only: stores nothing, so it has no key. Its url is on the app's own domain (settings-checks.ts).
  z.strictObject({ type: z.literal("button"), label: text(1, 40), url: https, style: z.enum(["primary", "secondary"]).optional() }),
] as const;

type Parsed = z.infer<(typeof componentSchemas)[number]>;

function rangeProblems(component: Parsed, ctx: z.RefinementCtx): void {
  if (component.type !== "number" && component.type !== "date") return;
  const { min, max } = component;
  if (min !== undefined && max !== undefined && min > max) fail(ctx, "settings-options", "min must not be greater than max", ["min"]);
}

function componentProblems(component: Parsed, ctx: z.RefinementCtx): void {
  if (component.type === "button") return;
  rangeProblems(component, ctx);
  if (component.type === "select") {
    component.options.forEach((option, index, all) => {
      if (all.findIndex((other) => other.value === option.value) !== index) {
        fail(ctx, "settings-options", `option value "${option.value}" is listed more than once`, ["options", index, "value"]);
      }
    });
  }
  if (component.default !== undefined) {
    const problem = valueProblem(component, component.default);
    if (problem) fail(ctx, "settings-default", problem, ["default"]);
  }
}

export const componentSchema = z.discriminatedUnion("type", componentSchemas).superRefine(componentProblems);

const sectionSchema = z.strictObject({
  key,
  title: text(1, 60),
  description: text(0, 200).optional(),
  components: count(componentSchema, 1, SETTINGS_LIMITS.perSection),
  fields: renamed("components"),
});

export const settingsSchema = z.strictObject({ sections: count(sectionSchema, 0, SETTINGS_LIMITS.sections) });

/** Why a component's `type` is refused: renamed, or not a type eBill draws. */
export function componentTypeReason(type: unknown): string {
  if (typeof type === "string" && Object.hasOwn(RENAMED_TYPES, type)) return `"${type}" was renamed to "${RENAMED_TYPES[type] ?? ""}"`;
  const known = COMPONENT_TYPES.join(", ");
  return typeof type === "string" ? `"${type}" is not a component type. Known types: ${known}` : `is required: one of ${known}`;
}

// The rules that span sections, run on the raw file.
export interface SettingsFailure {
  check: string;
  path: (string | number)[];
  reason: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? (value as unknown[]) : []);
const field = (value: unknown, name: string): unknown => (isRecord(value) ? value[name] : undefined);
const shown = (path: readonly (string | number)[]): string => path.map((part) => (typeof part === "number" ? `[${String(part)}]` : `.${part}`)).join("");

/** Each key once: a repeat names where it was first. */
function once(): (value: unknown, path: (string | number)[]) => SettingsFailure[] {
  const seen = new Map<string, string>();
  return (value, path) => {
    if (typeof value !== "string") return [];
    const first = seen.get(value);
    if (first !== undefined) return [{ check: "settings-key-unique", path, reason: `"${value}" is already used at settings${first}` }];
    seen.set(value, shown(path.slice(1)));
    return [];
  };
}

/** The hosts of the app's own redirect URLs: the only ones a button may open. */
function ownHosts(raw: unknown): Set<string> {
  const hosts = new Set<string>();
  for (const url of list(field(field(raw, "auth"), "redirect_urls"))) if (typeof url === "string" && URL.canParse(url)) hosts.add(new URL(url).host);
  return hosts;
}

function buttonFailure(component: unknown, path: (string | number)[], hosts: ReadonlySet<string>): SettingsFailure[] {
  const url = field(component, "url");
  if (field(component, "type") !== "button" || typeof url !== "string" || !URL.canParse(url) || hosts.has(new URL(url).host)) return [];
  const own = hosts.size > 0 ? ` (${[...hosts].join(", ")})` : "";
  return [{ check: "settings-button-host", path: [...path, "url"], reason: `must be on your app's own domain: the host of one of [auth] redirect_urls${own}` }];
}

/** Every rule that spans sections, with each failure's path from the file's root. */
export function settingsFailures(raw: unknown): SettingsFailure[] {
  const sections = list(field(field(raw, "settings"), "sections"));
  const failures: SettingsFailure[] = [];
  const sectionKey = once();
  const inputKey = once();
  const hosts = ownHosts(raw);
  let total = 0;
  sections.forEach((section, s) => {
    const at: (string | number)[] = ["settings", "sections", s];
    failures.push(...sectionKey(field(section, "key"), [...at, "key"]));
    list(field(section, "components")).forEach((component, c) => {
      total += 1;
      const path = [...at, "components", c];
      if (field(component, "type") !== "button") failures.push(...inputKey(field(component, "key"), [...path, "key"]));
      failures.push(...buttonFailure(component, path, hosts));
    });
  });
  if (total > SETTINGS_LIMITS.total) {
    failures.push({ check: "count", path: ["settings", "sections"], reason: `must have at most ${String(SETTINGS_LIMITS.total)} components in all` });
  }
  return failures;
}
