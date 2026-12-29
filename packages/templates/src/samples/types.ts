// A sample document (Confluence 24248323, sections 3.1 and 8.2): a document of one kind as eBill sends it over BTPS 1.2,
// with what eBill draws beside its signed fields (the Ebill addresses, a recipient's email, the business's logo). The
// same samples are the dev kit's, which a developer types into their HTML, and eBill's stress suite's. Plain data, so
// each is exactly as JSON-serialisable as it is here.
import type { BTPAgreementDoc, BTPInvoiceDoc, BTPLetterDoc, BTPPayslipDoc, BTPReceiptDoc } from "@btps/sdk/server";
import type { Kind } from "../facts.ts";

/** What a document's content is before it is signed: an agreement's salt and signature are added then. */
export type AgreementContent = Omit<BTPAgreementDoc, "salt" | "originatorSignature">;

export interface DocumentOf {
  invoice: BTPInvoiceDoc;
  receipt: BTPReceiptDoc;
  payslip: BTPPayslipDoc;
  letter: BTPLetterDoc;
  agreement: AgreementContent;
}

/** `full`: every optional field. `missing-optional`: one or every optional part left out. `stress`: the extremes. */
export type SampleVariant = "full" | "missing-optional" | "stress";

/** The business's logo as a BoundView carries an image: RGBA pixels, deflated (zlib), in base64. */
export interface SampleLogo {
  width: number;
  height: number;
  encoding: "rgba8-deflate";
  data: string;
}

export interface Sample<K extends Kind = Kind> {
  /** `<kind>/<name>`, stable: the dev kit and the stress suite name a sample by it. */
  id: string;
  kind: K;
  variant: SampleVariant;
  /** What the sample shows, in a few words. */
  title: string;
  document: DocumentOf[K];
  sender: { ebillAddress: string };
  recipient: { ebillAddress?: string; email?: string };
  logo?: SampleLogo;
}

export type AnySample = { [K in Kind]: Sample<K> }[Kind];
