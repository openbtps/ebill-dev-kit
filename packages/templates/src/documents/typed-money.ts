// EBA-222: an invoice's money, as typed into a form and as drawn: the web's Compose and eBill's app read typed money
// with this one copy (devices C3; moved from web/src/features/documents/invoice/money.ts, which re-exports it).
//
// MONEY IS NEVER A FLOAT. A price is read digit by digit into whole minor
// units; a quantity times a price is multiplied as integers and rounded
// half up once. Nothing here divides a decimal.
import { isCurrency, minorUnitDigits } from "./currency.ts";
import { MAX_AMOUNT_MINOR } from "./money.ts";

// [code, name, symbol]: the design's list, in its order. Each is one of the SDK's currencies.
export const CURRENCIES: readonly (readonly [string, string, string])[] = [
  ["AUD", "Australian dollar", "A$"],
  ["NZD", "New Zealand dollar", "NZ$"],
  ["USD", "US dollar", "US$"],
  ["GBP", "British pound", "£"],
  ["EUR", "Euro", "€"],
  ["CAD", "Canadian dollar", "C$"],
  ["SGD", "Singapore dollar", "S$"],
  ["HKD", "Hong Kong dollar", "HK$"],
  ["JPY", "Japanese yen", "¥"],
  ["CNY", "Chinese yuan", "CN¥"],
  ["INR", "Indian rupee", "₹"],
  ["CHF", "Swiss franc", "CHF "],
  ["SEK", "Swedish krona", "SEK "],
  ["NOK", "Norwegian krone", "NOK "],
  ["DKK", "Danish krone", "DKK "],
  ["ZAR", "South African rand", "R"],
  ["MYR", "Malaysian ringgit", "RM"],
  ["PHP", "Philippine peso", "₱"],
  ["IDR", "Indonesian rupiah", "Rp"],
  ["THB", "Thai baht", "฿"],
  ["FJD", "Fijian dollar", "FJ$"],
  ["KRW", "South Korean won", "₩"],
  ["MXN", "Mexican peso", "MX$"],
  ["BRL", "Brazilian real", "R$"],
  ["AED", "UAE dirham", "AED "],
];

// -- numbers, as digits -------------------------------------------------------------------

const NUM = /^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/;

/** `units / 10^scale`, exactly what was typed. */
export interface Decimal {
  units: bigint;
  scale: number;
  whole: string;
  fraction: string;
}

export function decimal(text: string): Decimal | null {
  const typed = text.trim();
  if (!NUM.test(typed)) return null;
  const [wholeTyped = "", fractionTyped = ""] = typed.replace(/,/g, "").split(".");
  const whole = wholeTyped.replace(/^0+(?=\d)/, "");
  const fraction = fractionTyped.replace(/0+$/, "");
  return { units: BigInt(whole + fraction), scale: fraction.length, whole, fraction };
}

const TEN = BigInt(10);
const TWO = BigInt(2);
export const ZERO = BigInt(0);
export const pow10 = (n: number): bigint => TEN ** BigInt(n);
/** n / d, to the nearest whole, halves up. Neither is negative. */
export const roundHalfUp = (n: bigint, d: bigint): bigint => (TWO * n + d) / (TWO * d);

export const digitsOf = (currency: string): number => (isCurrency(currency) ? minorUnitDigits(currency) : 2);

/** A typed price as whole minor units; or why not: not a number, finer than the currency's smallest unit, or too large. */
export function priceMinor(text: string, currency: string): number | "not-a-number" | "too-fine" | "too-large" {
  const typed = decimal(text);
  if (!typed) return "not-a-number";
  const digits = digitsOf(currency);
  if (typed.scale > digits) return "too-fine";
  const minor = typed.units * pow10(digits - typed.scale);
  return minor > BigInt(MAX_AMOUNT_MINOR) ? "too-large" : Number(minor);
}

/** What is wrong with an amount typed in `currency`, said of `what` ("the price for item 1"). Null when it is a figure. */
export function amountProblem(text: string, currency: string, what: string): string | null {
  const price = priceMinor(text, currency);
  const digits = digitsOf(currency);
  if (!text.trim()) return `Enter ${what}`;
  if (price === "not-a-number") return `Enter ${what} in numbers`;
  if (price === "too-fine")
    return digits === 0
      ? `Enter ${what} as a whole number. ${currency} has no smaller unit`
      : `Enter ${what} with no more than ${String(digits)} digits after the point`;
  if (price === "too-large") return `${what.charAt(0).toUpperCase()}${what.slice(1)} is too large`;
  return null;
}

/** A quantity as the api takes one ("1", "2.5"): up to nine digits, and up to six after the point. */
export function quantityText(text: string): string | null {
  const typed = decimal(text);
  if (!typed || typed.whole.length > 9 || typed.scale > 6) return null;
  return typed.fraction ? `${typed.whole}.${typed.fraction}` : typed.whole;
}

const RATE = /^\d{1,3}(\.\d{1,4})?$/;
/** A tax rate from 0 to 100, as typed, or null. */
export function rateOf(text: string): Decimal | null {
  const typed = text.trim();
  if (!RATE.test(typed)) return null;
  const rate = decimal(typed);
  return rate && rate.units <= BigInt(100) * pow10(rate.scale) ? rate : null;
}

export const symbolOf = (code: string): string => CURRENCIES.find((currency) => currency[0] === code)?.[2] ?? `${code} `;

/** "450.00": minor units as a plain decimal, for a field. */
export function plainAmount(minor: number, currency: string): string {
  const digits = digitsOf(currency);
  const text = String(minor).padStart(digits + 1, "0");
  return digits ? `${text.slice(0, -digits)}.${text.slice(-digits)}` : text;
}

/**
 * "A$1,250.00": money as the design writes it, symbol first; "-A$100.00" for an amount taken off (a discount line), its
 * sign before the symbol as BTPS writes a negative amount. "—" where there is no figure.
 */
export function money(minor: number | null | undefined, currency: string): string {
  if (minor === null || minor === undefined || !Number.isSafeInteger(minor)) return "—";
  const [whole = "", fraction] = plainAmount(Math.abs(minor), currency).split(".");
  return `${minor < 0 ? "-" : ""}${symbolOf(currency)}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${fraction ? `.${fraction}` : ""}`;
}
