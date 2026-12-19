/**
 * Turns raw WooCommerce Store API products (and WordPress posts) from
 * sanhobooks.com into the clean `Book` / `Post` shapes the UI uses.
 *
 * The product copy is hand-written and inconsistent ("Tác giả:", "Người dịch:",
 * "Khổ: 14.5 x 20.5cm", emoji bullets, etc.), so every field is parsed
 * defensively and is allowed to be missing.
 */
import type { BookFormat, ImageAsset as RemoteImage } from "@/lib/api/contracts";
import type { DetailRecord as BookDetail, PostRecord as Post, ProductRecord as Book } from "../records";

/* ------------------------------------------------------------------ */
/* Raw API shapes (only the fields we read)                            */
/* ------------------------------------------------------------------ */

export interface RawImage {
  id: number;
  src: string;
  srcset?: string;
  name?: string;
  alt?: string;
}

export interface RawProduct {
  id: number;
  name: string;
  slug: string;
  permalink: string;
  short_description: string;
  description: string;
  is_in_stock: boolean;
  prices: { price: string; regular_price: string; sale_price: string };
  images: RawImage[];
  categories: { id: number; name: string; slug: string }[];
}

export interface RawPost {
  id: number;
  date: string;
  modified?: string;
  slug: string;
  link: string;
  title: { rendered: string };
  excerpt: { rendered: string };
  content?: { rendered: string };
  _embedded?: {
    "wp:featuredmedia"?: Array<{
      source_url?: string;
      alt_text?: string;
      media_details?: {
        width?: number;
        height?: number;
        sizes?: Record<string, { source_url: string; width: number; height: number }>;
      };
    }>;
    "wp:term"?: Array<Array<{ name: string; taxonomy: string; slug: string }>>;
  };
}

/* ------------------------------------------------------------------ */
/* Text helpers                                                        */
/* ------------------------------------------------------------------ */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** HTML → plain text, keeping paragraph/line breaks. */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(text)
    .normalize("NFC")
    .replace(/ /g, " ")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const lower = (s: string) => s.toLocaleLowerCase("vi");

/** Strips leading emoji / bullet characters from a line. */
const stripBullet = (line: string) => line.replace(/^[^\p{L}\p{N}]+/u, "").trim();

function isAllCaps(s: string): boolean {
  const letters = s.replace(/[^\p{L}]/gu, "");
  return letters.length > 3 && letters === letters.toLocaleUpperCase("vi") && letters !== letters.toLocaleLowerCase("vi");
}

/** "BẢY NGƯỜI CHỒNG CỦA EVELYN HUGO" → "Bảy Người Chồng Của Evelyn Hugo" */
function titleCase(s: string): string {
  return lower(s).replace(/(^|[\s(“"'‘-])(\p{L})/gu, (_, pre: string, ch: string) => pre + ch.toLocaleUpperCase("vi"));
}

function tidy(s: string): string {
  return s.replace(/\s+/g, " ").replace(/^[\s,.;:–—-]+|[\s,;:–—-]+$/g, "").trim();
}

/* ------------------------------------------------------------------ */
/* Labelled fields ("Tác giả: …")                                      */
/* ------------------------------------------------------------------ */

type FieldKey =
  | "title"
  | "author"
  | "translator"
  | "genre"
  | "year"
  | "pages"
  | "size"
  | "format"
  | "isbn"
  | "publisher"
  | "language"
  | "weight";

const FIELD_LABELS: Array<[RegExp, FieldKey]> = [
  [/^(tên sách|tiêu đề)$/, "title"],
  [/^tác giả/, "author"],
  [/^(dịch giả|người dịch|dịch)$/, "translator"],
  [/^thể loại$/, "genre"],
  [/^(năm phát hành|năm xuất bản|năm xb|phát hành|xuất bản)$/, "year"],
  [/^số trang$/, "pages"],
  [/^(khổ sách|khổ|kích thước|kích cỡ)$/, "size"],
  [/^(hình thức|loại bìa|bìa|quy cách)$/, "format"],
  [/^(mã )?isbn$/, "isbn"],
  [/^ngôn ngữ$/, "language"],
  [/^(trọng lượng|khối lượng|cân nặng)$/, "weight"],
  [/^(nhà xuất bản|nxb.*|đơn vị phát hành|nhà phát hành|công ty phát hành)$/, "publisher"],
];

export type Fields = Partial<Record<FieldKey, string>>;

export function extractFields(text: string): Fields {
  const fields: Fields = {};
  for (const raw of text.split("\n")) {
    const line = stripBullet(raw);
    const m = line.match(/^([^:]{2,40}?)\s*:\s*(.+)$/);
    if (!m) continue;
    const label = lower(m[1].trim());
    const value = m[2].trim();
    for (const [re, key] of FIELD_LABELS) {
      if (re.test(label) && !fields[key] && value) {
        fields[key] = value;
        break;
      }
    }
  }
  return fields;
}

function parseYear(v?: string): string | null {
  const m = v?.match(/\b(19|20)\d{2}\b/);
  return m ? m[0] : null;
}

function parsePages(v?: string): number | null {
  const m = v?.match(/\d{2,4}/);
  const n = m ? parseInt(m[0], 10) : NaN;
  return Number.isFinite(n) && n > 4 && n < 3000 ? n : null;
}

/** "14,5 x 20,5 cm" → { w: 14.5, h: 20.5 } */
export function parseSize(v?: string): { w: number; h: number } | null {
  const m = v?.match(/(\d+(?:[.,]\d+)?)\s*(?:cm|mm)?\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(cm|mm)?/i);
  if (!m) return null;
  let w = parseFloat(m[1].replace(",", "."));
  let h = parseFloat(m[2].replace(",", "."));
  if (m[3]?.toLowerCase() === "mm" || w > 100) {
    w /= 10;
    h /= 10;
  }
  if (!(w > 5 && w < 45 && h > 5 && h < 45)) return null;
  return { w, h };
}

/**
 * Only trusts places that describe the binding (the format field, the product
 * name, or a bullet line starting with "Bìa …"); marketing prose mentions
 * "bìa cứng" far too loosely.
 */
function parseFormat(field: string | undefined, name: string, short: string): BookFormat | null {
  const bulletLines = short
    .split("\n")
    .map(stripBullet)
    .filter((l) => /^bìa\s/i.test(l));
  const t = lower([field ?? "", name, ...bulletLines].join("\n"));
  if (/bìa\s*cứng|hardcover/.test(t)) return "hardcover";
  if (/bìa\s*(mềm|dẻo|flexi|gập)|paperback/.test(t)) return "paperback";
  return null;
}

/* ------------------------------------------------------------------ */
/* Title / author                                                      */
/* ------------------------------------------------------------------ */

const CATEGORY_SEGMENT =
  /^(sách\s+)?(thiếu nhi|văn học.*|tùy bút.*|tâm lý.*|tâm lí.*|phi hư cấu|song ngữ.*|san hô books\.?|giải .*|golden man booker|kinh điển.*|tiểu thuyết.*|truyện tranh.*)$/i;

const DASH_SPLIT = /\s+[–—|-]\s+|\s*\|\s*/;

/**
 * Splits a raw title into the short title used on spines and in the marquee,
 * plus a subtitle (the part after a dash, or a trailing "(Original Title)").
 */
export function splitTitle(raw: string, dashIsSubtitle = true): { title: string; subtitle: string | null } {
  let subtitle: string | null = null;
  let main = raw.replace(/\((tặng[^)]*|sắp phát hành|bìa[^)]*)\)/gi, "").trim();

  const parts = main.split(DASH_SPLIT).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    main = parts[0];
    if (dashIsSubtitle) subtitle = parts.slice(1).join(" – ");
  }
  // "Bệnh Nhân Người Anh (The English Patient)" → original title becomes the subtitle.
  const paren = main.match(/^(.{2,}?)\s*\(([^()]+)\)\s*$/);
  if (paren) {
    main = paren[1];
    subtitle ??= paren[2];
  }

  main = tidy(main.replace(/^sách\s+/i, "").replace(/[.]+$/, ""));
  if (isAllCaps(main)) main = titleCase(main);
  if (subtitle) {
    subtitle = tidy(subtitle);
    if (isAllCaps(subtitle)) subtitle = titleCase(subtitle);
  }
  return { title: main, subtitle: subtitle || null };
}

/** Cleans a product name into a book title (+ optional subtitle). */
export function titleFromName(name: string): { title: string; subtitle: string | null } {
  const clean = decodeEntities(name).normalize("NFC").trim();
  // "Sách X – Author – Genre – San Hô Books": the dash parts are SEO metadata, not a subtitle.
  const hasSachPrefix = /^sách\s/i.test(clean);
  let main = clean;
  if (!DASH_SPLIT.test(clean) && clean.includes(",")) {
    const segments = clean.split(",").map((s) => s.trim()).filter(Boolean);
    main = segments.find((s) => !CATEGORY_SEGMENT.test(s.replace(/^sách\s+/i, ""))) ?? segments[0];
  }
  return splitTitle(main, !hasSachPrefix);
}

function cleanAuthor(v?: string): string | null {
  if (!v) return null;
  const a = tidy(
    v
      .split(/;|\bminh ho[aạ]\b|\btranh\s*:/i)[0]
      .replace(/^(bác sĩ|bs\.?|ts\.?|pgs\.?\s*ts\.?)\s+/i, "")
      .replace(/\(.*?\)/g, ""),
  );
  return a.length > 1 && a.length < 80 ? a : null;
}

/* ------------------------------------------------------------------ */
/* Blurb                                                               */
/* ------------------------------------------------------------------ */

const SECTION_HEADING = /^(giới thiệu nội dung|nội dung cuốn sách|nội dung|giới thiệu sách|giới thiệu|mô tả sản phẩm)\s*:?\s*(.*)$/i;
const STOP_HEADING = /^(về tác giả|giới thiệu tác giả|tác giả|trang đọc thử|đọc thử|thông tin sách|lời khen|điểm nổi bật|những điều đặc biệt)/i;

function isLabelLine(line: string): boolean {
  return /^[^:]{2,40}:\s*\S/.test(line) && line.length < 140;
}

function paragraphsFrom(text: string): string[] {
  return text
    .split("\n")
    .map(stripBullet)
    .filter((l) => l.length > 0);
}

function pickBlurb(description: string, shortDescription: string): string {
  const lines = paragraphsFrom(description);
  let collected: string[] = [];

  const start = lines.findIndex((l) => SECTION_HEADING.test(l));
  if (start >= 0) {
    const inline = lines[start].match(SECTION_HEADING)?.[2];
    if (inline && inline.length > 20) collected.push(inline);
    for (const l of lines.slice(start + 1)) {
      if (STOP_HEADING.test(l) || (isAllCaps(l) && l.length < 60) || l.startsWith("#")) break;
      collected.push(l);
      if (collected.join(" ").length > 520) break;
    }
  }

  if (collected.join("").length < 80) {
    collected = [];
    for (const source of [lines, paragraphsFrom(shortDescription)]) {
      for (const l of source) {
        if (isLabelLine(l) || STOP_HEADING.test(l) || (isAllCaps(l) && l.length < 80) || l.startsWith("#")) continue;
        if (l.length < 40) continue;
        collected.push(l);
        if (collected.join(" ").length > 520) break;
      }
      if (collected.length) break;
    }
  }

  const text = collected
    // Lines without closing punctuation are usually headings; keep them readable when joined.
    .map((l) => (/[.!?…:”"»)]$/.test(l) ? l : `${l}.`))
    .join(" ")
    .replace(/(?:#[\p{L}\p{N}_]+\s*){2,}/gu, " ") // hashtag clouds
    .replace(/#([\p{L}\p{N}_]+)/gu, "$1") // a single inline #tag keeps its word
    .replace(/\s+/g, " ")
    .trim();
  return truncateAtSentence(text, 420);
}

function truncateAtSentence(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "), cut.lastIndexOf("… "));
  return end > max * 0.5 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, "") + "…";
}

/* ------------------------------------------------------------------ */
/* Detail page copy                                                    */
/* ------------------------------------------------------------------ */

type DetailSection = "description" | "audience" | "quotes" | "aboutAuthor" | "highlights" | "skip";

/** Section headings as the store writes them (in capitals, sometimes with a colon or question mark). */
const DETAIL_HEADINGS: Array<[RegExp, DetailSection]> = [
  [/^(về tác giả|giới thiệu tác giả|về các tác giả|về đồng tác giả|về hoạ sĩ|về họa sĩ|về người vẽ|tác giả)(?!\p{L})/iu, "aboutAuthor"],
  [/^(giới thiệu nội dung|nội dung cuốn sách|nội dung sách|nội dung|giới thiệu sách|giới thiệu|tóm tắt|cốt truyện)(?!\p{L})/iu, "description"],
  [/^(sách phù hợp|phù hợp với|dành cho ai|sách dành cho|ai nên đọc|đối tượng)/iu, "audience"],
  [/^(trích|lời khen|nhận xét|đánh giá|lời giới thiệu|báo chí)/iu, "quotes"],
  [/^(điểm nổi bật|những điều đặc biệt|điều đặc biệt|vì sao nên đọc|điểm đặc biệt)/iu, "highlights"],
  [/^(trang đọc thử|đọc thử|thông tin sách|thông tin sản phẩm|mô tả sản phẩm|quà tặng)/iu, "skip"],
];

/** Leading emoji and bullet marks, but not the opening quote marks of a quotation. */
const stripMarks = (line: string) => line.replace(/^[^\p{L}\p{N}“"‘'«(]+/u, "").trim();

/** A heading line: short, in capitals or a known section name, with no "label: value" after it. */
function headingOf(line: string): { section: DetailSection; rest: string } | null {
  const m = line.match(/^([^:]{3,60}?)\s*[:?]\s*(.*)$/);
  const head = (m ? m[1] : line).trim();
  const rest = m ? m[2].trim() : "";
  // "Tác giả: Seo DongWon" is a field, not the "Tác giả" section.
  if (rest && !isAllCaps(head)) return null;
  if (!rest && line.length > 70) return null;
  for (const [re, section] of DETAIL_HEADINGS) if (re.test(head)) return { section, rest };
  if (isAllCaps(head) && head.length <= 60 && !rest) return { section: "skip", rest: "" };
  return null;
}

const HASHTAGS = /(?:#[\p{L}\p{N}_]+\s*){2,}/gu;

function cleanLine(line: string) {
  return line
    .replace(HASHTAGS, " ")
    .replace(/#([\p{L}\p{N}_]+)/gu, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function capText(lines: string[], maxChars: number, maxLines: number): string[] {
  const out: string[] = [];
  let total = 0;
  for (const l of lines) {
    if (out.length >= maxLines || total >= maxChars) break;
    out.push(total + l.length > maxChars ? truncateAtSentence(l, Math.max(120, maxChars - total)) : l);
    total += l.length;
  }
  return out;
}

/** "Text.” – Name, role" → the quotation and who said it. */
function splitQuote(line: string): { text: string; by: string | null } {
  const m = line.match(/^(.{24,}?)["”»]?\s+[–—-]\s+([^–—"“”]{3,140})$/u);
  const text = (m ? m[1] : line).replace(/^["“”«»]+|["“”«»]+$/g, "").trim();
  const by = m ? m[2].replace(/[.]+$/, "").trim() : null;
  return { text, by };
}

/**
 * The detail page's copy: the description's sections ("Giới thiệu nội dung",
 * "Sách phù hợp với ai?", "Trích …", "Về tác giả", …) and the print facts
 * from "Thông tin sách" in the short description.
 */
function pickDetail(description: string, shortDescription: string, fields: Fields, blurb: string): BookDetail {
  const sections: Record<DetailSection, string[]> = { description: [], audience: [], quotes: [], aboutAuthor: [], highlights: [], skip: [] };
  let current: DetailSection | null = null;
  const loose: string[] = [];
  for (const raw of description.split("\n")) {
    const line = stripMarks(raw);
    if (!line) continue;
    const heading = headingOf(line);
    if (heading) {
      current = heading.section;
      if (heading.rest.length > 20) sections[current].push(heading.rest);
      continue;
    }
    const text = cleanLine(line);
    if (text.length < 2 || isLabelLine(text)) continue;
    if (current) sections[current].push(text);
    else loose.push(text);
  }
  // No headings at all: the prose is the description.
  if (!sections.description.length) sections.description = loose.filter((l) => l.length >= 40);

  // Print facts and selling points from the short description.
  let materials: string | null = null;
  let gift: string | null = null;
  const highlights = [...sections.highlights];
  for (const raw of shortDescription.split("\n")) {
    const star = /^\s*(⭐|🌟|✨)/u.test(raw);
    const line = cleanLine(stripMarks(raw));
    if (!line) continue;
    if (!materials && /^bìa\s/i.test(line)) materials = line;
    else if (!gift && /^(tặng kèm|quà tặng)/i.test(line)) gift = line.replace(/^quà tặng\s*:\s*/i, "");
    else if (star && line.length > 12 && !line.endsWith(":")) highlights.push(line);
  }
  const quotes = capText(sections.quotes, 1400, 4)
    .map(splitQuote)
    .filter((q) => q.text.length > 24);
  if (!sections.description.length && blurb) sections.description = [blurb];

  return {
    description: capText(sections.description, 2600, 8),
    audience: capText(sections.audience, 900, 8),
    quotes,
    aboutAuthor: capText(sections.aboutAuthor, 1600, 5),
    highlights: capText(highlights.filter((h) => !h.endsWith(":")), 600, 4),
    language: fields.language ? tidy(fields.language) : null,
    weight: fields.weight ? tidy(fields.weight) : null,
    materials,
    gift,
  };
}

/* ------------------------------------------------------------------ */
/* Images                                                              */
/* ------------------------------------------------------------------ */

interface Rendition {
  w: number;
  src: string;
}

/** Smallest rendition at least `minWidth` wide (or the largest available). */
function pickRendition(sizes: Rendition[], minWidth: number, fallback: string): string {
  return (sizes.find((s) => s.w >= minWidth) ?? sizes.at(-1))?.src ?? fallback;
}

export function toRemoteImage(raw: RawImage): RemoteImage {
  const sizes: Rendition[] = (raw.srcset ?? "")
    .split(",")
    .map((entry) => entry.trim().split(/\s+/))
    .filter((p) => p.length === 2 && p[1].endsWith("w"))
    .map(([src, w]) => ({ src, w: parseInt(w, 10) }))
    .filter((s) => Number.isFinite(s.w))
    .sort((a, b) => a.w - b.w);

  // WordPress only puts same-aspect renditions in srcset, and their file names
  // carry the pixel size ("…-768x1094.jpg"), which gives us the aspect ratio.
  let ratio = 0;
  for (const s of sizes) {
    const m = s.src.match(/-(\d+)x(\d+)\.\w+$/);
    if (m) {
      ratio = parseInt(m[2], 10) / parseInt(m[1], 10);
      break;
    }
  }
  const width = sizes.at(-1)?.w ?? 0;
  const height = width && ratio ? Math.round(width * ratio) : 0;

  return {
    src: raw.src,
    width,
    height,
    alt: decodeEntities(raw.alt || raw.name || "").normalize("NFC"),
    sm: pickRendition(sizes, 300, raw.src),
    lg: pickRendition(sizes, 768, raw.src),
  };
}

/**
 * "Trang đọc thử": the sample pages San Hô puts in a product's description,
 * after that heading — scans of the printed book's inside (title pages, the
 * first pages of the text), in reading order. The description links the
 * WordPress thumbnails ("…-212x300.jpg"); the scans themselves (about
 * 860×1210) are the same names without the size. `width`/`height` carry the
 * thumbnail's size, i.e. the page's proportions. Some descriptions put the
 * heading after the pages instead; their files are named for it
 * ("…_doc-thu4-212x300.jpg"), so those are taken wherever they are.
 */
export function pickSamplePages(html: string): RemoteImage[] {
  const text = html.normalize("NFC");
  const at = text.search(/đọc\s*thử|doc\s*thu/i);
  if (at < 0) return [];
  const pages = (from: string, named: boolean) => {
    const out: RemoteImage[] = [];
    const seen = new Set<string>();
    for (const m of from.matchAll(/<img\b[^>]*>/gi)) {
      const tag = m[0];
      const thumb = tag.match(/\bsrc="([^"]+)"/i)?.[1];
      if (!thumb || !/\/wp-content\/uploads\//.test(thumb)) continue;
      if (named && !/doc[-_]?thu/i.test(thumb.split("/").pop() ?? "")) continue;
      const full = thumb.replace(/-\d+x\d+(\.\w+)$/, "$1");
      if (seen.has(full)) continue;
      seen.add(full);
      const width = parseInt(tag.match(/\bwidth="(\d+)"/i)?.[1] ?? "0", 10) || 0;
      const height = parseInt(tag.match(/\bheight="(\d+)"/i)?.[1] ?? "0", 10) || 0;
      out.push({ src: full, width, height, alt: decodeEntities(tag.match(/\balt="([^"]*)"/i)?.[1] ?? ""), sm: thumb, lg: full });
    }
    return out;
  };
  const after = pages(text.slice(at), false);
  return (after.length ? after : pages(text, true)).slice(0, 24);
}

const FRONT_COVER = /b[iì]a[\s_-]*tr[uư][oơ]c|bia[-_]?truoc/i;
const BACK_COVER = /b[iì]a[\s_-]*sau|bia[-_]?sau/i;

function imageKey(img: RawImage) {
  return `${img.src} ${img.name ?? ""}`;
}

/* ------------------------------------------------------------------ */
/* Products                                                            */
/* ------------------------------------------------------------------ */

const KIDS_CATEGORIES = new Set(["sach-thieu-nhi", "bach-khoa-toan-thu-cho-tre-em", "sach-song-ngu"]);

const CATEGORY_TAGS: Record<string, string> = {
  "sach-van-hoc": "Văn học",
  "sach-thieu-nhi": "Thiếu nhi",
  "bach-khoa-toan-thu-cho-tre-em": "Bách khoa",
  "sach-phi-hu-cau": "Phi hư cấu",
  "sach-song-ngu": "Song ngữ",
};

/** Bundles and box sets don't read as a single book on a shelf. */
export function isSingleBook(p: RawProduct): boolean {
  const name = lower(decodeEntities(p.name));
  return p.images.length > 0 && !/combo|boxset|box set|\bbộ\s*\d+\s*(cuốn|quyển)/.test(name);
}

export function normalizeProduct(p: RawProduct): Book {
  const short = htmlToText(p.short_description ?? "");
  const desc = htmlToText(p.description ?? "");
  const fields = { ...extractFields(desc), ...extractFields(short) };

  // Title: explicit field > product name > image name (one product has an empty name).
  const fromName = titleFromName(p.name || "");
  const fromField = fields.title ? splitTitle(decodeEntities(fields.title)) : null;
  let title = fromField?.title || fromName.title;
  let subtitle = fromField?.subtitle ?? fromName.subtitle;
  if (!title) {
    const imgName = p.images.find((i) => FRONT_COVER.test(imageKey(i)))?.name ?? p.images[0]?.name ?? "";
    title = tidy(decodeEntities(imgName).split(/_|bìa/i)[0]) || "Không tên";
  }
  // Some copy starts with the bare title on its own first line, in its proper casing.
  const firstShortLine = short.split("\n")[0]?.trim() ?? "";
  if (!fromField && firstShortLine && lower(firstShortLine) === lower(title)) title = firstShortLine;
  if (subtitle && lower(subtitle) === lower(title)) subtitle = null;

  const categories = p.categories.map((c) => ({ slug: c.slug, name: decodeEntities(c.name) }));
  const catSlugs = new Set(categories.map((c) => c.slug));
  const genre = fields.genre ? tidy(fields.genre.split(/[,;–]/)[0]) : null;
  const kidsHint = lower(`${p.name} ${genre ?? ""}`);
  const isKids = [...catSlugs].some((s) => KIDS_CATEGORIES.has(s)) || /thiếu nhi|sách tranh|cho bé|trẻ em/.test(kidsHint);
  const comingSoon = catSlugs.has("sach-sap-ra-mat") || /sắp phát hành/i.test(p.name);

  const pages = parsePages(fields.pages);
  const size = parseSize(fields.size);
  const format = parseFormat(fields.format, p.name, short);

  // Images: front cover, optional back cover, the rest is a gallery.
  const seen = new Set<string>();
  const unique = p.images.filter((i) => (seen.has(i.src) ? false : (seen.add(i.src), true)));
  const coverRaw =
    unique.find((i) => FRONT_COVER.test(imageKey(i)) && !BACK_COVER.test(imageKey(i))) ?? unique[0];
  const backRaw = unique.find((i) => i !== coverRaw && BACK_COVER.test(imageKey(i))) ?? null;
  const cover = toRemoteImage(coverRaw);
  const gallery = unique.filter((i) => i !== coverRaw && i !== backRaw).map(toRemoteImage);

  // Physical dimensions (cm). Fall back to the cover's aspect ratio.
  const ratio = cover.width && cover.height ? cover.height / cover.width : 1.42;
  const h = size?.h ?? (isKids ? 24 : 20.5);
  const w = size?.w ?? Math.min(30, Math.max(10, h / ratio));
  let t: number;
  if (pages) t = isKids && pages <= 120 ? pages * 0.012 + 0.5 : pages * 0.0062 + 0.1;
  else t = isKids ? 0.9 : 2;
  t = Math.min(4.2, Math.max(0.55, t));

  const price = parseInt(p.prices.price, 10) || 0;
  const regularPrice = parseInt(p.prices.regular_price, 10) || price;

  const tag =
    categories.map((c) => CATEGORY_TAGS[c.slug]).find(Boolean) ??
    (isKids ? "Thiếu nhi" : /văn học|tiểu thuyết|truyện|tùy bút/.test(lower(`${p.name} ${genre ?? ""}`)) ? "Văn học" : null) ??
    (/tâm l[ýí]|phi hư cấu/.test(lower(`${p.name} ${genre ?? ""}`)) ? "Phi hư cấu" : null) ??
    (comingSoon ? "Sắp ra mắt" : "Sách mới");

  return {
    id: p.id,
    slug: slugify(title),
    storeSlug: p.slug,
    title,
    subtitle,
    englishTitle: null,
    author: cleanAuthor(fields.author),
    translator: cleanAuthor(fields.translator),
    genre,
    publisher: fields.publisher ? tidy(fields.publisher) : null,
    year: parseYear(fields.year),
    pages,
    isbn: fields.isbn ? tidy(fields.isbn) : null,
    format,
    tag,
    categories,
    shelf: null,
    isNew: catSlugs.has("sach-moi-phat-hanh"),
    isKids,
    comingSoon,
    inStock: p.is_in_stock,
    price,
    regularPrice,
    blurb: pickBlurb(desc, short),
    detail: pickDetail(desc, short, fields, pickBlurb(desc, short)),
    permalink: p.permalink,
    dims: { w: round1(w), h: round1(h), t: Math.round(t * 100) / 100, exact: size !== null },
    cover,
    back: backRaw ? toRemoteImage(backRaw) : null,
    gallery,
    samplePages: pickSamplePages(p.description),
    design: {},
    coverColors: null,
    links: [],
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/* ------------------------------------------------------------------ */
/* Posts                                                               */
/* ------------------------------------------------------------------ */

/** ASCII, lowercase, hyphenated: "Thư Quán Ánh Trăng" → "thu-quan-anh-trang". */
export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * An upload's address with its file name composed (NFC). Posts often give
 * their pictures' names decomposed (a letter, then its accents), which the
 * site answers with a 404; the same name composed is found.
 */
export function composedUpload(url: string): string {
  try {
    const u = new URL(url);
    u.pathname = encodeURI(decodeURI(u.pathname).normalize("NFC"));
    return u.href;
  } catch {
    return url;
  }
}

/** A WordPress slug as it reads (WordPress keeps letters beyond ASCII percent-encoded). */
function decodeSlug(slug: string): string {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

export function normalizePost(p: RawPost): Post {
  const media = p._embedded?.["wp:featuredmedia"]?.[0];
  let image: RemoteImage | null = null;
  if (media?.source_url) {
    const src = composedUpload(media.source_url);
    const sizes = Object.values(media.media_details?.sizes ?? {})
      .filter((s) => s?.source_url && s.width)
      .map((s) => ({ src: composedUpload(s.source_url), w: s.width }))
      .sort((a, b) => a.w - b.w);
    image = {
      src,
      width: media.media_details?.width ?? 0,
      height: media.media_details?.height ?? 0,
      alt: decodeEntities(media.alt_text ?? ""),
      sm: pickRendition(sizes, 300, src),
      lg: pickRendition(sizes, 768, src),
    };
  }
  const terms = (p._embedded?.["wp:term"] ?? []).flat();
  const category =
    terms.find((t) => t.taxonomy === "category" && t.slug !== "news")?.name ??
    terms.find((t) => t.taxonomy === "category")?.name ??
    null;

  return {
    id: p.id,
    slug: decodeSlug(p.slug),
    title: htmlToText(p.title.rendered),
    excerpt: truncateAtSentence(htmlToText(p.excerpt.rendered).replace(/\s*\[…\]\s*$|\s*\[&hellip;\]\s*$/, "").replace(/\n+/g, " "), 300),
    date: p.date,
    link: p.link,
    category: category ? decodeEntities(category) : null,
    image,
  };
}
