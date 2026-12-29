// Money here is a whole number of a currency's minor units (cents), never a
// decimal. A version-1 invoice on the wire carries a decimal `value`
// instead, so there are exactly two places a decimal exists: going out, and
// coming in.
//
// Going out, the value is ours: minor / 10^digits, the nearest double.
//
// Coming in, the value is a stranger's number, and any number the SDK's
// schema accepts has to be read (review of 2026-10-13: the first rule here
// took only the exact double we would have sent, so an invoice whose total
// its sender had summed in floating point, 0.1 + 0.2, was dropped while the
// sender was told "delivered"). readStatedAmount says one of two things:
//
//   usable      the value is a whole number of minor units, give or take
//               the tolerance below. That number is the amount.
//   not usable  it has more decimals than the currency has (10.005 USD,
//               100.5 JPY), is negative, or is beyond MAX_AMOUNT_MINOR. It
//               is not turned into an amount: the caller keeps what was
//               stated as text, and `nearestMinor` (never negative, never
//               over the cap) is only what a column that must hold a number
//               is given. Nothing may show or add up `nearestMinor` as if
//               it were the total.
//
// THE TOLERANCE. A value is taken as N minor units when value x 10^digits is
// within the larger of
//
//   - one millionth of a minor unit (MINOR_UNIT_TOLERANCE), and
//   - eight units in the last place of that double (2^-49 of its size)
//
// of N. Why these: a sum of decimal amounts in doubles is off by a few units
// in the last place, which for any amount under ten billion is thousands of
// times less than a millionth of a minor unit (0.1 + 0.2 is off by 4e-15
// cents); above that the last place itself grows, hence the second bound,
// which at the cap is still under a fiftieth of a minor unit. The smallest
// thing a sender can mean by one more decimal is a tenth of a minor unit,
// five times more than the tolerance ever is: an extra digit is never
// rounded away as noise.
//
// MAX_AMOUNT_MINOR keeps going out exact. Up to 10^13 the division and the
// multiplication back are off by far less than half a minor unit; near
// 2^53 they are not. It is 99,999,999,999.99 in a two-digit currency.
import { minorUnitDigits, type Currency } from "./currency.ts";

export const MAX_AMOUNT_MINOR = 9_999_999_999_999;
/** In minor units: see the header. */
export const MINOR_UNIT_TOLERANCE = 1e-6;
const LAST_PLACE_TOLERANCE = 2 ** -49;

export interface Money {
  /** Whole minor units. */
  amount: number;
  currency: Currency;
}

export function isAmountMinor(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_AMOUNT_MINOR;
}

/** The decimal a version-1 invoice carries for this many minor units. */
export function minorToDecimal(amount: number, currency: Currency): number {
  if (!isAmountMinor(amount)) throw new RangeError("minorToDecimal: not a whole, non-negative amount of minor units within the cap");
  return amount / 10 ** minorUnitDigits(currency);
}

export const UNUSABLE_AMOUNT_REASONS = ["too_precise", "negative", "too_large"] as const;
export type UnusableAmountReason = (typeof UNUSABLE_AMOUNT_REASONS)[number];

export type StatedAmount = { usable: true; minor: number } | { usable: false; reason: UnusableAmountReason; nearestMinor: number };

/**
 * A decimal that arrived from outside, read as the header says. Undefined
 * only for what is not a number at all (NaN included): the SDK's schema
 * refuses those before anything gets here.
 */
export function readStatedAmount(value: unknown, currency: Currency): StatedAmount | undefined {
  if (typeof value !== "number" || Number.isNaN(value)) return undefined;
  const scaled = value * 10 ** minorUnitDigits(currency);
  if (scaled === Number.POSITIVE_INFINITY) return { usable: false, reason: "too_large", nearestMinor: MAX_AMOUNT_MINOR };
  if (scaled === Number.NEGATIVE_INFINITY) return { usable: false, reason: "negative", nearestMinor: 0 };
  const nearest = Math.round(scaled);
  const whole = Math.abs(scaled - nearest) <= Math.max(MINOR_UNIT_TOLERANCE, Math.abs(scaled) * LAST_PLACE_TOLERANCE);
  // `nearest === 0 ? 0` turns a negative zero into zero.
  if (whole && nearest >= 0 && nearest <= MAX_AMOUNT_MINOR) return { usable: true, minor: nearest === 0 ? 0 : nearest };
  if (value < 0) return { usable: false, reason: "negative", nearestMinor: 0 };
  if (nearest > MAX_AMOUNT_MINOR) return { usable: false, reason: "too_large", nearestMinor: MAX_AMOUNT_MINOR };
  return { usable: false, reason: "too_precise", nearestMinor: nearest };
}

/**
 * An amount in minor units that arrived from outside, as BTPS 1.1 sends
 * money (an integer of the currency's smallest unit). Undefined only for
 * what is not a number at all. A fraction of a minor unit is "too_precise",
 * as for a decimal with too many digits.
 */
export function readStatedMinor(value: unknown): StatedAmount | undefined {
  if (typeof value !== "number" || Number.isNaN(value)) return undefined;
  if (value < 0) return { usable: false, reason: "negative", nearestMinor: 0 };
  if (value > MAX_AMOUNT_MINOR) return { usable: false, reason: "too_large", nearestMinor: MAX_AMOUNT_MINOR };
  if (!Number.isInteger(value)) return { usable: false, reason: "too_precise", nearestMinor: Math.round(value) };
  // `value === 0 ? 0` turns a negative zero into zero.
  return { usable: true, minor: value === 0 ? 0 : value };
}

/** The minor units of an amount in minor units that arrived from outside, or undefined when it is not usable. */
export function minorFromOutside(value: unknown): number | undefined {
  const read = readStatedMinor(value);
  return read?.usable ? read.minor : undefined;
}

/** The minor units of a decimal that arrived from outside, or undefined when it is not usable as an amount. */
export function decimalToMinor(value: unknown, currency: Currency): number | undefined {
  const read = readStatedAmount(value, currency);
  return read?.usable ? read.minor : undefined;
}
