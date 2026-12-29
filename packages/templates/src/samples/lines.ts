// An invoice's lines as eBill sends them (packages/domain/documents, wire-lines.ts): its columns and each column's
// BTPS role; a line's own discount in "Discount" and "Discount %" when any line has one; a whole-invoice discount as
// a line of its own, "Discount 10%", its amounts negative. Amounts are whole minor units; the totals add up.
import type { BTPInvoiceDoc, BTPLineRole } from "@btps/sdk/server";

export const LINE_COLUMNS = ["Description", "Quantity", "Unit price", "Tax", "Tax code", "Amount (incl. tax)"] as const;
export const DISCOUNT_LINE_COLUMNS = ["Description", "Quantity", "Unit price", "Discount", "Discount %", "Tax", "Tax code", "Amount (incl. tax)"] as const;

const ROLES: Readonly<Partial<Record<string, BTPLineRole>>> = {
  Description: "description",
  Quantity: "quantity",
  "Unit price": "unitPrice",
  Discount: "discount",
  Tax: "tax",
  "Amount (incl. tax)": "lineTotal",
};

export interface LineSpec {
  description: string;
  quantity: number;
  /** Before tax, in minor units. */
  unitPrice: number;
  /** In basis points: 1000 is 10%. */
  taxRate: number;
  /** A discount of the line's own: an amount in minor units, or basis points. */
  discount?: { amount: number } | { percent: number };
}

type Row = Record<string, string | number>;
type Money = BTPInvoiceDoc["totalAmount"];

export interface Lines {
  lineItems: BTPInvoiceDoc["lineItems"];
  total: Money;
  subtotal: Money;
  tax: Money;
  discount?: { percent: number } | { amount: number };
}

/** A discount on the whole invoice, before tax: basis points, or an amount in minor units. */
export type WholeDiscount = { percent: number } | { amount: number };

const share = (amount: number, basisPoints: number) => Math.round((amount * basisPoints) / 10_000);

function rowOf(line: LineSpec, own: boolean): { row: Row; net: number; tax: number } {
  const gross = line.quantity * line.unitPrice;
  const off = line.discount === undefined ? 0 : "amount" in line.discount ? line.discount.amount : share(gross, line.discount.percent);
  const net = gross - off;
  const tax = share(net, line.taxRate);
  const row: Row = {
    Description: line.description,
    Quantity: String(line.quantity),
    "Unit price": line.unitPrice,
    ...(own ? { Discount: off, "Discount %": line.discount && "percent" in line.discount ? String(line.discount.percent / 100) : "" } : {}),
    Tax: tax,
    "Tax code": line.taxRate === 0 ? "FRE" : "GST",
    "Amount (incl. tax)": net + tax,
  };
  return { row, net, tax };
}

/** The lines as eBill sends them, with the invoice's totals. */
export function linesOf(specs: readonly LineSpec[], currency: Money["currency"], wholeDiscount?: WholeDiscount): Lines {
  const own = specs.some((line) => line.discount !== undefined);
  const columns: string[] = [...(own ? DISCOUNT_LINE_COLUMNS : LINE_COLUMNS)];
  const made = specs.map((line) => rowOf(line, own));
  const rows = made.map(({ row }) => row);
  let net = made.reduce((sum, line) => sum + line.net, 0);
  let tax = made.reduce((sum, line) => sum + line.tax, 0);
  if (wholeDiscount !== undefined) {
    const offNet = "percent" in wholeDiscount ? share(net, wholeDiscount.percent) : wholeDiscount.amount;
    const offTax = Math.round((tax * offNet) / net);
    const blank: Row = own ? { Discount: 0, "Discount %": "" } : {};
    rows.push({
      Description: "percent" in wholeDiscount ? `Discount ${String(wholeDiscount.percent / 100)}%` : "Discount",
      Quantity: "1",
      "Unit price": -offNet,
      ...blank,
      Tax: -offTax,
      "Tax code": "GST",
      "Amount (incl. tax)": -(offNet + offTax),
    });
    net -= offNet;
    tax -= offTax;
  }
  const roles = Object.fromEntries(columns.flatMap((column) => (ROLES[column] === undefined ? [] : [[column, ROLES[column]]])));
  const money = (amount: number): Money => ({ amount, currency });
  return {
    lineItems: { columns, roles, rows },
    total: money(net + tax),
    subtotal: money(net),
    tax: money(tax),
    ...(wholeDiscount === undefined ? {} : { discount: "percent" in wholeDiscount ? { percent: wholeDiscount.percent } : { amount: wholeDiscount.amount } }),
  };
}

const ITEMS = [
  "Site survey and measured drawings",
  "Structural engineering review",
  "Heritage façade restoration, east elevation",
  "Scaffold hire, per week",
  "Sandstone supply, cut to order",
  "Lime mortar repointing",
  "Joinery: sash window restoration",
  "Project management",
  "Council permit lodgement",
  "Waste removal and site clean",
];

/** `count` ordinary lines, every tenth at no tax. */
export function manyLines(count: number): LineSpec[] {
  return Array.from({ length: count }, (_, index) => ({
    description: `${ITEMS[index % ITEMS.length] ?? "Work"}, stage ${String(index + 1)}`,
    quantity: (index % 7) + 1,
    unitPrice: 12_500 + index * 1_375,
    taxRate: index % 10 === 9 ? 0 : 1000,
  }));
}
