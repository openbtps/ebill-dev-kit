// Which template format a template's JSON is in: the template format has a theme, and none of the early formats'
// `kinds` (formats 1 and 2, until they are removed). Said by its shape alone, before any check, so that a push, a draft
// and a screen each send it to the checks and the drawing of its own format.

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Whether `raw` is meant as a template in the template format. */
export const isTemplateFormat = (raw: unknown): boolean => isRecord(raw) && Object.hasOwn(raw, "theme") && !Object.hasOwn(raw, "kinds");
