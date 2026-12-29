// The taxes an invoice's lines may carry, and their words: the web's Compose and eBill's app read them with this one
// copy (devices C4; moved from web/src/features/documents/invoice/invoice-form.ts, which re-exports it). A line's tax
// code is "<tax>:<rate>", for example "au-gst:10", or "none".
import { rateOf } from "./typed-money.ts";

export interface Tax {
  readonly id: string;
  readonly label: string;
  readonly name?: string;
  readonly rate?: string;
}

export const NO_TAX = "none";
const NO_TAX_CHOICE: Tax = { id: NO_TAX, label: "No tax" };
export const TAXES: readonly Tax[] = [
  NO_TAX_CHOICE,
  { id: "au-gst", label: "Australia: GST", name: "GST", rate: "10" },
  { id: "nz-gst", label: "New Zealand: GST", name: "GST", rate: "15" },
  { id: "sg-gst", label: "Singapore: GST", name: "GST", rate: "9" },
  { id: "ca-gst", label: "Canada: GST", name: "GST", rate: "5" },
  { id: "gb-vat", label: "United Kingdom: VAT", name: "VAT", rate: "20" },
  { id: "ie-vat", label: "Ireland: VAT", name: "VAT", rate: "23" },
  { id: "de-vat", label: "Germany: VAT", name: "VAT", rate: "19" },
  { id: "fr-vat", label: "France: VAT", name: "VAT", rate: "20" },
  { id: "us-sales", label: "United States: sales tax", name: "Sales tax", rate: "" },
];
export const taxOf = (id: string): Tax => TAXES.find((tax) => tax.id === id) ?? NO_TAX_CHOICE;

/** "au-gst:10" as it was chosen. Null for a code eBill did not write. */
export function taxChoiceOf(category: string): { tax: string; rate: string } | null {
  if (category === NO_TAX) return { tax: NO_TAX, rate: "" };
  const cut = category.indexOf(":");
  const tax = TAXES.find((known) => known.id !== NO_TAX && known.id === category.slice(0, cut));
  const rate = category.slice(cut + 1);
  return cut > 0 && tax && rateOf(rate) ? { tax: tax.id, rate } : null;
}

/** "GST 10%" for a code eBill wrote; the code itself, as given, for any other. */
export function taxWords(category: string): string {
  const choice = taxChoiceOf(category);
  if (!choice) return category;
  return choice.tax === NO_TAX ? "No tax" : `${taxOf(choice.tax).name ?? ""} ${choice.rate}%`;
}
