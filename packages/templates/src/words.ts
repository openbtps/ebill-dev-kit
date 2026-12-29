// What a template may say (Confluence 24248323, section 8.5). A template's words are printed on every document every
// business sends with it, beside facts eBill writes, so they may say nothing a reader could take for a fact: no
// payment or contact details, nothing that looks like an amount or a date, and no status or trust claim. Only eBill
// writes amounts, dates and statuses.
import { LIMITS } from "./limits.ts";

// Characters that make text read differently from how it is stored: direction overrides and isolates, zero-width ones.
const HIDDEN = new Set([0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069, 0xfeff]);

/** Printable characters (and line breaks, where `lines`), no angle brackets, no control or hidden characters. */
export function isPlainWords(text: string, lines = false): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (char === "\n" && lines) continue;
    if (code < 0x20 || (code >= 0x7f && code < 0xa0) || char === "<" || char === ">" || HIDDEN.has(code)) return false;
  }
  return true;
}

// Payment or contact details: a run of four or more digits (an account, BSB or phone number, a year), a web address,
// an email address, or a `$` address (an Ebill address).
const CONTACT = /\d(?:[\s.\-/]?\d){3}|https?:|www\.|\b[a-z0-9-]+\.(?:com|net|org|gov|edu|io|au|nz|uk|co)\b|\S@\S|\S\$\S/iu;

// An amount: a currency sign or a percent sign beside a number, or a number with decimal places; and a currency's
// code beside a number (amountByCode).
const CURRENCY_SIGN = "$€£¥₹₩₦₱₫₪฿₺₽¢₴₵₡₲₭₮₸₼₾";
const AMOUNT = new RegExp([`[${CURRENCY_SIGN}]\\s?\\d`, `\\d\\s?[${CURRENCY_SIGN}]`, "\\d\\s?%", "\\d[.,]\\d"].join("|"), "u");
const CODE_BESIDE_NUMBER = /\b([A-Z]{3})\s?\d|\d\s?([A-Z]{3})\b/gu;
let currencies: Set<string> | undefined;

/** Whether `text` has an ISO 4217 currency code, in capitals as codes are written, beside a number ("AUD 40", "40 EUR"). */
function amountByCode(text: string): boolean {
  currencies ??= new Set(Intl.supportedValuesOf("currency"));
  const known = currencies;
  return [...text.matchAll(CODE_BESIDE_NUMBER)].some((match) => known.has(match[1] ?? match[2] ?? ""));
}

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
// A date or a time: digits split by / . or -, a month's name beside a number, a time of day.
const DATE = new RegExp(
  [`\\d{1,4}\\s?[/.\\-]\\s?\\d{1,2}`, `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\b`, `\\b(?:${MONTHS})\\.?\\s+\\d{1,4}`, "\\d{1,2}:\\d{2}"].join("|"),
  "iu",
);

// Status and trust claims, and their obvious forms. Whole words only, in any case: "Signature" and "Payment" are words
// a template may say; "Signed" and "Paid" are not.
const CLAIMS = [
  "paid",
  "unpaid",
  "prepaid",
  "overdue",
  "due now",
  "copy",
  "copies",
  "copied",
  "draft",
  "drafts",
  "void",
  "voided",
  "cancel",
  "cancels",
  "cancelled",
  "canceled",
  "cancellation",
  "refund",
  "refunds",
  "refunded",
  "signed",
  "unsigned",
  "countersigned",
  "verified",
  "unverified",
  "verify",
  "verification",
  "certified",
  "certify",
  "certification",
  "authentic",
  "authenticated",
  "authenticity",
  "encrypted",
  "encryption",
  "encrypt",
  "secure",
  "secured",
  "securely",
  "delivered",
  "undelivered",
  "btps",
];
const CLAIM = new RegExp(`(?<![\\p{L}\\p{N}])(?:${CLAIMS.map((word) => word.replace(" ", "\\s+")).join("|")})(?![\\p{L}\\p{N}])`, "iu");

// The placeholders eBill fills; any other brace is refused.
const PLACEHOLDER = /\{(page|pages|n)\}/g;

/** How long a piece of words may be, by its key: `terms…`, `footer…`, or a label. */
export function wordsLimitOf(key: string): number {
  if (key.startsWith("terms")) return LIMITS.terms;
  if (key.startsWith("footer")) return LIMITS.footer;
  return LIMITS.label;
}

/** What is wrong with `text` as a template's words, in the developer's terms; none when it may be printed. */
export function wordsProblems(text: string, limit: number = LIMITS.label): string[] {
  const problems: string[] = [];
  const multiline = limit > LIMITS.label;
  if (text.trim() === "") problems.push("must not be empty");
  if (Array.from(text).length > limit) problems.push(`must be at most ${String(limit)} characters`);
  if (!isPlainWords(text, multiline)) problems.push("must be plain words: no markup, control or hidden characters" + (multiline ? "" : ", no line breaks"));
  if (text.split("\n").some((line) => Array.from(line).length > LIMITS.wordPiece))
    problems.push(`each line must be at most ${String(LIMITS.wordPiece)} characters`);
  const words = text.replace(PLACEHOLDER, "");
  if (/[{}]/.test(words)) problems.push("may hold only the placeholders {page}, {pages} and {n}");
  if (CONTACT.test(words)) problems.push("must not hold payment or contact details: no run of 4 or more digits, no web, email or $ address");
  if (AMOUNT.test(words) || amountByCode(words)) problems.push("must not look like an amount: only eBill writes amounts");
  if (DATE.test(words)) problems.push("must not look like a date or a time: only eBill writes dates");
  const claim = CLAIM.exec(words);
  if (claim) problems.push(`must not claim a status or trust ("${claim[0]}"): only eBill says what a document's status is`);
  return problems;
}

/** The placeholders `text` uses. */
export function placeholdersOf(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1] ?? "");
}
