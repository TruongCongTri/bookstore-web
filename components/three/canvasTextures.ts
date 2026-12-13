import { MARK_ARM, MARK_DOT, MARK_WIDTH } from "@/lib/coralMark";
import { css, luminance, shade, type RGB } from "./imageTools";

function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Small deterministic PRNG so textures don't shimmer between rebuilds. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

let noiseTile: HTMLCanvasElement | null = null;
export function getNoiseTile() {
  if (noiseTile) return noiseTile;
  const c = makeCanvas(96, 96);
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(96, 96);
  const rand = rng(7);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = rand() * 255;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  noiseTile = c;
  return c;
}

/**
 * The largest n from `lo` to `hi` for which `ok(n)` holds (it holds up to some n, and not past it; at `lo` it is taken
 * to). Sought out from a guess in growing steps, then halved down: a few tries when the guess is near, where halving
 * the whole range takes many. (Each try here measures text, which on a slow phone takes milliseconds.)
 */
function largest(ok: (n: number) => boolean, lo: number, hi: number, guess: number) {
  if (hi <= lo) return lo;
  let g = Math.min(hi, Math.max(lo + 1, Math.round(guess)));
  let step = Math.max(1, Math.round((g - lo) * 0.12));
  if (ok(g)) {
    lo = g;
    while (lo < hi) {
      const t = Math.min(hi, lo + step);
      if (!ok(t)) {
        hi = t - 1;
        break;
      }
      lo = t;
      step *= 2;
    }
  } else {
    hi = g - 1;
    while (lo < hi) {
      const t = Math.max(lo + 1, g - step);
      if (ok(t)) {
        lo = t;
        break;
      }
      hi = t - 1;
      g = t;
      step *= 2;
    }
  }
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ok(mid)) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const full = ctx.measureText(text).width;
  if (full <= max) return text;
  const fits = (n: number) => ctx.measureText(`${text.slice(0, n).trimEnd()}…`).width <= max;
  const lo = largest(fits, 0, text.length, (text.length * max) / full);
  return lo > 0 ? `${text.slice(0, lo).trimEnd()}…` : "";
}

/** A small radial "coral" mark used as the publisher device on spines. */
function drawCoralMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1.2, r * 0.13);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const len = k % 2 ? r * 0.62 : r;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.2, cy + Math.sin(a) * r * 0.2);
    ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    ctx.stroke();
    // little branch on the long arms
    if (!(k % 2)) {
      const bx = cx + Math.cos(a) * len * 0.62;
      const by = cy + Math.sin(a) * len * 0.62;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a + 0.7) * r * 0.26, by + Math.sin(a + 0.7) * r * 0.26);
      ctx.stroke();
    }
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export interface SpineSpec {
  title: string;
  author: string | null;
  color: RGB;
  /** Physical thickness and height in cm (sets the texture's aspect). */
  thickness: number;
  height: number;
  serif: string;
  mono: string;
  /** Lettering colour (CSS); default: whichever of dark or light reads on `color`. */
  ink?: string;
  /** Texture height in px (default 1024): the same layout, in fewer pixels. */
  px?: number;
}

/** Ink colour that reads on top of `bg`. */
export function inkFor(bg: RGB) {
  return luminance(bg) > 0.36 ? "rgb(24 22 20 / 0.9)" : "rgb(250 247 240 / 0.93)";
}

/**
 * Spine artwork: author at the top, title running top-to-bottom, publisher
 * mark at the foot. Letter tops point towards the front cover, as on
 * Vietnamese and English-language books.
 */
export function drawSpine(spec: SpineSpec): HTMLCanvasElement {
  // Laid out on a 1024-high spine, drawn at `px`.
  const H = 1024;
  const W = clamp(Math.round((H * spec.thickness) / spec.height), 20, 260);
  const k = (spec.px ?? H) / H;
  const c = makeCanvas(W * k, H * k);
  const ctx = c.getContext("2d")!;
  ctx.scale(k, k);

  ctx.fillStyle = css(spec.color);
  ctx.fillRect(0, 0, W, H);

  // Cloth / paper tooth.
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = ctx.createPattern(getNoiseTile(), "repeat")!;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  // Rounded-spine shading.
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, "rgb(0 0 0 / 0.26)");
  g.addColorStop(0.1, "rgb(0 0 0 / 0.06)");
  g.addColorStop(0.45, "rgb(255 255 255 / 0.06)");
  g.addColorStop(0.9, "rgb(0 0 0 / 0.06)");
  g.addColorStop(1, "rgb(0 0 0 / 0.28)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const ink = spec.ink ?? inkFor(spec.color);
  const pad = H * 0.05;
  const markR = W >= 26 ? clamp(W * 0.26, 7, 20) : 0;
  const footer = markR ? markR * 2 + pad * 0.7 : 0;

  ctx.save();
  ctx.translate(W / 2, 0);
  ctx.rotate(Math.PI / 2);
  ctx.textBaseline = "middle";
  ctx.fillStyle = ink;

  let cursor = pad;
  if (spec.author && W >= 34) {
    const size = clamp(W * 0.2, 9, 19);
    ctx.font = `500 ${size}px ${spec.mono}`;
    ctx.letterSpacing = `${(size * 0.08).toFixed(1)}px`;
    ctx.textAlign = "left";
    const text = ellipsize(ctx, spec.author.toLocaleUpperCase("vi"), H * 0.3);
    ctx.fillText(text, cursor, 0);
    cursor += ctx.measureText(text).width + H * 0.05;
    ctx.letterSpacing = "0px";
  }

  const start = cursor;
  const end = H - pad - footer;
  const avail = end - start;
  let size = clamp(W * 0.44, 11, 60);
  ctx.font = `400 ${size}px ${spec.serif}`;
  const measured = ctx.measureText(spec.title).width;
  if (measured > avail) {
    size = Math.max(10, (size * avail) / measured);
    ctx.font = `400 ${size}px ${spec.serif}`;
  }
  ctx.textAlign = "center";
  ctx.fillText(ellipsize(ctx, spec.title, avail), (start + end) / 2, size * 0.04);
  ctx.restore();

  if (markR) drawCoralMark(ctx, W / 2, H - pad - markR, markR, ink);
  return c;
}

/** Back cover: the spine colour, a little lighter, with the same tooth. */
export function drawBack(color: RGB): HTMLCanvasElement {
  const c = makeCanvas(64, 96);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = css(shade(color, 0.04));
  ctx.fillRect(0, 0, 64, 96);
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = ctx.createPattern(getNoiseTile(), "repeat")!;
  ctx.fillRect(0, 0, 64, 96);
  return c;
}

/**
 * Page block texture: fine lines along the page edges. `vertical` lines are
 * for the fore-edge face, horizontal ones for the head and tail.
 */
export function drawPageEdges(vertical: boolean): HTMLCanvasElement {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f2ede2";
  ctx.fillRect(0, 0, S, S);
  const rand = rng(vertical ? 11 : 23);
  for (let i = 0; i < 150; i++) {
    const p = rand() * S;
    ctx.fillStyle = `rgb(120 104 80 / ${0.04 + rand() * 0.12})`;
    if (vertical) ctx.fillRect(p, 0, 1, S);
    else ctx.fillRect(0, p, S, 1);
  }
  // Slight darkening towards the covers.
  const g = vertical ? ctx.createLinearGradient(0, 0, S, 0) : ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, "rgb(70 60 45 / 0.18)");
  g.addColorStop(0.08, "rgb(70 60 45 / 0)");
  g.addColorStop(0.92, "rgb(70 60 45 / 0)");
  g.addColorStop(1, "rgb(70 60 45 / 0.18)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return c;
}

/** Adds a soft hinge crease near the spine edge of a cover image. */
export function withHinge(cover: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = cover.getContext("2d")!;
  const w = cover.width;
  const x = w * 0.045;
  const g = ctx.createLinearGradient(0, 0, x * 2.2, 0);
  g.addColorStop(0, "rgb(0 0 0 / 0.16)");
  g.addColorStop(0.42, "rgb(0 0 0 / 0.02)");
  g.addColorStop(0.5, "rgb(0 0 0 / 0.14)");
  g.addColorStop(0.58, "rgb(255 255 255 / 0.06)");
  g.addColorStop(1, "rgb(255 255 255 / 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, x * 2.2, cover.height);
  return cover;
}

/* ------------------------------------------------------------------ */
/* Endpapers                                                           */
/* ------------------------------------------------------------------ */

/** The San Hô mark (`lib/coralMark.ts`), centred at (cx, cy), `r` from its centre to its arms' tips. */
export function drawSanHoMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(r, r);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = MARK_WIDTH;
  for (let k = 0; k < 4; k++) {
    ctx.save();
    ctx.rotate((k * Math.PI) / 2);
    for (const [x0, y0, qx, qy, x1, y1] of MARK_ARM) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(qx, qy, x1, y1);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(MARK_DOT.x, MARK_DOT.y, MARK_DOT.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** Colour the endpaper's mark is printed in: a warm cream, or a deeper tone on pale paper. */
function markInk(paper: RGB): RGB {
  if (luminance(paper) > 0.62) return shade(paper, -0.13);
  const cream = { r: 250, g: 240, b: 222 };
  const t = 0.72;
  return { r: paper.r + (cream.r - paper.r) * t, g: paper.g + (cream.g - paper.g) * t, b: paper.b + (cream.b - paper.b) * t };
}

/**
 * The free endpaper (the first and last leaf): paper in the book's own
 * colour with a large San Hô mark in the lower outside corner, running off
 * the fore-edge and the tail. `aspect` is the leaf's width / height. The
 * pastedown inside the boards is the same paper, plain. `logo`: the mark's
 * colour, `undefined` for the default (cream, or a deeper tone on pale
 * paper), `null` for no mark.
 */
export function drawFlyleaf(color: RGB, aspect: number, logo?: RGB | null): HTMLCanvasElement {
  const H = 400;
  const W = Math.round(H * clamp(aspect, 0.4, 1.6));
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = css(color);
  ctx.fillRect(0, 0, W, H);
  const r = 0.52 * Math.min(W, 0.75 * H);
  if (logo !== null) drawSanHoMark(ctx, W - 0.41 * r, H - 0.49 * r, r, css(logo ?? markInk(color)));
  ctx.globalAlpha = 0.06;
  ctx.fillStyle = ctx.createPattern(getNoiseTile(), "repeat")!;
  ctx.fillRect(0, 0, W, H);
  return c;
}

/**
 * An open stack's fanned fore-edge, seen from above: the leaves' edges one
 * behind another (u: from the top page's edge down to the board; v: along
 * the edge), each deeper one a little more in the shadow of those above.
 */
export function drawLeafEdges(): HTMLCanvasElement {
  const W = 256;
  const H = 32;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#efe8da";
  ctx.fillRect(0, 0, W, H);
  const rand = rng(31);
  for (let x = 0; x < W; x++) {
    if (rand() < 0.45) continue;
    ctx.fillStyle = `rgb(92 78 58 / ${(0.06 + rand() * 0.24).toFixed(3)})`;
    ctx.fillRect(x, 0, 1, H);
  }
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, "rgb(255 255 255 / 0.3)");
  g.addColorStop(0.05, "rgb(255 255 255 / 0)");
  g.addColorStop(0.45, "rgb(58 46 30 / 0.08)");
  g.addColorStop(1, "rgb(58 46 30 / 0.32)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  return c;
}

/**
 * The inside of a board, as an open hardcover shows it: the pastedown (the
 * endpaper glued down, the size of the page block) and round it the turn-in,
 * the cover cloth folded over the board's edges, which is what shows in the
 * squares around the pages. The board's rounded edge catches a little light;
 * the paper's edge throws a hairline of shadow onto the cloth. `width` ×
 * `height` is the board, `squares` the border, in cm; even all round, since
 * the two boards map it mirrored.
 */
export function drawPastedown(paper: RGB, cloth: RGB, width: number, height: number, squares: number, px = 512): HTMLCanvasElement {
  const H = px;
  const W = Math.round(H * clamp(width / height, 0.3, 2));
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d")!;
  const ix = (squares / width) * W;
  const iy = (squares / height) * H;
  ctx.fillStyle = css(cloth);
  ctx.fillRect(0, 0, W, H);
  // The edge: lighter where the board rounds over, a shade darker just inside.
  ctx.lineWidth = 2;
  ctx.strokeStyle = css(shade(cloth, -0.14));
  ctx.strokeRect(3, 3, W - 6, H - 6);
  ctx.strokeStyle = css(shade(cloth, 0.24));
  ctx.strokeRect(1, 1, W - 2, H - 2);
  ctx.save();
  ctx.shadowColor = "rgb(0 0 0 / 0.32)";
  ctx.shadowBlur = 3;
  ctx.shadowOffsetX = 0.5;
  ctx.shadowOffsetY = 0.5;
  ctx.fillStyle = css(paper);
  ctx.fillRect(ix, iy, W - 2 * ix, H - 2 * iy);
  ctx.restore();
  ctx.globalAlpha = 0.06;
  ctx.fillStyle = ctx.createPattern(getNoiseTile(), "repeat")!;
  ctx.fillRect(0, 0, W, H);
  return c;
}

/* ------------------------------------------------------------------ */
/* Back cover                                                          */
/* ------------------------------------------------------------------ */

export interface BackSpec {
  title: string;
  author: string | null;
  blurb: string;
  isbn: string | null;
  price: string | null;
  publisher: string | null;
  color: RGB;
  /** Physical width and height in cm (sets the aspect). */
  width: number;
  height: number;
  serif: string;
  mono: string;
  /** Texture height in px (default 1024): the same layout, in fewer pixels. */
  px?: number;
}

const EAN_L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const EAN_G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const EAN_R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
const EAN_PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/** EAN-13 modules ("1" = bar) for a 13-digit ISBN, or null. */
function ean13(isbn: string): string | null {
  const d = isbn.replace(/\D/g, "");
  if (d.length !== 13) return null;
  const n = [...d].map(Number);
  const parity = EAN_PARITY[n[0]];
  let bits = "101";
  for (let i = 1; i <= 6; i++) bits += (parity[i - 1] === "L" ? EAN_L : EAN_G)[n[i]];
  bits += "01010";
  for (let i = 7; i <= 12; i++) bits += EAN_R[n[i]];
  return bits + "101";
}

/**
 * Lines of `text` wrapped to `max` px, at most `limit` lines (the last ellipsized). Each line takes as many words as
 * fit (at least one), as if they were added one at a time; how many is guessed from the width of a character so far,
 * then checked, so a line costs a few measurements rather than one a word.
 */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, limit: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let perChar = 0.5 * (parseFloat(/([\d.]+)px/.exec(ctx.font)?.[1] ?? "") || 16);
  const span = (s: number, k: number) => words.slice(s, s + k).join(" ");
  const fits = (s: number, k: number) => {
    const line = span(s, k);
    const w = ctx.measureText(line).width;
    perChar = w / line.length;
    return w <= max;
  };
  /** How many words from the s-th fit on a line. */
  const count = (s: number) => {
    const room = max / perChar;
    let k = 1;
    for (let len = words[s].length; s + k < words.length && len + 1 + words[s + k].length <= room; k++) len += 1 + words[s + k].length;
    return largest((k) => fits(s, k), 1, words.length - s, k);
  };
  for (let s = 0; s < words.length; ) {
    const k = count(s);
    if (lines.length > 0 && lines.length === limit - 1) {
      // The last line: the rest, cut short where it no longer fits (which is within its first k + 1 words).
      lines.push(s + k < words.length ? ellipsize(ctx, span(s, k + 1), max) : k === 1 ? ellipsize(ctx, words[s], max) : span(s, k));
      break;
    }
    lines.push(span(s, k));
    if (lines.length >= limit) break;
    s += k;
  }
  return lines.filter(Boolean).slice(0, limit);
}

/**
 * A typeset back cover for books whose back isn't photographed on the store:
 * the blurb, the author, the publisher's mark and, when there is an ISBN, a
 * real EAN-13 barcode with the price. The spine is on the right (as seen
 * from behind), so the copy is set with a wider margin on that side.
 */
export function drawBackCover(spec: BackSpec): HTMLCanvasElement {
  // Laid out on a 1024-high cover, drawn at `px`.
  const H = 1024;
  const W = clamp(Math.round((H * spec.width) / spec.height), 420, 1024);
  const k = (spec.px ?? H) / H;
  const c = makeCanvas(W * k, H * k);
  const ctx = c.getContext("2d")!;
  ctx.scale(k, k);
  const bg = shade(spec.color, 0.03);
  ctx.fillStyle = css(bg);
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = ctx.createPattern(getNoiseTile(), "repeat")!;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  const ink = inkFor(bg);
  const left = W * 0.1;
  const right = W * 0.86;
  const width = right - left;
  ctx.fillStyle = ink;
  ctx.textBaseline = "alphabetic";

  // Title, small caps-ish in mono.
  let y = H * 0.1;
  ctx.font = `500 ${Math.round(W * 0.028)}px ${spec.mono}`;
  for (const l of wrap(ctx, spec.title.toLocaleUpperCase("vi"), width, 2)) {
    ctx.fillText(l, left, y);
    y += W * 0.042;
  }

  // Blurb.
  y += H * 0.03;
  const size = Math.round(W * 0.05);
  ctx.font = `400 ${size}px ${spec.serif}`;
  const lines = wrap(ctx, spec.blurb || spec.title, width, Math.floor((H * 0.5) / (size * 1.38)));
  for (const l of lines) {
    ctx.fillText(l, left, y + size);
    y += size * 1.38;
  }
  if (spec.author) {
    y += size * 0.9;
    ctx.font = `italic 400 ${Math.round(size * 0.92)}px ${spec.serif}`;
    ctx.fillText(`— ${spec.author}`, left, y + size);
  }

  // Foot: publisher mark on the left, barcode and price on the right.
  const foot = H * 0.9;
  drawCoralMark(ctx, left + W * 0.03, foot - W * 0.03, W * 0.03, ink);
  ctx.font = `500 ${Math.round(W * 0.026)}px ${spec.mono}`;
  ctx.fillText("SAN HÔ BOOKS", left + W * 0.075, foot - W * 0.02);
  if (spec.publisher) {
    ctx.globalAlpha = 0.72;
    ctx.font = `400 ${Math.round(W * 0.022)}px ${spec.mono}`;
    ctx.fillText(ellipsize(ctx, spec.publisher.toLocaleUpperCase("vi"), W * 0.4), left, foot + W * 0.03);
    ctx.globalAlpha = 1;
  }

  const bits = spec.isbn ? ean13(spec.isbn) : null;
  const boxW = W * 0.3;
  const boxH = W * 0.2;
  const bx = right - boxW;
  const by = foot - boxH + W * 0.04;
  if (bits) {
    ctx.fillStyle = "#fbfaf6";
    ctx.fillRect(bx, by, boxW, boxH);
    const pad = boxW * 0.08;
    const mod = (boxW - pad * 2) / bits.length;
    ctx.fillStyle = "#141210";
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] === "1") ctx.fillRect(bx + pad + i * mod, by + pad * 0.7, Math.max(1, mod), boxH * 0.62);
    }
    ctx.font = `400 ${Math.round(boxW * 0.072)}px ${spec.mono}`;
    ctx.fillText(`ISBN ${spec.isbn}`, bx + pad, by + boxH - pad * 0.45);
  }
  if (spec.price) {
    ctx.fillStyle = ink;
    ctx.font = `500 ${Math.round(W * 0.026)}px ${spec.mono}`;
    const label = `GIÁ ${spec.price}`;
    ctx.fillText(label, right - ctx.measureText(label).width, bits ? by - W * 0.02 : foot - W * 0.02);
  }
  return c;
}
