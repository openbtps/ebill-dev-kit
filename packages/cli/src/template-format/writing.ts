// How a fact's value is written: money with its grouping, decimal mark, prefix and suffix, a date in one of the patterns
// BTPS knows, a percentage. The same rules BTPS's `writtenValue` writes a bound value by, so a format the compiler
// finds in a design is one the receiver writes exactly as the design showed it.
import { isDate, isMoney, isPercent, type Value } from "./facts.ts";

export interface MoneyFormat {
  group: string;
  decimal: string;
  prefix?: string;
  suffix?: string;
}
export type Format = { money: MoneyFormat } | { date: string } | { percent: { decimals: 0 | 1 | 2; decimal: string } };

/** The date patterns BTPS writes, the longest-reading first. */
export const DATE_PATTERNS = [
  "d MMMM yyyy",
  "MMMM d, yyyy",
  "d MMM yyyy",
  "MMM d, yyyy",
  "dd/MM/yyyy",
  "MM/dd/yyyy",
  "dd.MM.yyyy",
  "dd-MM-yyyy",
  "yyyy-MM-dd",
] as const;
const GROUPS = [",", ".", " ", "'", ""];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Currencies written with no minor unit; every other is written with two places. */
const NO_DECIMALS = new Set(["JPY", "KRW", "VND", "CLP", "ISK", "UGX", "XOF", "XAF"]);

const grouped = (digits: string, separator: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);

function writeDate(iso: string, pattern: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  const d = String(date.getUTCDate());
  const dd = d.padStart(2, "0");
  const MM = String(date.getUTCMonth() + 1).padStart(2, "0");
  const month = MONTHS[date.getUTCMonth()] ?? "";
  const yyyy = String(date.getUTCFullYear());
  const written: Record<string, string> = {
    "d MMM yyyy": `${d} ${month.slice(0, 3)} ${yyyy}`,
    "d MMMM yyyy": `${d} ${month} ${yyyy}`,
    "MMM d, yyyy": `${month.slice(0, 3)} ${d}, ${yyyy}`,
    "MMMM d, yyyy": `${month} ${d}, ${yyyy}`,
    "dd/MM/yyyy": `${dd}/${MM}/${yyyy}`,
    "MM/dd/yyyy": `${MM}/${dd}/${yyyy}`,
    "dd.MM.yyyy": `${dd}.${MM}.${yyyy}`,
    "dd-MM-yyyy": `${dd}-${MM}-${yyyy}`,
    "yyyy-MM-dd": `${yyyy}-${MM}-${dd}`,
  };
  return written[pattern] ?? "";
}

/** `value` written by `format`; text as it is. */
export function written(value: Value, format?: Format): string {
  if (isMoney(value)) {
    const { group, decimal, prefix = "", suffix = "" } = format && "money" in format ? format.money : { group: ",", decimal: "." };
    const places = NO_DECIMALS.has(value.currency) ? 0 : 2;
    const digits = String(Math.abs(value.money)).padStart(places + 1, "0");
    const whole = grouped(digits.slice(0, digits.length - places), group);
    const number = places > 0 ? `${whole}${decimal}${digits.slice(-places)}` : whole;
    return `${value.money < 0 ? "-" : ""}${prefix}${number}${suffix}`;
  }
  if (isDate(value)) return writeDate(value.date, format && "date" in format ? format.date : "d MMM yyyy");
  if (isPercent(value)) {
    const { decimals, decimal } = format && "percent" in format ? format.percent : { decimals: 0 as const, decimal: "." };
    return `${(value.percent / 100).toFixed(decimals).replace(".", decimal)}%`;
  }
  return value;
}

/** Every way `value` may be written, with the format that writes it: money by its digits (its prefix is found beside them). */
export function writings(value: Value): { text: string; format?: Format }[] {
  if (isMoney(value)) {
    const out: { text: string; format: Format }[] = [];
    for (const group of GROUPS) for (const decimal of [".", ","]) if (group !== decimal) out.push({ text: "", format: { money: { group, decimal } } });
    return out.map((one) => ({ ...one, text: written(value, one.format) }));
  }
  if (isDate(value)) return DATE_PATTERNS.map((date) => ({ text: written(value, { date }), format: { date } }));
  if (isPercent(value)) {
    const out: { text: string; format: Format }[] = [];
    for (const decimals of [0, 1, 2] as const) for (const decimal of [".", ","]) out.push({ text: "", format: { percent: { decimals, decimal } } });
    return out.map((one) => ({ ...one, text: written(value, one.format) }));
  }
  return value.trim() === "" ? [] : [{ text: value }];
}
