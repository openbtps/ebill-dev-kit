// The sample's pictures as files a design shows: the business's logo (eBill's sample logo, as a PNG) and a letter's drawn
// signature (as BTPS draws it, an SVG). An <img> showing one of these files is that slot: eBill draws the real logo or
// signature there, at the size the design gives it.
import { deflateSync, inflateSync, crc32 } from "node:zlib";
import { signatureSvg } from "@btps/boundview";
import { fullSampleOf, SAMPLE_LOGO } from "@ebilladdress/templates/samples";

/** The files, by slot: an `<img src="sample-logo.png">` is the logo. */
export const SAMPLE_FILES = { logo: "sample-logo.png", signature: "sample-signature.svg" } as const;

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}

/** RGBA pixels as a PNG. */
export function pngOf(width: number, height: number, rgba: Uint8Array): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) rows.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** The sample logo as a PNG. */
export function sampleLogoPng(): Buffer {
  return pngOf(SAMPLE_LOGO.width, SAMPLE_LOGO.height, inflateSync(Buffer.from(SAMPLE_LOGO.data, "base64")));
}

/** The sample letter's drawn signature as an SVG. */
export function sampleSignatureSvg(): string {
  const signature = (fullSampleOf("letter").document.signatory as { visualSignature?: { strokes?: number[][] } } | undefined)?.visualSignature;
  return `${signatureSvg(signature?.strokes ?? [], "#1b2330")}\n`;
}

/** Both files, by name, as a design folder holds them. */
export function sampleImages(): Record<string, Buffer> {
  return { [SAMPLE_FILES.logo]: sampleLogoPng(), [SAMPLE_FILES.signature]: Buffer.from(sampleSignatureSvg()) };
}
