// The sample and stress documents for every kind (Confluence 24248323, sections 3.1 and 8.2): what the dev kit gives a
// developer to design with, and what eBill's stress suite compiles every template with. Every sample is plain data,
// exactly JSON-serialisable: `JSON.stringify(SAMPLES)` is what the dev kit ships.
import type { Kind } from "../facts.ts";
import { INVOICE_SAMPLES, RECEIPT_SAMPLES } from "./bills.ts";
import { AGREEMENT_SAMPLES, LETTER_SAMPLES } from "./letters.ts";
import { PAYSLIP_SAMPLES } from "./payslips.ts";
import type { AnySample, Sample, SampleVariant } from "./types.ts";

export type { AgreementContent, AnySample, DocumentOf, Sample, SampleLogo, SampleVariant } from "./types.ts";
export { SAMPLE_LOGO } from "./marks.ts";

export const SAMPLES: readonly AnySample[] = [...INVOICE_SAMPLES, ...RECEIPT_SAMPLES, ...PAYSLIP_SAMPLES, ...LETTER_SAMPLES, ...AGREEMENT_SAMPLES];

/** A kind's samples, in order: its full sample first. */
export function samplesOf<K extends Kind>(kind: K, variant?: SampleVariant): Sample<K>[] {
  return SAMPLES.filter((sample) => sample.kind === kind && (variant === undefined || sample.variant === variant)) as Sample<K>[];
}

/** A sample by its id (`invoice/full`). */
export const sampleById = (id: string): AnySample | undefined => SAMPLES.find((sample) => sample.id === id);

/** A kind's full sample: the one a developer types into their design. */
export function fullSampleOf<K extends Kind>(kind: K): Sample<K> {
  const [full] = samplesOf(kind, "full");
  if (!full) throw new Error(`no full sample of ${kind}`);
  return full;
}
