// The sample documents a template is designed against, and the stress documents it is checked with.
//
// INTERIM (EBA-595). eBill's canonical samples are written in ebill-sass slice 1 and shared as a package, so that the
// documents a developer designs with are the ones eBill's stress suite uses (spec 3.1, 8.2). Until it is published, this
// module is the set built from the spec, in one place, to be replaced by the shared export.
//
// Every value is distinct, so each is found by its value alone: no two facts of a document write the same text but for
// a receipt's total and its amount paid, which are the same money and are bound in turn. Every date's day is after the
// 12th, so a day-first date can never be read as a month-first one. Money is whole minor units.
import type { Kind, ListName, Money, SlotName, Value } from "./facts.ts";

export interface SampleDocument {
  kind: Kind;
  /** Every fact that is not in a list, by its name. */
  facts: Record<string, Value>;
  /** Each list, item by item; an item's facts by their name in the list (`description`, not `lines.description`). */
  lists: Partial<Record<ListName, Record<string, Value>[]>>;
  /** What eBill fills that is not plain text. A letter's body is markdown: headings, bold, italic and lists. */
  slots: Partial<Record<SlotName, string>>;
}

export interface Sample {
  /** `full`, a variant's name, or a stress document's. */
  name: string;
  title: string;
  /** `full`: every optional field; `variant`: a "missing optional" or other variant; `stress`: an extreme eBill checks. */
  group: "full" | "variant" | "stress";
  document: SampleDocument;
}

/** The files the sample's images are, beside the developer's HTML: an `<img>` showing one of them is that slot. */
export const SAMPLE_IMAGES = { logo: "sample-logo.svg", signature: "sample-signature.svg" } as const;

const aud = (minor: number): Money => ({ money: minor, currency: "AUD" });
const day = (iso: string) => ({ date: iso });

const SENDER = {
  "sender.name": "Kauri Harbour Studio Pty Ltd",
  "sender.address": "Level 4, 88 Wharf Street\nBrisbane QLD 4000",
  "sender.email": "accounts@kauriharbour.example",
  "sender.phone": "+61 7 3555 0142",
  "sender.ebillAddress": "billing$kauriharbour.example",
};
const RECIPIENT = {
  "recipient.name": "Marlow & Finch Architects",
  "recipient.ebillAddress": "accounts$marlowfinch.example",
  "recipient.email": "ap@marlowfinch.example",
  "recipient.address": "17 Ferry Road\nWest End QLD 4101",
};
const IDENTIFIERS = [
  { label: "ABN", value: "51 824 753 556" },
  { label: "ACN", value: "160 239 871" },
];

interface Line {
  description: string;
  quantity: number;
  unit: number;
  discount?: number;
}

/** An invoice's lines and totals, worked out from its lines: tax at 10% after any whole-invoice discount. */
function bill(lines: Line[], options: { wholeDiscount?: number; tax?: boolean } = {}): { facts: Record<string, Value>; lines: Record<string, Value>[] } {
  const rows = lines.map((line) => {
    const amount = line.unit * line.quantity - (line.discount ?? 0);
    return {
      description: line.description,
      quantity: String(line.quantity),
      unitPrice: aud(line.unit),
      ...(line.discount === undefined ? {} : { discount: aud(line.discount) }),
      ...(options.tax === false ? {} : { taxRate: { percent: 1000 } }),
      amount: aud(amount),
    };
  });
  const subtotal = rows.reduce((sum, row) => sum + row.amount.money, 0);
  const whole = options.wholeDiscount ?? 0;
  const tax = options.tax === false ? 0 : Math.round((subtotal - whole) / 10);
  return {
    facts: {
      "invoice.subtotal": aud(subtotal),
      ...(whole > 0 ? { "invoice.discount": aud(whole) } : {}),
      ...(options.tax === false ? {} : { "invoice.tax": aud(tax) }),
      "invoice.total": aud(subtotal - whole + tax),
    },
    lines: rows,
  };
}

const LINES: Line[] = [
  { description: "Concept design and site survey", quantity: 1, unit: 240000, discount: 24000 },
  { description: "Structural drawings, revision B", quantity: 3, unit: 38500, discount: 11550 },
  { description: "Council lodgement fee", quantity: 2, unit: 27750, discount: 2775 },
];

/** The sample's lines with no discount on any. */
const undiscounted = (): Line[] => LINES.map((line) => ({ description: line.description, quantity: line.quantity, unit: line.unit }));

const INVOICE_FACTS = {
  "invoice.number": "INV-2026-0042",
  "invoice.issued": day("2026-12-17"),
  "invoice.due": day("2026-12-31"),
  "invoice.purchaseOrder": "PO-77310",
  "invoice.notes": "Site visits for the Ferry Road extension are billed at cost.",
  "invoice.terms": "Payment within fourteen days of the invoice date. Please quote the invoice number with your payment.",
};

function invoice(
  options: { lines?: Line[]; wholeDiscount?: number; tax?: boolean; drop?: string[]; logo?: boolean; facts?: Record<string, Value> } = {},
): SampleDocument {
  const worked = bill(options.lines ?? LINES, { wholeDiscount: options.wholeDiscount ?? 19350, tax: options.tax ?? true });
  const facts: Record<string, Value> = { ...SENDER, ...RECIPIENT, ...INVOICE_FACTS, ...worked.facts, ...options.facts };
  for (const name of options.drop ?? []) Reflect.deleteProperty(facts, name);
  return {
    kind: "invoice",
    facts,
    lists: { lines: worked.lines, identifiers: IDENTIFIERS },
    slots: options.logo === false ? {} : { logo: SAMPLE_IMAGES.logo },
  };
}

function receipt(base: SampleDocument): SampleDocument {
  const total = base.facts["invoice.total"] as Money;
  const facts: Record<string, Value> = { ...base.facts, "payment.amount": total, "payment.paidAt": day("2026-12-21"), "payment.method": "Bank transfer" };
  Reflect.deleteProperty(facts, "invoice.due");
  return { ...base, kind: "receipt", facts };
}

const PAYSLIP: SampleDocument = {
  kind: "payslip",
  facts: {
    ...SENDER,
    "payslip.number": "PAY-2026-26",
    "employee.name": "Aroha Ngata",
    "employee.id": "E-20418",
    "period.start": day("2026-12-14"),
    "period.end": day("2026-12-27"),
    "payslip.payDate": day("2026-12-29"),
    "payslip.gross": aud(461538),
    "payslip.tax": aud(103800),
    "payslip.net": aud(331738),
  },
  lists: {
    identifiers: IDENTIFIERS,
    earnings: [
      { description: "Ordinary hours, 76 h", amount: aud(423077) },
      { description: "Overtime, 4 h at time and a half", amount: aud(38461) },
    ],
    deductions: [
      { description: "Salary sacrifice, novated lease", amount: aud(18000) },
      { description: "Union fees", amount: aud(8000) },
    ],
    contributions: [
      { description: "Superannuation guarantee", amount: aud(50769) },
      { description: "Employer top-up", amount: aud(4615) },
    ],
    leave: [
      { description: "Annual leave balance", amount: "152.0 h" },
      { description: "Personal leave balance", amount: "61.5 h" },
    ],
    ytd: [
      { description: "Gross year to date", amount: aud(2769228) },
      { description: "Tax year to date", amount: aud(622800) },
      { description: "Superannuation year to date", amount: aud(332214) },
    ],
  },
  slots: { logo: SAMPLE_IMAGES.logo },
};

const BODY = [
  "Dear Ms Finch,",
  "",
  "## The renewal",
  "",
  "Thank you for meeting us at the harbour office last week. As agreed, we propose to renew the lease of the **north shed** for a further term, on the terms below.",
  "",
  "- The rent stays as it is for the *first year* of the term.",
  "- The shed is repainted before the term begins.",
  "- Either of us may end the lease with three months' notice.",
  "",
  "We would be glad to have your answer before the end of the month.",
  "",
  "Kind regards,",
].join("\n");

const LETTER: SampleDocument = {
  kind: "letter",
  facts: {
    ...SENDER,
    ...RECIPIENT,
    "letter.date": day("2026-12-18"),
    "letter.subject": "Renewal of the north shed lease",
    "signatory.name": "Mereana Tipoki",
    "signatory.title": "Director of Operations",
  },
  lists: { identifiers: IDENTIFIERS },
  slots: { logo: SAMPLE_IMAGES.logo, body: BODY, signature: SAMPLE_IMAGES.signature },
};

const AGREEMENT: SampleDocument = {
  ...LETTER,
  kind: "agreement",
  facts: { ...LETTER.facts, "acceptance.by": "Tomasz Kowalczyk", "acceptance.role": "Managing Partner" },
};

const without = (document: SampleDocument, drop: string[], slots: SlotName[] = []): SampleDocument => {
  const facts = { ...document.facts };
  for (const name of drop) Reflect.deleteProperty(facts, name);
  const kept = { ...document.slots };
  for (const slot of slots) Reflect.deleteProperty(kept, slot);
  return { ...document, facts, slots: kept };
};

const LONG = {
  "sender.name": "Whanganui-a-Tara Coastal Restoration and Heritage Architecture Collective Pty Ltd",
  "sender.address": "Suite 1204, Level 12, The Old Customs House Building\n1 Queens Wharf Esplanade, Wellington Central\nWellington 6011, Aotearoa New Zealand",
  "recipient.name": "The Honourable Society of Independent Marine Surveyors and Harbour Engineers of Queensland Incorporated",
  "recipient.address": "Building 7, Gate 3, Port of Brisbane Logistics Precinct\n1000 Port Drive Industrial Estate\nPort of Brisbane QLD 4178",
};

const LATIN_EXTENDED = {
  "sender.name": "Łódź Kraków Studio Projektowe sp. z o.o.",
  "recipient.name": "Őrsi Şahin és Társa Kft.",
  "recipient.address": "Ząbkowska 14\nWarszawa 03-736",
};

const sixty = (): Line[] =>
  Array.from({ length: 60 }, (_, index) => ({
    description: `Drawing set ${String(index + 1)}, sheet revision and coordination`,
    quantity: (index % 4) + 1,
    unit: 12500 + index * 375,
  }));

const LONG_BODY = Array.from({ length: 14 }, (_, index) =>
  index % 5 === 0
    ? `## Part ${String(index / 5 + 1)}\n\nThe parties agree to the terms in this part, which are read with the **schedule** and the *plans* attached.`
    : "The lessee keeps the shed in good repair, allows the lessor to inspect it at reasonable times with notice, and returns it at the end of the term in the condition it was received in, fair wear and tear excepted. Nothing in this clause makes the lessee responsible for the structure of the wharf beneath the shed.",
).join("\n\n");

const lister = (document: SampleDocument, list: ListName, items: Record<string, Value>[]): SampleDocument => ({
  ...document,
  lists: { ...document.lists, [list]: items },
});

/** Every sample of `kind`: the full one, its variants, and the stress documents. */
export function samplesOf(kind: Kind): Sample[] {
  switch (kind) {
    case "invoice": {
      const full = invoice();
      return [
        { name: "full", title: "Every optional field", group: "full", document: full },
        {
          name: "no-discounts",
          title: "No discount on any line or on the invoice",
          group: "variant",
          document: invoice({ lines: undiscounted(), wholeDiscount: 0 }),
        },
        {
          name: "line-discounts",
          title: "A discount on one line only",
          group: "variant",
          document: invoice({ lines: [LINES[0] ?? { description: "", quantity: 1, unit: 0 }, ...undiscounted().slice(1)], wholeDiscount: 0 }),
        },
        {
          name: "invoice-discount",
          title: "A whole-invoice discount only",
          group: "variant",
          document: invoice({ lines: undiscounted() }),
        },
        {
          name: "missing-optional",
          title: "No due date, tax, discount, notes, terms, purchase order or logo",
          group: "variant",
          document: invoice({
            lines: undiscounted(),
            wholeDiscount: 0,
            tax: false,
            logo: false,
            drop: ["invoice.due", "invoice.notes", "invoice.terms", "invoice.purchaseOrder", "sender.phone", "recipient.email", "recipient.address"],
          }),
        },
        { name: "long-names", title: "Very long names and addresses", group: "stress", document: invoice({ facts: LONG }) },
        {
          name: "longest-amounts",
          title: "The longest amounts",
          group: "stress",
          document: invoice({ lines: LINES.map((line) => ({ ...line, unit: line.unit * 41666 })), wholeDiscount: 0 }),
        },
        { name: "sixty-lines", title: "60 lines", group: "stress", document: invoice({ lines: sixty(), wholeDiscount: 0 }) },
        { name: "latin-extended", title: "Latin Extended text (ą, ł, ő, ş)", group: "stress", document: invoice({ facts: LATIN_EXTENDED }) },
      ];
    }
    case "receipt": {
      const full = receipt(invoice());
      return [
        { name: "full", title: "Every optional field", group: "full", document: full },
        {
          name: "missing-optional",
          title: "No tax, discount, notes, terms, purchase order or logo",
          group: "variant",
          document: receipt(
            invoice({
              lines: undiscounted(),
              wholeDiscount: 0,
              tax: false,
              logo: false,
              drop: ["invoice.notes", "invoice.terms", "invoice.purchaseOrder"],
            }),
          ),
        },
        { name: "long-names", title: "Very long names and addresses", group: "stress", document: receipt(invoice({ facts: LONG })) },
        { name: "sixty-lines", title: "60 lines", group: "stress", document: receipt(invoice({ lines: sixty(), wholeDiscount: 0 })) },
        { name: "latin-extended", title: "Latin Extended text (ą, ł, ő, ş)", group: "stress", document: receipt(invoice({ facts: LATIN_EXTENDED })) },
      ];
    }
    case "payslip":
      return [
        { name: "full", title: "Every list filled", group: "full", document: PAYSLIP },
        {
          name: "missing-optional",
          title: "No employee id, leave or logo",
          group: "variant",
          document: lister(without(PAYSLIP, ["employee.id"], ["logo"]), "leave", []),
        },
        {
          name: "full-payslip",
          title: "Every section long",
          group: "stress",
          document: lister(
            lister(PAYSLIP, "earnings", [
              ...(PAYSLIP.lists.earnings ?? []),
              ...Array.from({ length: 10 }, (_, index) => ({ description: `Allowance ${String(index + 1)}, site and travel`, amount: aud(1250 + index * 10) })),
            ]),
            "deductions",
            [
              ...(PAYSLIP.lists.deductions ?? []),
              ...Array.from({ length: 6 }, (_, index) => ({ description: `Deduction ${String(index + 1)}`, amount: aud(500 + index) })),
            ],
          ),
        },
        {
          name: "long-names",
          title: "Very long names",
          group: "stress",
          document: { ...PAYSLIP, facts: { ...PAYSLIP.facts, "sender.name": LONG["sender.name"], "employee.name": "Aroha Te Rangimārie Ngata-Whakaahua" } },
        },
      ];
    case "letter":
    case "agreement": {
      const base = kind === "letter" ? LETTER : AGREEMENT;
      return [
        { name: "full", title: "Drawn signature, every optional field", group: "full", document: base },
        { name: "typed-signature", title: "Typed signature", group: "variant", document: without(base, [], ["signature"]) },
        {
          name: "missing-optional",
          title: "No subject, signatory title or logo",
          group: "variant",
          document: without(base, ["letter.subject", "signatory.title"], ["logo", "signature"]),
        },
        { name: "three-pages", title: "A 3-page letter, drawn signature", group: "stress", document: { ...base, slots: { ...base.slots, body: LONG_BODY } } },
        {
          name: "three-pages-typed",
          title: "A 3-page letter, typed signature",
          group: "stress",
          document: without({ ...base, slots: { ...base.slots, body: LONG_BODY } }, [], ["signature"]),
        },
        {
          name: "latin-extended",
          title: "Latin Extended text (ą, ł, ő, ş)",
          group: "stress",
          document: { ...base, facts: { ...base.facts, ...LATIN_EXTENDED } },
        },
      ];
    }
  }
}

/** The full sample of `kind`: the one a design is written against. */
export function fullSample(kind: Kind): SampleDocument {
  const [full] = samplesOf(kind);
  if (!full) throw new Error(`No sample of ${kind}`);
  return full.document;
}
