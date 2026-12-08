/**
 * Page colours for the "Màu sách" theme, derived from a book's own colour
 * (what fills most of its cover). Light covers give a pale tinted page with
 * dark ink; dark covers give a deep page with light ink. Saturation is held
 * back so a loud cover still makes a readable page.
 */

interface RGB {
  r: number;
  g: number;
  b: number;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function toHsl({ r, g, b }: RGB): [number, number, number] {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h / 6, s, l];
}

function toRgb(h: number, s: number, l: number): RGB {
  if (s === 0) return { r: l * 255, g: l * 255, b: l * 255 };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const ch = (t: number) => {
    const u = ((t % 1) + 1) % 1;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return { r: ch(h + 1 / 3) * 255, g: ch(h) * 255, b: ch(h - 1 / 3) * 255 };
}

const hex = ({ r, g, b }: RGB) =>
  `#${[r, g, b].map((c) => Math.round(clamp(c, 0, 255)).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: RGB, b: RGB, t: number): RGB => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t });

/** Relative luminance (WCAG), 0..1. */
function luminance({ r, g, b }: RGB) {
  const lin = (c: number) => {
    const v = clamp(c, 0, 255) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
const contrast = (a: RGB, b: RGB) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const CREAM: RGB = { r: 250, g: 240, b: 222 };

/**
 * The book's endpaper, as the footer shows it: paper in the book's own colour
 * (as its endpapers are, unless its design says otherwise), ink that reads on
 * it best, and the San Hô mark printed as a tint of the paper that leans away
 * from the ink — paler under dark ink (a deeper tone on paper already pale),
 * deeper under light ink — so the footer's type still reads where it crosses
 * the mark.
 */
function endpaperOf(color: RGB, h: number, s: number) {
  const dark = toRgb(h, Math.min(s, 0.3), 0.12);
  const light = toRgb(h, 0.12, 0.94);
  const darkInk = contrast(color, dark) >= contrast(color, light);
  const ink = darkInk ? dark : light;
  const mark = !darkInk
    ? mix(color, dark, 0.42)
    : luminance(color) > 0.62
      ? { r: color.r * 0.86, g: color.g * 0.86, b: color.b * 0.86 }
      : mix(color, CREAM, 0.55);
  return { paper: color, ink, mark };
}

/**
 * CSS custom properties (as on `[data-theme]`) for a page dressed in this
 * book's colour. `dark` forces a deep page in the book's hue (the dark theme
 * on a detail page) whatever the cover's lightness.
 */
export function bookPalette(color: RGB, opts?: { dark?: boolean }): Record<string, string> {
  const [h, s, l] = toHsl(color);
  const forced = !!opts?.dark;
  const dark = forced || l < 0.5;
  const sat = Math.min(s, dark ? 0.5 : 0.45);
  const surface = toRgb(h, forced ? Math.min(sat, 0.32) : sat, forced ? clamp(l * 0.3, 0.09, 0.16) : dark ? clamp(l, 0.15, 0.3) : clamp(l, 0.74, 0.9));
  const ink = dark ? toRgb(h, Math.min(sat, 0.22), 0.93) : toRgb(h, Math.min(sat, 0.32), 0.11);
  const night = toRgb(h, Math.min(s, 0.32), dark ? 0.08 : 0.12);
  const onNight = toRgb(h, 0.14, 0.93);
  // The book's colour itself, pushed to read on the page (and on the dark
  // sections): cursor, scrollbar and other small accents.
  const accentSat = Math.min(0.72, Math.max(s, s < 0.08 ? s : 0.3));
  const accent = toRgb(h, accentSat, dark ? 0.76 : 0.36);
  const accentOnNight = toRgb(h, accentSat, 0.74);
  const end = endpaperOf(color, h, s);
  return {
    "--surface": hex(surface),
    "--ink": hex(ink),
    "--ink-soft": hex(mix(ink, surface, 0.32)),
    "--ink-faint": hex(mix(ink, surface, 0.55)),
    "--rule": hex(ink),
    "--night": hex(night),
    "--on-night": hex(onNight),
    "--on-night-soft": hex(mix(onNight, night, 0.4)),
    "--accent": hex(accent),
    "--accent-on-night": hex(accentOnNight),
    // The brand's coral (what you act on) takes the book's colour here, over the page's paper.
    "--coral": hex(accent),
    "--on-coral": hex(surface),
    "--endpaper": hex(end.paper),
    "--on-endpaper": hex(end.ink),
    "--endpaper-mark": hex(end.mark),
    "--grain-opacity": "0.09",
    "--grain-invert": dark ? "1" : "0",
    "color-scheme": dark ? "dark" : "light",
  };
}

export const PALETTE_KEYS = Object.keys(bookPalette({ r: 128, g: 128, b: 128 }));

/**
 * Part way from one palette to another (`t` 0..1): colours mixed channel by
 * channel; anything else (grain, colour scheme) taken from the nearer one.
 */
export function mixPalettes(a: Record<string, string>, b: Record<string, string>, t: number): Record<string, string> {
  const out: Record<string, string> = {};
  const parse = (v: string) => (/^#[0-9a-f]{6}$/i.test(v) ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) : null);
  for (const k of Object.keys(b)) {
    const x = parse(a[k] ?? "");
    const y = parse(b[k]);
    if (!x || !y) {
      out[k] = t < 0.5 ? (a[k] ?? b[k]) : b[k];
      continue;
    }
    out[k] = `#${x.map((c, i) => Math.round(c + (y[i] - c) * t).toString(16).padStart(2, "0")).join("")}`;
  }
  return out;
}
