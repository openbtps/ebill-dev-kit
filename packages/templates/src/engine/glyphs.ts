// Each face's glyph table, cut to what the document draws (Confluence 24248323, section 10; slice 0's finding): the
// characters its labels and facts use, and only the kerning pairs that stand side by side in them. Glyphs are most of a
// BoundView's weight; a pair that never occurs is never measured, so the receiver measures exactly as eBill did.
import type { Emitted } from "./emit.ts";
import { drawn, type Font } from "./text.ts";

/** The fonts the elements use, each with only the glyphs and kerning pairs they need. */
export function subsetFonts(elements: readonly Emitted[], tables: ReadonlyMap<string, Font>): Record<string, Font> {
  const used = new Map<string, { chars: Set<string>; pairs: Set<string> }>();
  for (const { element, text } of elements) {
    if ((element.type !== "text" && element.type !== "label") || text === undefined) continue;
    const entry = used.get(element.font) ?? { chars: new Set<string>(), pairs: new Set<string>() };
    used.set(element.font, entry);
    const chars = Array.from(drawn(text, element.transform));
    chars.forEach((char, at) => {
      entry.chars.add(char);
      if (at + 1 < chars.length) entry.pairs.add(`${char}${chars[at + 1] ?? ""}`);
    });
  }
  const fonts: Record<string, Font> = {};
  for (const [key, { chars, pairs }] of [...used].sort(([a], [b]) => a.localeCompare(b))) {
    const table = tables.get(key);
    if (!table) continue;
    const glyphs = Object.fromEntries([...chars].sort().flatMap((char) => (table.glyphs?.[char] ? [[char, table.glyphs[char]]] : [])));
    const kerning = Object.fromEntries([...pairs].sort().flatMap((pair) => (table.kerning?.[pair] === undefined ? [] : [[pair, table.kerning[pair]]])));
    fonts[key] = {
      unitsPerEm: table.unitsPerEm,
      ascent: table.ascent,
      descent: table.descent,
      glyphs,
      ...(Object.keys(kerning).length > 0 ? { kerning } : {}),
    };
  }
  return fonts;
}
