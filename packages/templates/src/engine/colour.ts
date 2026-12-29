// Colours as WCAG measures them: relative luminance and contrast, and a colour laid over another. The receiver's own
// contrast check (@btps/sdk, checkBoundView) uses the same arithmetic; eBill's is only stricter (section 8.2).

export type Rgb = readonly [number, number, number];
export type Rgba = readonly [number, number, number, number];

/** `#rrggbb` or `#rrggbbaa` as red, green, blue (0 to 255) and alpha (0 to 1). */
export function rgbaOf(hex: string): Rgba {
  const part = (at: number) => parseInt(hex.slice(at, at + 2), 16);
  return [part(1), part(3), part(5), hex.length === 9 ? part(7) / 255 : 1];
}

/** `top` laid over `below`. */
export const over = (below: Rgb, [r, g, b, a]: Rgba): Rgb => [r * a + below[0] * (1 - a), g * a + below[1] * (1 - a), b * a + below[2] * (1 - a)];

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG's contrast ratio of two colours, from 1 to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

export const WHITE: Rgb = [255, 255, 255];
