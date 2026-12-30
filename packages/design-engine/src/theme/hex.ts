/** A hex colour's chroma and hue in OKLCH. */

const linear = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

/** Undefined for a string that is no `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`. Alpha is left out. */
export function hexChromaAndHue(hex: string): [chroma: number, hue: number] | undefined {
  const digits = /^#((?:[\da-f]{3,4}){1,2})$/i.exec(hex)?.[1];
  if (!digits) return undefined;
  const width = digits.length > 4 ? 2 : 1;
  const [r = 0, g = 0, b = 0] = [0, 1, 2].map((i) => {
    const part = digits.slice(i * width, (i + 1) * width);
    return linear(Number.parseInt(part.padStart(2, part), 16) / 255);
  });
  const long = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const medium = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const short = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short;
  const bb = 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short;
  return [Math.hypot(a, bb), ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360];
}
