// Payslips: the full sample (every list, every optional field), the "missing optional" one, and the stress documents
// (every list full and long, Latin Extended names). The protocol carries the amounts and never adds them up; these do
// add up, as an employer's would.
import type { BTPPayslipDoc } from "@btps/sdk/server";
import { SAMPLE_LOGO } from "./marks.ts";
import { issuerOf, LATIN_SENDER, SENDER, type Party } from "./parties.ts";
import type { Sample } from "./types.ts";
import { without } from "./without.ts";

type Money = BTPPayslipDoc["gross"];
const aud = (amount: number): Money => ({ amount, currency: "AUD" });

const EARNINGS: BTPPayslipDoc["earnings"] = [
  { category: "ordinary", description: "Ordinary hours", rate: "48.50", rateUnit: "hour", quantity: "76", amount: aud(368_600) },
  { category: "overtime", description: "Overtime at time and a half", rate: "72.75", rateUnit: "hour", quantity: "6", amount: aud(43_650) },
  { category: "au:penalty", description: "Saturday penalty rate", rate: "12.13", rateUnit: "hour", quantity: "8", amount: aud(9_704) },
  { category: "allowance", description: "Tool allowance", amount: aud(4_500) },
];
const DEDUCTIONS: BTPPayslipDoc["deductions"] = [
  { category: "union_fees", description: "Union membership", amount: aud(2_350), payee: { name: "Creative Workers Union" } },
  {
    category: "salary_sacrifice",
    description: "Novated vehicle lease",
    amount: aud(31_000),
    payee: { name: "Fleet Partners Leasing", accountRef: "FPL-88213" },
  },
];
const CONTRIBUTIONS: BTPPayslipDoc["contributions"] = [
  { category: "au:sg", amount: aud(45_830), fund: { name: "Australian Retirement Trust", memberNumber: "1029384756" } },
  { category: "au:salary_sacrifice", amount: aud(10_000), fund: { name: "Australian Retirement Trust", memberNumber: "1029384756" } },
];
const LEAVE: NonNullable<BTPPayslipDoc["leave"]> = [
  { category: "annual", description: "Annual leave", unit: "hours", balance: "112.40", accrued: "5.85", taken: "0" },
  { category: "personal", description: "Personal and carer's leave", unit: "hours", balance: "61.20", accrued: "2.92", taken: "7.6" },
  { category: "au:long_service", description: "Long service leave", unit: "hours", balance: "24.10", accrued: "0.98", taken: "0" },
];

const sum = (items: readonly { amount: Money }[]) => items.reduce((total, item) => total + item.amount.amount, 0);

interface PayslipParts {
  earnings?: BTPPayslipDoc["earnings"];
  deductions?: BTPPayslipDoc["deductions"];
  contributions?: BTPPayslipDoc["contributions"];
  leave?: NonNullable<BTPPayslipDoc["leave"]>;
  from?: Party;
  employee?: string;
}

function fullPayslip(parts: PayslipParts = {}): BTPPayslipDoc {
  const { earnings = EARNINGS, deductions = DEDUCTIONS, contributions = CONTRIBUTIONS, leave = LEAVE, from = SENDER } = parts;
  const gross = sum(earnings);
  const tax = Math.round(gross * 0.245);
  const net = gross - tax - sum(deductions);
  return {
    type: "payslip",
    title: "Payslip",
    id: "HV-P-2026-24",
    issuedAt: "2026-12-10T00:00:00.000Z",
    issuer: issuerOf(from),
    employee: { name: parts.employee ?? "Mere Rangi-Thompson", employeeId: "E-00417", payBasis: "hourly" },
    jurisdiction: "AU",
    payPeriod: { start: "2026-11-24T00:00:00.000Z", end: "2026-12-07T00:00:00.000Z" },
    payDate: "2026-12-10T00:00:00.000Z",
    payRate: { amount: aud(4_850), unit: "hour", asAt: "2026-07-01T00:00:00.000Z" },
    earnings,
    deductions,
    contributions,
    leave,
    taxWithheld: aud(tax),
    gross: aud(gross),
    net: aud(net),
    yearToDate: { gross: aud(gross * 12), taxWithheld: aud(tax * 12), net: aud(net * 12), super: aud(sum(contributions) * 12) },
  };
}

/** Every list at `count` entries, each with long words. */
function fullLists(count: number): PayslipParts {
  const long = (text: string, index: number) => `${text} for the restoration project at the Southern Highlands heritage site, item ${String(index + 1)}`;
  return {
    earnings: Array.from({ length: count }, (_, index) => ({
      category: "ordinary",
      description: long("Ordinary hours", index),
      rate: "48.50",
      rateUnit: "hour",
      quantity: "7.6",
      amount: aud(36_860),
    })),
    deductions: Array.from({ length: count }, (_, index) => ({
      category: "other",
      description: long("Deduction", index),
      amount: aud(1_250),
      payee: { name: long("Payee", index) },
    })),
    contributions: Array.from({ length: count }, (_, index) => ({ category: "au:sg", amount: aud(4_239), fund: { name: long("Retirement fund", index) } })),
    leave: Array.from({ length: count }, (_, index) => ({
      category: "annual",
      description: long("Leave", index),
      unit: "hours",
      balance: "1234.56",
      accrued: "12.34",
      taken: "7.60",
    })),
  };
}

function sample(name: string, variant: Sample["variant"], title: string, document: BTPPayslipDoc, from: Party = SENDER): Sample<"payslip"> {
  return {
    id: `payslip/${name}`,
    kind: "payslip",
    variant,
    title,
    document,
    sender: { ebillAddress: from.ebillAddress },
    recipient: { email: "mere.rangi@example.com" },
    logo: SAMPLE_LOGO,
  };
}

function minimalPayslip(): BTPPayslipDoc {
  const full = fullPayslip({ leave: [] });
  return { ...without(full, "jurisdiction", "payRate", "leave", "yearToDate"), employee: { name: full.employee.name }, issuer: { name: SENDER.name } };
}

export const PAYSLIP_SAMPLES: Sample<"payslip">[] = [
  sample("full", "full", "Every list and every optional field", fullPayslip()),
  sample("minimal", "missing-optional", "No leave, year to date or pay rate", minimalPayslip()),
  sample("full-lists", "stress", "Every list with 20 long entries", fullPayslip(fullLists(20))),
  sample("latin-extended", "stress", "Latin Extended names", fullPayslip({ from: LATIN_SENDER, employee: "Zofia Wójcik-Gáspár" }), LATIN_SENDER),
];
