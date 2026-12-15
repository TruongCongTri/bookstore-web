import { drawSanHoMark, getNoiseTile } from "./canvasTextures";
import { sizeOf, type Picture } from "./imageTools";
import { siteData } from "@/lib/siteData";
import { hostOf } from "@/lib/site";

/*
 * The pages a book opens to for "Đọc thử" (Stripe Press's look-inside). Where
 * San Hô has published scans of the printed book's first pages ("Trang đọc
 * thử"), those are the pages, on the book's paper. Otherwise the pages are
 * typeset from the book's own copy as a printer would set the front matter:
 * a half-title, the imprint, the title page, then the introduction, the
 * author's note and what the press said, with running heads and folios.
 * Either way the sample ends on a right-hand page that says so, lying on
 * the rest of the book.
 */

/** What a sample needs to know about its book. */
export interface ReaderBook {
  title: string;
  subtitle: string | null;
  author: string | null;
  translator: string | null;
  publisher: string | null;
  year: string | null;
  isbn: string | null;
  pages: number | null;
  description: string[];
  aboutAuthor: string[];
  quotes: { text: string; by: string | null }[];
  /** Scans of the printed pages, in order (full-size image URLs). */
  scans: string[];
}

/** One page face: a scan, a typeset page, or blank paper. */
export type ReaderFace =
  | { kind: "blank" }
  | { kind: "scan"; src: string; folio: number }
  | { kind: "text"; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void };

export interface ReaderFonts {
  serif: string;
  mono: string;
}

// Ink near black and the secondary grey dark enough to hold up once the page is shrunk to the screen and lit.
const INK = "#110e0b";
const SOFT = "#4a443c";
export const PAPER = "#f4eee2";

/**
 * The sample's pages after the free endpaper and its blank back, in order
 * (the first is a right-hand page).
 */
export function readerFaces(book: ReaderBook, fonts: ReaderFonts, aspect: number): ReaderFace[] {
  const faces: ReaderFace[] = book.scans.length
    ? book.scans.map((src, i) => ({ kind: "scan" as const, src, folio: i + 1 }))
    : typeset(book, fonts, aspect);
  // The sample ends on a right-hand page saying so, lying on the rest of the book (a blank left page first if
  // needed, so it falls on the right: the first face here is a right-hand page).
  if (faces.length % 2 === 1) faces.push({ kind: "blank" });
  faces.push({ kind: "text", draw: (ctx, w, h) => drawEnd(ctx, w, h, book, fonts) });
  return faces;
}

/* ------------------------------------------------------------------ */
/* Typesetting                                                         */
/* ------------------------------------------------------------------ */

type Block =
  | { kind: "chapter"; text: string }
  | { kind: "para"; text: string; first?: boolean }
  | { kind: "quote"; text: string; by: string | null };

interface Line {
  text: string;
  x: number;
  y: number;
  font: string;
  color: string;
  align: "left" | "center" | "right";
  /** Justify to this width (body lines that aren't a paragraph's last). */
  justify?: number;
}

/**
 * Page geometry (in a 1000-unit-wide page; height follows the book's proportions). The text is set for the
 * screen, not for print: at the reading size a page is a few hundred pixels wide, so the type is large (about
 * 16 px there), a weight heavier than book text (the display serif's hairlines would otherwise thin to grey
 * once the page is scaled down) and generously leaded, in a measure of about 40 characters.
 */
const PW = 1000;
const MARGIN_X = 100;
const MARGIN_TOP = 140;
const MARGIN_BOTTOM = 150;
const BODY = 41;
const LEAD = 62;
/** Weights: running text, and the small mono labels (running head, folio, imprint). */
const TEXT_WEIGHT = 570;
const LABEL_WEIGHT = 600;

function typeset(book: ReaderBook, fonts: ReaderFonts, aspect: number): ReaderFace[] {
  const faces: ReaderFace[] = [];
  // Front matter.
  faces.push({ kind: "text", draw: (ctx, w, h) => drawHalfTitle(ctx, w, h, book, fonts) });
  faces.push({ kind: "text", draw: (ctx, w, h) => drawImprint(ctx, w, h, book, fonts) });
  faces.push({ kind: "text", draw: (ctx, w, h) => drawTitlePage(ctx, w, h, book, fonts) });
  faces.push({ kind: "blank" });

  // The text: introduction, about the author, what was said.
  const blocks: Block[] = [];
  if (book.description.length) {
    blocks.push({ kind: "chapter", text: "Giới thiệu" });
    book.description.forEach((t, i) => blocks.push({ kind: "para", text: t, first: i === 0 }));
  }
  if (book.aboutAuthor.length) {
    blocks.push({ kind: "chapter", text: "Về tác giả" });
    book.aboutAuthor.forEach((t, i) => blocks.push({ kind: "para", text: t, first: i === 0 }));
  }
  if (book.quotes.length) {
    blocks.push({ kind: "chapter", text: "Trích dẫn" });
    for (const q of book.quotes.slice(0, 3)) blocks.push({ kind: "quote", text: q.text, by: q.by });
  }
  // Pages are laid out on first draw (fonts are in by then), then shared by every page of the run.
  let pages: Line[][] | null = null;
  let laidFor = 0;
  const run = (k: number) => (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    if (!pages || laidFor !== h / w) {
      pages = layout(blocks, fonts, (h / w) * PW);
      laidFor = h / w;
    }
    paintLines(ctx, w, pages[k] ?? []);
    drawFolio(ctx, w, h, book, fonts, 5 + k, k % 2 === 0);
  };
  // How many pages the text takes at this page shape (each page's draw lays out the same way).
  const count = Math.min(10, measurePages(blocks, fonts, PW / Math.max(0.4, aspect)));
  for (let k = 0; k < count; k++) faces.push({ kind: "text", draw: run(k) });
  return faces;
}

function measurePages(blocks: Block[], fonts: ReaderFonts, pageH: number) {
  if (typeof document === "undefined") return 1;
  return Math.max(1, layout(blocks, fonts, pageH).length);
}

let scratch: CanvasRenderingContext2D | null = null;
function measureCtx() {
  if (!scratch) scratch = document.createElement("canvas").getContext("2d");
  return scratch!;
}

/** Flow the blocks into pages of lines (coordinates in the 1000-wide page). */
function layout(blocks: Block[], fonts: ReaderFonts, pageH: number): Line[][] {
  const ctx = measureCtx();
  const width = PW - 2 * MARGIN_X;
  const bottom = pageH - MARGIN_BOTTOM;
  const pages: Line[][] = [];
  let lines: Line[] = [];
  let y = MARGIN_TOP;
  const newPage = () => {
    pages.push(lines);
    lines = [];
    y = MARGIN_TOP;
  };
  const body = `${TEXT_WEIGHT} ${BODY}px ${fonts.serif}`;
  const italic = `italic ${TEXT_WEIGHT} ${BODY}px ${fonts.serif}`;

  for (const b of blocks) {
    if (b.kind === "chapter") {
      // Chapters open on a fresh page, a third of the way down.
      if (lines.length) newPage();
      y = MARGIN_TOP + pageH * 0.16;
      lines.push({ text: b.text, x: PW / 2, y, font: `${TEXT_WEIGHT} ${BODY * 1.7}px ${fonts.serif}`, color: INK, align: "center" });
      y += LEAD * 1.1;
      lines.push({ text: "✳", x: PW / 2, y, font: `${BODY * 0.7}px ${fonts.serif}`, color: SOFT, align: "center" });
      y += LEAD * 1.6;
      continue;
    }
    const font = b.kind === "quote" ? italic : body;
    ctx.font = font;
    const indent = b.kind === "para" && !b.first ? BODY * 1.6 : 0;
    const words = b.text.split(/\s+/).filter(Boolean);
    let line: string[] = [];
    let first = true;
    const flush = (last: boolean) => {
      if (!line.length) return;
      if (y > bottom) newPage();
      const x = MARGIN_X + (first ? indent : 0);
      lines.push({ text: line.join(" "), x, y, font, color: INK, align: "left", justify: last ? undefined : width - (first ? indent : 0) });
      y += LEAD;
      line = [];
      first = false;
    };
    for (const w of words) {
      const avail = width - (first ? indent : 0);
      const next = [...line, w].join(" ");
      if (line.length && ctx.measureText(next).width > avail) flush(false);
      line.push(w);
    }
    flush(true);
    if (b.kind === "quote" && b.by) {
      if (y > bottom) newPage();
      lines.push({ text: `— ${b.by}`, x: PW - MARGIN_X, y, font: `${LABEL_WEIGHT} ${BODY * 0.56}px ${fonts.mono}`, color: SOFT, align: "right" });
      y += LEAD;
    }
    y += LEAD * 0.35;
  }
  if (lines.length) pages.push(lines);
  return pages;
}

function paintLines(ctx: CanvasRenderingContext2D, w: number, lines: Line[]) {
  const k = w / PW;
  ctx.save();
  ctx.scale(k, k);
  ctx.textBaseline = "alphabetic";
  for (const l of lines) {
    ctx.font = l.font;
    ctx.fillStyle = l.color;
    if (l.justify) {
      // Justified: spread the line's spaces to fill the measure.
      const words = l.text.split(" ");
      const natural = words.reduce((s, word) => s + ctx.measureText(word).width, 0);
      const gap = words.length > 1 ? (l.justify - natural) / (words.length - 1) : 0;
      // Very short lines (a stray word or two) are left ragged rather than stretched.
      if (gap > BODY * 0.9) {
        ctx.textAlign = "left";
        ctx.fillText(l.text, l.x, l.y);
        continue;
      }
      let x = l.x;
      ctx.textAlign = "left";
      for (const word of words) {
        ctx.fillText(word, x, l.y);
        x += ctx.measureText(word).width + gap;
      }
    } else {
      ctx.textAlign = l.align;
      ctx.fillText(l.text, l.x, l.y);
    }
  }
  ctx.restore();
}

/** Running head (the title) and folio, outside corners. */
function drawFolio(ctx: CanvasRenderingContext2D, w: number, h: number, book: ReaderBook, fonts: ReaderFonts, folio: number, recto: boolean) {
  const k = w / PW;
  ctx.save();
  ctx.scale(k, k);
  ctx.fillStyle = SOFT;
  ctx.font = `${LABEL_WEIGHT} ${BODY * 0.5}px ${fonts.mono}`;
  ctx.textAlign = "center";
  ctx.fillText(book.title.toLocaleUpperCase("vi"), PW / 2, MARGIN_TOP * 0.55);
  ctx.textAlign = recto ? "right" : "left";
  ctx.fillText(String(folio), recto ? PW - MARGIN_X : MARGIN_X, (h / k) - MARGIN_BOTTOM * 0.45);
  ctx.restore();
}

function drawHalfTitle(ctx: CanvasRenderingContext2D, w: number, h: number, book: ReaderBook, fonts: ReaderFonts) {
  const k = w / PW;
  ctx.save();
  ctx.scale(k, k);
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  const lines = wrapTo(book.title, `${TEXT_WEIGHT} ${BODY * 1.4}px ${fonts.serif}`, PW - 2 * MARGIN_X);
  ctx.font = `${TEXT_WEIGHT} ${BODY * 1.4}px ${fonts.serif}`;
  lines.forEach((l, i) => ctx.fillText(l, PW / 2, (h / k) * 0.36 + i * BODY * 1.9));
  ctx.restore();
}

function drawImprint(ctx: CanvasRenderingContext2D, w: number, h: number, book: ReaderBook, fonts: ReaderFonts) {
  const k = w / PW;
  const H = h / k;
  ctx.save();
  ctx.scale(k, k);
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.font = `${LABEL_WEIGHT} ${BODY * 0.54}px ${fonts.mono}`;
  // The publisher of the Vietnamese edition, as the site settings name it.
  const { company } = siteData().site;
  const rows = [
    book.title.toLocaleUpperCase("vi"),
    book.author ? `Tác giả: ${book.author}` : null,
    book.translator ? `Dịch: ${book.translator}` : null,
    book.publisher ? `Nhà xuất bản: ${book.publisher}` : null,
    book.year ? `Năm xuất bản: ${book.year}` : null,
    book.pages ? `${book.pages} trang` : null,
    book.isbn ? `ISBN ${book.isbn}` : null,
    "",
    `Bản tiếng Việt © ${company.name}.`,
    "Không phần nào của cuốn sách được sao chép",
    `khi chưa có sự đồng ý bằng văn bản của ${company.shortName}.`,
  ].filter((r): r is string => r !== null);
  rows.forEach((r, i) => ctx.fillText(r, MARGIN_X, H - MARGIN_BOTTOM - (rows.length - 1 - i) * BODY * 1.15));
  ctx.restore();
}

function drawTitlePage(ctx: CanvasRenderingContext2D, w: number, h: number, book: ReaderBook, fonts: ReaderFonts) {
  const k = w / PW;
  const H = h / k;
  ctx.save();
  ctx.scale(k, k);
  ctx.textAlign = "center";
  let y = H * 0.24;
  if (book.author) {
    ctx.fillStyle = SOFT;
    ctx.font = `${LABEL_WEIGHT} ${BODY * 0.56}px ${fonts.mono}`;
    ctx.fillText(book.author.toLocaleUpperCase("vi"), PW / 2, y);
    y += BODY * 2.6;
  }
  ctx.fillStyle = INK;
  const titleFont = `${TEXT_WEIGHT} ${BODY * 2}px ${fonts.serif}`;
  ctx.font = titleFont;
  for (const l of wrapTo(book.title, titleFont, PW - 2 * MARGIN_X)) {
    ctx.fillText(l, PW / 2, y);
    y += BODY * 2.6;
  }
  if (book.subtitle) {
    const sub = `italic ${TEXT_WEIGHT} ${BODY * 0.85}px ${fonts.serif}`;
    ctx.font = sub;
    ctx.fillStyle = SOFT;
    for (const l of wrapTo(book.subtitle, sub, PW - 2 * MARGIN_X).slice(0, 3)) {
      ctx.fillText(l, PW / 2, y);
      y += BODY * 1.4;
    }
  }
  if (book.translator) {
    ctx.font = `${LABEL_WEIGHT} ${BODY * 0.5}px ${fonts.mono}`;
    ctx.fillStyle = SOFT;
    ctx.fillText(`DỊCH: ${book.translator.toLocaleUpperCase("vi")}`, PW / 2, y + BODY * 1.2);
  }
  // The publisher's mark at the foot.
  drawSanHoMark(ctx, PW / 2, H - MARGIN_BOTTOM - BODY * 1.6, BODY * 1.3, INK);
  ctx.fillStyle = INK;
  ctx.font = `${LABEL_WEIGHT} ${BODY * 0.5}px ${fonts.mono}`;
  ctx.fillText("SAN HÔ BOOKS", PW / 2, H - MARGIN_BOTTOM + BODY * 0.4);
  ctx.restore();
}

/** The last page of the sample. */
function drawEnd(ctx: CanvasRenderingContext2D, w: number, h: number, book: ReaderBook, fonts: ReaderFonts) {
  const k = w / PW;
  const H = h / k;
  ctx.save();
  ctx.scale(k, k);
  ctx.textAlign = "center";
  ctx.fillStyle = INK;
  ctx.font = `italic ${TEXT_WEIGHT} ${BODY * 1.15}px ${fonts.serif}`;
  ctx.fillText("Hết phần đọc thử", PW / 2, H * 0.42);
  ctx.fillStyle = SOFT;
  ctx.font = `${LABEL_WEIGHT} ${BODY * 0.54}px ${fonts.mono}`;
  const t = book.title.toLocaleUpperCase("vi");
  const lines = wrapTo(t, ctx.font, PW - 2 * MARGIN_X);
  lines.forEach((l, i) => ctx.fillText(l, PW / 2, H * 0.42 + BODY * 1.6 + i * BODY * 0.95));
  let y = H * 0.42 + BODY * 1.6 + lines.length * BODY * 0.95 + BODY * 0.9;
  if (book.pages) {
    ctx.fillText(`Bản in đầy đủ: ${book.pages} trang`, PW / 2, y);
    y += BODY * 0.95;
  }
  ctx.fillText(`Đọc tiếp trong sách in — ${hostOf(siteData().site.storeUrl)}`, PW / 2, y);
  drawSanHoMark(ctx, PW / 2, H - MARGIN_BOTTOM - BODY * 1.4, BODY * 1.1, SOFT);
  ctx.restore();
}

function wrapTo(text: string, font: string, max: number) {
  const ctx = measureCtx();
  ctx.font = font;
  const out: string[] = [];
  let line = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${w}` : w;
    if (line && ctx.measureText(next).width > max) {
      out.push(line);
      line = w;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/* ------------------------------------------------------------------ */
/* Painting a face onto a page canvas                                  */
/* ------------------------------------------------------------------ */

/**
 * A page canvas: paper, the face (a scan multiplied onto the paper so its
 * white takes the paper's tone, or the typeset page), the gutter's shadow on
 * the side of the spine, and a little grain.
 */
export function paintPage(face: ReaderFace, w: number, h: number, recto: boolean, scan?: Picture): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  if (face.kind === "scan" && scan) {
    // Fit the scan to the page (cover), then let its white take the paper's tone.
    const size = sizeOf(scan);
    const s = Math.max(w / size.w, h / size.h);
    const dw = size.w * s;
    const dh = size.h * s;
    // A little more contrast than the photo has: the print darkens to ink while the paper stays paper, so it
    // holds up once the page is scaled down to the screen.
    ctx.globalCompositeOperation = "multiply";
    ctx.filter = "contrast(1.3) brightness(1.06)";
    ctx.drawImage(scan, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.filter = "none";
    ctx.globalCompositeOperation = "source-over";
  } else if (face.kind === "text") {
    face.draw(ctx, w, h);
  }
  // The gutter: the page curving down into the spine.
  const g = ctx.createLinearGradient(recto ? 0 : w, 0, recto ? w * 0.09 : w * 0.91, 0);
  g.addColorStop(0, "rgba(60,45,30,0.22)");
  g.addColorStop(0.35, "rgba(60,45,30,0.07)");
  g.addColorStop(1, "rgba(60,45,30,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // The fore-edge catches a little light.
  const e = ctx.createLinearGradient(recto ? w : 0, 0, recto ? w * 0.96 : w * 0.04, 0);
  e.addColorStop(0, "rgba(255,255,255,0.18)");
  e.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = e;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = ctx.createPattern(getNoiseTile(), "repeat")!;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
  return c;
}
