// Letters and agreements: the full sample (a formatted body, a signatory with a drawn signature), one with a typed
// signature, the "missing optional" variants, and the stress documents (a three-page letter, Latin Extended text).
import type { BTPLetterDoc } from "@btps/sdk/server";
import { DRAWN_SIGNATURE, SAMPLE_LOGO, typedSignature } from "./marks.ts";
import { issuerOf, LATIN_RECIPIENT, LATIN_SENDER, RECIPIENT, SENDER, type Party } from "./parties.ts";
import type { AgreementContent, Sample } from "./types.ts";
import { without } from "./without.ts";

const BODY = [
  "Dear Ms Rangi,",
  "## Engagement for the Pier Street fit-out",
  "Thank you for meeting us last week. This letter sets out **what we will do**, *when we will do it*, and how we will keep you informed.",
  "- A concept presentation within three weeks",
  "- Two rounds of revisions on the chosen direction",
  "- Final artwork in every format you need",
  "We look forward to working with you.",
].join("\n\n");

const SECTION = (heading: string, n: number) =>
  [
    `## ${String(n)}. ${heading}`,
    "Throughout the engagement we will work closely with your team, and we will **confirm every decision in writing** before work proceeds. Where a choice affects the budget or the timetable, we will set out the options, their costs and their effect on delivery, so that you can decide *with all the facts in front of you*.",
    "Our studio keeps a record of every brief, every draft and every approval. You may ask to see any of it at any time, and we will provide it within two working days. We ask that feedback on each round be given within a week, so that the timetable holds.",
    "- Weekly progress notes, every Friday\n- A shared folder with each draft as it is made\n- A named contact for every part of the work\n- Meetings on site when the work calls for them",
    "Nothing in this section changes the fees agreed in the schedule. Any work outside the scope described here will be quoted separately and begins only once you have accepted the quote.",
  ].join("\n\n");

const HEADINGS = ["Scope", "Timetable", "People", "Materials", "Approvals", "Changes", "Records", "Site visits", "Quality", "Handover", "Afterwards"];

/** A letter of about three pages: eleven sections, each with a heading, paragraphs, bold, italics and a list. */
const LONG_BODY = ["Dear Ms Rangi,", ...HEADINGS.map((heading, index) => SECTION(heading, index + 1)), "Yours sincerely,"].join("\n\n");

const LATIN_BODY =
  "Szanowni Państwo,\n\n## Zażółć gęślą jaźń\n\nDziękujemy za **współpracę** w Łodzi i w Győr. *Őrség* i Şişli: każda litera musi być czytelna.";

interface LetterParts {
  body?: string;
  from?: Party;
  to?: Party;
  signature?: "drawn" | "typed";
}

function fullLetter({ body = BODY, from = SENDER, to = RECIPIENT, signature = "drawn" }: LetterParts = {}): BTPLetterDoc {
  return {
    type: "letter",
    title: "Letter of engagement",
    id: "HV-L-2026-031",
    issuedAt: "2026-12-03T00:00:00.000Z",
    body: { format: "markdown", content: body },
    issuer: issuerOf(from),
    recipient: { name: to.name },
    signatory: {
      name: "Amelia Hart",
      title: "Managing Director",
      visualSignature: signature === "drawn" ? DRAWN_SIGNATURE : typedSignature("Amelia Hart"),
    },
  };
}

function agreementOf(letter: BTPLetterDoc, by = true): AgreementContent {
  return {
    ...letter,
    type: "agreement",
    title: "Services agreement",
    id: letter.id.replace("-L-", "-A-"),
    acceptance: {
      ...(by ? { by: "2026-12-20T00:00:00.000Z" } : {}),
      terms: [],
      signers: [{ address: RECIPIENT.ebillAddress }],
      signingOrder: "any",
    },
  };
}

function sample<K extends "letter" | "agreement">(
  kind: K,
  name: string,
  variant: Sample["variant"],
  title: string,
  document: Sample<K>["document"],
  latin = false,
): Sample<K> {
  const [from, to] = latin ? [LATIN_SENDER, LATIN_RECIPIENT] : [SENDER, RECIPIENT];
  return {
    id: `${kind}/${name}`,
    kind,
    variant,
    title,
    document,
    sender: { ebillAddress: from.ebillAddress },
    recipient: { ebillAddress: to.ebillAddress, email: to.email },
    logo: SAMPLE_LOGO,
  };
}

/** A letter with only what it must have: a plain body, no signatory, no recipient's name. */
function plainLetter(): BTPLetterDoc {
  return {
    ...without(fullLetter(), "signatory", "recipient"),
    body: { format: "text", content: "Dear Ms Rangi,\n\nPlease find our engagement terms attached.\n\nKind regards," },
    issuer: { name: SENDER.name },
  };
}

function letterSamples(): Sample<"letter">[] {
  return [
    sample("letter", "full", "full", "A formatted letter, signed by hand", fullLetter()),
    sample("letter", "typed-signature", "full", "A formatted letter, with a typed signature", fullLetter({ signature: "typed" })),
    sample("letter", "minimal", "missing-optional", "A plain letter with no signatory", plainLetter()),
    sample("letter", "three-pages", "stress", "Three pages of formatting, signed by hand", fullLetter({ body: LONG_BODY })),
    sample("letter", "three-pages-typed", "stress", "Three pages of formatting, a typed signature", fullLetter({ body: LONG_BODY, signature: "typed" })),
    sample("letter", "latin-extended", "stress", "Latin Extended text", fullLetter({ body: LATIN_BODY, from: LATIN_SENDER, to: LATIN_RECIPIENT }), true),
  ];
}

function agreementSamples(): Sample<"agreement">[] {
  return [
    sample("agreement", "full", "full", "An agreement to accept by a date, signed by hand", agreementOf(fullLetter())),
    sample("agreement", "typed-signature", "full", "An agreement with a typed signature", agreementOf(fullLetter({ signature: "typed" }))),
    sample("agreement", "no-acceptance-date", "missing-optional", "No date to accept by, no signatory", agreementOf(plainLetter(), false)),
    sample("agreement", "three-pages", "stress", "Three pages of terms, signed by hand", agreementOf(fullLetter({ body: LONG_BODY }))),
    sample(
      "agreement",
      "latin-extended",
      "stress",
      "Latin Extended text",
      agreementOf(fullLetter({ body: LATIN_BODY, from: LATIN_SENDER, to: LATIN_RECIPIENT })),
      true,
    ),
  ];
}

export const LETTER_SAMPLES = letterSamples();
export const AGREEMENT_SAMPLES = agreementSamples();
