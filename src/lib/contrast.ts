/**
 * WCAG 2.x contrast helpers (axe `color-contrast`, level AA: 4.5:1 for normal text).
 * Stage and priority badges take their colour from configurable data, so the text colour is
 * derived here: the badge keeps its brand tint and dot, and only the label is darkened until it
 * is readable on that tint.
 */
const HEX = /^#[0-9a-f]{6}$/i;

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

function toHex(rgb: number[]): string {
  return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function luminance(rgb: number[]): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg: string, bg: string): number {
  const a = luminance(channels(fg));
  const b = luminance(channels(bg));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * `hex` itself when it already reads at `minRatio` on its own tint (`tint` opacity of `hex` over
 * `surface`), otherwise the closest darker shade that does. Non-hex values are returned as is.
 */
export function accessibleTextColor(hex: string, surface = "#ffffff", tint = 0.12, minRatio = 4.5): string {
  if (!HEX.test(hex) || !HEX.test(surface)) return hex;
  const base = channels(hex);
  const bg = toHex(channels(surface).map((s, i) => s * (1 - tint) + base[i] * tint));
  for (let k = 0; k <= 20; k++) {
    const candidate = toHex(base.map((v) => v * (1 - k * 0.05)));
    if (contrastRatio(candidate, bg) >= minRatio) return candidate;
  }
  return "#000000";
}
