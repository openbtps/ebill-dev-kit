// What Compose and Send compile (EBA-595 slice 6): a document as eBill will send it over BTPS 1.2 (the api's
// documentToSend, or an own-key address's prepared document), with what eBill draws beside its signed fields. The
// document's kind is its own `type`; the sender and the receiver are the addresses it goes from and to, a receiver an
// email address when it goes by email.
import type { CompileInput } from "./values.ts";
import { KINDS, type Kind } from "../facts.ts";
import type { SampleLogo } from "../samples/types.ts";

export interface WireParties {
  /** The Ebill address it is sent from. */
  from: string;
  /** Who it goes to: an Ebill address, or an email address (`toEmail`). */
  to: string;
  toEmail: boolean;
  logo?: SampleLogo | undefined;
}

const isKind = (value: unknown): value is Kind => typeof value === "string" && (KINDS as readonly string[]).includes(value);

/** `wire` as the engine compiles it; undefined for a document of a kind no template draws. */
export function inputOfWire(wire: Record<string, unknown>, parties: WireParties): CompileInput | undefined {
  if (!isKind(wire.type)) return undefined;
  return {
    kind: wire.type,
    document: wire,
    sender: { ebillAddress: parties.from },
    recipient: parties.toEmail ? { email: parties.to } : { ebillAddress: parties.to },
    ...(parties.logo ? { logo: parties.logo } : {}),
  };
}
