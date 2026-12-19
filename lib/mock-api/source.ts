import { cacheLife, cacheTag } from "next/cache";
import type { BookLink, ImageAsset } from "@/lib/api/contracts";
import { TAGS } from "@/lib/api/cache";
import { backoff } from "@/lib/api/errors";
import type { BlogRecord, ProductRecord } from "./records";
import { COVER_COLOURS } from "./seeds/coverColours";
import { BOOK_DESIGNS, checkDesign } from "./seeds/designs";
import { ENGLISH_TITLES } from "./seeds/englishTitles";
import { BOOK_LINKS } from "./seeds/links";
import { shelfOf } from "./seeds/shelves";
import { htmlToText, isSingleBook, normalizeProduct, slugify, type RawPost, type RawProduct } from "./woo/normalize";
import { categoriesOf, normalizeBlogPost, NOT_BLOG } from "./woo/postBody";

/*
 * The stand-in backend's data: the public sanhobooks.com store (WooCommerce
 * Store API, WordPress REST API), read and cleaned up, with the seed tables
 * (seeds/) applied. A real backend would have these in its database; here
 * they are cached for a few minutes, and the webhook's tags expire them.
 */

const ORIGIN = "https://sanhobooks.com";

/** Tries at one address: the store limits how often it is read (429), and a build reads it from many workers at once. */
const TRIES = 3;

async function getJson<T>(path: string): Promise<{ data: T; totalPages: number }> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${ORIGIN}${path}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) return { data: (await res.json()) as T, totalPages: Number(res.headers.get("x-wp-totalpages") ?? 1) };
    // Asked to wait (too many reads, or busy): waited out, as `Retry-After` says, else backing off with jitter.
    if ((res.status === 429 || res.status === 503) && attempt < TRIES) {
      await res.body?.cancel();
      await new Promise((r) => setTimeout(r, backoff(attempt, res.headers.get("retry-after"), 1000, 8000)));
      continue;
    }
    throw new Error(`sanhobooks.com responded ${res.status} for ${path}`);
  }
}

/** Every single (non-bundle) book in the store, newest first, with its design, English title, shelf and links. */
export async function loadProducts(): Promise<ProductRecord[]> {
  "use cache";
  // Short, as prices and stock may change any minute (each resource's own cache is set in lib/data).
  cacheLife("offers");
  cacheTag(TAGS.books, TAGS.offers, TAGS.designs, TAGS.details, TAGS.shelves, TAGS.featured);

  const query = "per_page=100&orderby=date&order=desc";
  const first = await getJson<RawProduct[]>(`/wp-json/wc/store/v1/products?${query}&page=1`);
  const rest = await Promise.all(
    Array.from({ length: Math.min(first.totalPages, 10) - 1 }, (_, i) =>
      getJson<RawProduct[]>(`/wp-json/wc/store/v1/products?${query}&page=${i + 2}`).then((r) => r.data),
    ),
  );
  const raws = [first.data, ...rest].flat().filter(isSingleBook);
  const books = raws
    .map(normalizeProduct)
    .map(withDesign)
    .map(withCoverColours)
    .map((b) => ({ ...b, englishTitle: ENGLISH_TITLES[b.id] ?? null, shelf: shelfOf(b) }));
  uniqueSlugs(books, raws);
  for (const id of Object.keys(BOOK_DESIGNS)) {
    if (!books.some((b) => b.id === Number(id))) {
      console.warn(`lib/mock-api/seeds/designs.ts: no single book with product id ${id} in the store (not published yet, or a bundle?).`);
    }
  }
  // Articles are a nice-to-have: without them the books still have their curated links.
  const articles = await loadArticles().catch(() => [] as Article[]);
  return books.map((b) => ({ ...b, links: linksFor(b, articles) }));
}

/**
 * Book pages are addressed by title alone. Two books with one title (two
 * editions) keep apart by the older one (lower id) keeping the plain slug
 * and the other taking the note in its product name, e.g. "(Bìa dẻo)".
 */
function uniqueSlugs(books: ProductRecord[], raws: RawProduct[]) {
  const taken = new Set<string>();
  const byAge = books.map((b, i) => ({ b, raw: raws[i] })).sort((x, y) => x.b.id - y.b.id);
  for (const { b, raw } of byAge) {
    let slug = b.slug || String(b.id);
    if (taken.has(slug)) {
      const note = slugify(raw.name.match(/\(([^)]+)\)\s*$/)?.[1] ?? "");
      slug = note && !taken.has(`${slug}-${note}`) ? `${slug}-${note}` : `${slug}-${b.id}`;
    }
    taken.add(slug);
    b.slug = slug;
  }
}

/** A post on sanhobooks.com, reduced to what matching it to books needs. */
interface Article {
  kind: BookLink["kind"];
  title: string;
  url: string;
  date: string;
  place?: string;
  /** Title and body, slugified, with hyphens at both ends (for whole-word matches). */
  words: string;
  html: string;
}

const KIND_BY_CATEGORY: Record<string, BookLink["kind"]> = { "su-kien": "event", "diem-sach": "review", news: "news" };
const KIND_ORDER: BookLink["kind"][] = ["event", "podcast", "video", "review", "news", "website"];
const CITIES = ["Hà Nội", "TP. Hồ Chí Minh", "TP.HCM", "Hồ Chí Minh", "Đà Nẵng", "Huế"];

/** San Hô's events, reviews and news posts (not its policy pages). */
async function loadArticles(): Promise<Article[]> {
  "use cache";
  cacheLife("catalog");
  cacheTag(TAGS.posts);

  const [{ data: cats }, { data: posts }] = await Promise.all([
    getJson<Array<{ id: number; slug: string }>>("/wp-json/wp/v2/categories?per_page=100&_fields=id,slug"),
    getJson<Array<RawPost & { categories: number[]; content: { rendered: string } }>>(
      "/wp-json/wp/v2/posts?per_page=100&_fields=id,date,link,title,categories,content",
    ),
  ]);
  const slugOf = new Map(cats.map((c) => [c.id, c.slug]));
  const out: Article[] = [];
  for (const p of posts) {
    const kinds = p.categories.map((id) => KIND_BY_CATEGORY[slugOf.get(id) ?? ""]).filter(Boolean);
    const kind = KIND_ORDER.find((k) => kinds.includes(k));
    if (!kind) continue;
    const title = htmlToText(p.title.rendered);
    const body = htmlToText(p.content.rendered);
    let date = p.date.slice(0, 10);
    let place: string | undefined;
    if (kind === "event") {
      // The day it took place, as the post gives it ("ngày 26/06/2022", "ngày 26 tháng 06 năm 2022"), and the city.
      const d = body.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/) ?? body.match(/(\d{1,2}) tháng (\d{1,2}) năm (20\d\d)/i);
      if (d) date = `${d[3]}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}`;
      place = CITIES.find((c) => body.includes(c));
    }
    out.push({ kind, title, url: p.link, date, place, words: `-${slugify(`${title} ${body}`)}-`, html: p.content.rendered });
  }
  return out;
}

/**
 * The book's links: its curated ones, then San Hô's posts that name it (a
 * title of two words or more, matched whole) or link to its product page;
 * events first, newest first within a kind, at most six.
 */
function linksFor(book: ProductRecord, articles: Article[]): BookLink[] {
  const named = book.slug.includes("-") && book.slug.length >= 8;
  const matched = articles
    .filter((a) => (named && a.words.includes(`-${book.slug}-`)) || a.html.includes(`/${book.storeSlug}`))
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || b.date.localeCompare(a.date))
    .map(({ kind, title, url, date, place }): BookLink => ({ kind, title, url, date, ...(place ? { place } : {}) }));
  const seen = new Set<string>();
  return [...(BOOK_LINKS[book.id] ?? []), ...matched].filter((l) => !seen.has(l.url) && seen.add(l.url)).slice(0, 6);
}

/** An image given by path or URL, used as is at every size. */
export function artImage(src: string, alt: string): ImageAsset {
  return { src, width: 0, height: 0, alt, sm: src, lg: src };
}

/**
 * Applies the book's entry in `seeds/coverColours.ts`: the colours read off its cover — while that is still its
 * cover. (A book not listed there, or one with a new cover since, has none: the browser reads them itself until
 * scripts/bake-cover-colours.mjs is run again.)
 */
function withCoverColours(book: ProductRecord): ProductRecord {
  const read = COVER_COLOURS[book.id];
  return read && read.cover === book.cover.sm ? { ...book, coverColors: { edge: read.edge, main: read.main } } : book;
}

/** Applies the book's entry in `seeds/designs.ts`: its printed size, and the design itself. */
function withDesign(book: ProductRecord): ProductRecord {
  const entry = BOOK_DESIGNS[book.id];
  if (!entry) return book;
  const design = checkDesign(book.id, entry);
  const { size } = design;
  return { ...book, design, dims: size ? { w: size.width, h: size.height, t: size.spine, exact: true } : book.dims };
}

/**
 * The San Hô blog, newest first: its reviews ("Điểm sách"), news and events,
 * each whole (its body as blocks: woo/postBody.ts) — not the shop's policies
 * or its job posts, which are posts there too.
 */
export async function loadBlog(): Promise<BlogRecord[]> {
  "use cache";
  cacheLife("catalog");
  cacheTag(TAGS.posts);

  const query = "per_page=100&orderby=date&order=desc&_embed=wp:featuredmedia,wp:term&_fields=id,date,modified,slug,link,title,excerpt,content,_links,_embedded";
  const first = await getJson<RawPost[]>(`/wp-json/wp/v2/posts?${query}&page=1`);
  const rest = await Promise.all(
    Array.from({ length: Math.min(first.totalPages, 5) - 1 }, (_, i) => getJson<RawPost[]>(`/wp-json/wp/v2/posts?${query}&page=${i + 2}`).then((r) => r.data)),
  );
  return [first.data, ...rest]
    .flat()
    .filter((p) => !categoriesOf(p).some((c) => NOT_BLOG.has(c)))
    .map(normalizeBlogPost);
}
