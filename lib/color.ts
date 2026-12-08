/** Colour helpers shared by the book designs (server) and the 3D scene (client). */

export interface RGB {
  r: number;
  g: number;
  b: number;
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** `#rgb` or `#rrggbb`. */
export function isHex(value: unknown): value is string {
  return typeof value === "string" && HEX.test(value);
}

/** "#f0a83e" → { r: 240, g: 168, b: 62 }. Assumes `isHex(hex)`. */
export function hexToRgb(hex: string): RGB {
  const h = hex.slice(1);
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
