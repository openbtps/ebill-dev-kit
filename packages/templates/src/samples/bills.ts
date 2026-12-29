// Invoices and receipts: the full sample (every optional field), a variant with line discounts and one with a
// whole-invoice discount, the "missing optional" variants, and the stress documents (60 lines, the longest names,
// the longest amount, Latin Extended text).
import type { BTPInvoiceDoc, BTPReceiptDoc } from "@btps/sdk/server";
import { linesOf, manyLines, type LineSpec, type WholeDiscount } from "./lines.ts";
import { SAMPLE_LOGO } from "./marks.ts";
import { issuerOf, LATIN_RECIPIENT, LATIN_SENDER, LONG_RECIPIENT, LONG_SENDER, RECIPIENT, SENDER, type Party } from "./parties.ts";
import type { Sample } from "./types.ts";
import { without } from "./without.ts";

const DISCOVERY: LineSpec = { description: "Brand identity: discovery workshop and research", quantity: 1, unitPrice: 240_000, taxRate: 1000 };
const LOGO_DESIGN: LineSpec = { description: "Logo design, three directions and refinement", quantity: 1, unitPrice: 385_000, taxRate: 1000 };
const STATIONERY: LineSpec = { description: "Stationery set: letterhead, cards, invoice", quantity: 3, unitPrice: 45_000, taxRate: 1000 };
const PRINTING: LineSpec = { description: "Printing (GST-free export order)", quantity: 250, unitPrice: 180, taxRate: 0 };

const LINES: LineSpec[] = [DISCOVERY, LOGO_DESIGN, STATIONERY, PRINTING];
const LINE_DISCOUNTS: LineSpec[] = [{ ...DISCOVERY, discount: { percent: 1000 } }, LOGO_DESIGN, { ...STATIONERY, discount: { amount: 15_000 } }, PRINTING];

const NOTES = {
  format: "markdown",
  content:
    "Thank you for choosing **Harbour & Vine**. Please quote the invoice number with your payment.\n\n- Payment by bank transfer\n- *Questions?* Reply to this invoice",
} as const;

interface BillParts {
  lines?: readonly LineSpec[];
  wholeDiscount?: WholeDiscount;
  from?: Party;
  to?: Party;
  currency?: BTPInvoiceDoc["totalAmount"]["currency"];
}

/** An invoice with every optional field, from `parts`. */
function fullInvoice(parts: BillParts = {}): BTPInvoiceDoc {
  const lines = linesOf(parts.lines ?? LINES, parts.currency ?? "AUD", parts.wholeDiscount);
  return {
    type: "invoice",
    title: "Tax invoice",
    id: "HV-2026-0412",
    issuedAt: "2026-12-01T00:00:00.000Z",
    dueAt: "2026-12-31T00:00:00.000Z",
    totalAmount: lines.total,
    subtotalAmount: lines.subtotal,
    taxAmount: lines.tax,
    lineItems: lines.lineItems,
    issuer: issuerOf(parts.from ?? SENDER),
    recipient: { name: (parts.to ?? RECIPIENT).name },
    paymentLink: { linkText: "Pay this invoice", url: "https://pay.example.com/hv-2026-0412" },
    description: NOTES,
    ...(lines.discount ? { discount: lines.discount } : {}),
  };
}

/** A receipt from an invoice: what asked for payment taken out, and how it was paid. */
function receiptOf(invoice: BTPInvoiceDoc): BTPReceiptDoc {
  return {
    ...without(invoice, "dueAt", "paymentLink"),
    type: "receipt",
    title: "Receipt",
    id: invoice.id.replace("HV-", "HV-R-"),
    payment: { amount: invoice.totalAmount, paidAt: "2026-12-12T03:30:00.000Z", method: "bank_transfer", reference: "WBC 7781 0042" },
  };
}

interface Who {
  from?: Party;
  to?: Party;
  logo?: boolean;
}

function sample<K extends "invoice" | "receipt">(
  kind: K,
  name: string,
  variant: Sample["variant"],
  title: string,
  document: Sample<K>["document"],
  { from = SENDER, to = RECIPIENT, logo = true }: Who = {},
): Sample<K> {
  return {
    id: `${kind}/${name}`,
    kind,
    variant,
    title,
    document,
    sender: { ebillAddress: from.ebillAddress },
    recipient: { ebillAddress: to.ebillAddress, email: to.email },
    ...(logo ? { logo: SAMPLE_LOGO } : {}),
  };
}

const LONG: Who = { from: LONG_SENDER, to: LONG_RECIPIENT };
const LATIN: Who = { from: LATIN_SENDER, to: LATIN_RECIPIENT };

/** Every third line with a discount of its own. */
const discounted = (lines: LineSpec[]): LineSpec[] => lines.map((line, index) => (index % 3 === 0 ? { ...line, discount: { percent: 500 } } : line));

const LONGEST: LineSpec[] = [{ description: "Infrastructure works, contract sum", quantity: 1, unitPrice: 9_999_999_999_999, taxRate: 0 }];

function invoiceSamples(): Sample<"invoice">[] {
  const full = fullInvoice();
  const untaxed = fullInvoice({ lines: LINES.map((line) => ({ ...line, taxRate: 0 })) });
  const minimal = { ...without(full, "dueAt", "description", "recipient", "paymentLink"), issuer: { name: SENDER.name } };
  return [
    sample("invoice", "full", "full", "Every field, four lines", full),
    sample("invoice", "line-discounts", "full", "A discount on two lines", fullInvoice({ lines: LINE_DISCOUNTS })),
    sample("invoice", "whole-discount", "full", "A 10% discount on the whole invoice", fullInvoice({ wholeDiscount: { percent: 1000 } })),
    sample("invoice", "whole-discount-amount", "full", "A discount of an amount on the whole invoice", fullInvoice({ wholeDiscount: { amount: 50_000 } })),
    sample("invoice", "no-due-date", "missing-optional", "No due date", without(full, "dueAt")),
    sample("invoice", "no-tax", "missing-optional", "No tax", without(untaxed, "taxAmount", "subtotalAmount")),
    sample("invoice", "no-notes", "missing-optional", "No notes", without(full, "description")),
    sample("invoice", "no-logo", "missing-optional", "No logo", full, { logo: false }),
    { ...sample("invoice", "minimal", "missing-optional", "Only what an invoice must have", minimal, { logo: false }), recipient: { email: RECIPIENT.email } },
    sample("invoice", "sixty-lines", "stress", "60 lines", fullInvoice({ lines: manyLines(60) })),
    sample("invoice", "sixty-lines-discounts", "stress", "60 lines, a third with a discount", fullInvoice({ lines: discounted(manyLines(60)) })),
    sample(
      "invoice",
      "sixty-lines-whole-discount",
      "stress",
      "60 lines and a 12.5% discount on the whole invoice",
      fullInvoice({ lines: manyLines(60), wholeDiscount: { percent: 1250 } }),
    ),
    sample("invoice", "long-names", "stress", "The longest names and addresses", fullInvoice(LONG), LONG),
    sample("invoice", "longest-amount", "stress", "The largest amount eBill takes", fullInvoice({ lines: LONGEST })),
    sample("invoice", "latin-extended", "stress", "Names in Latin Extended letters", fullInvoice({ ...LATIN, currency: "PLN" }), LATIN),
  ];
}

function receiptSamples(): Sample<"receipt">[] {
  const full = receiptOf(fullInvoice());
  const minimal = {
    ...without(full, "description", "recipient", "subtotalAmount", "taxAmount"),
    payment: { amount: full.totalAmount, paidAt: full.payment.paidAt },
  };
  return [
    sample("receipt", "full", "full", "Every field, paid by bank transfer", full),
    sample(
      "receipt",
      "whole-discount",
      "full",
      "Paid, with a discount of an amount on the whole invoice",
      receiptOf(fullInvoice({ wholeDiscount: { amount: 50_000 } })),
    ),
    sample("receipt", "minimal", "missing-optional", "Only what a receipt must have", minimal, { logo: false }),
    sample("receipt", "sixty-lines", "stress", "60 lines, paid", receiptOf(fullInvoice({ lines: manyLines(60) }))),
    sample("receipt", "long-names", "stress", "The longest names and addresses", receiptOf(fullInvoice(LONG)), LONG),
    sample("receipt", "latin-extended", "stress", "Names in Latin Extended letters", receiptOf(fullInvoice({ ...LATIN, currency: "PLN" })), LATIN),
  ];
}

export const INVOICE_SAMPLES = invoiceSamples();

/**
 * The stress suite's deliberately long bill (stress.ts): the full sample with `lines` ordinary lines. Not among the
 * samples: it is meant to be too long for most designs, and the push job shortens it until it fits.
 */
export function longBill(kind: "invoice" | "receipt", lines: number): Sample<"invoice"> | Sample<"receipt"> {
  const invoice = fullInvoice({ lines: manyLines(lines) });
  const title = `${String(lines)} lines`;
  return kind === "invoice" ? sample("invoice", "long", "stress", title, invoice) : sample("receipt", "long", "stress", title, receiptOf(invoice));
}
export const RECEIPT_SAMPLES = receiptSamples();
