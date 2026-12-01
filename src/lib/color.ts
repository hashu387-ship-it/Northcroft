/** Colour helpers for people's and projects' own colours. */

function parseHex(color: string | null | undefined): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((color ?? "").trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function luminance([r, g, b]: [number, number, number]): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Dark ink for initials and codes on light colours (orange, green, teal, yellow), white on the rest.
 *  White stays wherever it reaches 3:1, the least that large bold letters need. */
export const INK_DARK = "#1c1c1e";
export function inkOn(color: string | null | undefined): string {
  const rgb = parseHex(color);
  if (!rgb) return "#fff";
  return 1.05 / (luminance(rgb) + 0.05) >= 3 ? "#fff" : INK_DARK;
}
