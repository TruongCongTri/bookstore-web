import { cacheLife, cacheTag } from "next/cache";
import { BOOK_DESIGNS, checkDesign } from "./designs";
import { pickHighlights } from "./highlights";
import { ENGLISH_TITLES } from "./englishTitles";
import { BOOK_LINKS } from "./links";
import { shelfOf } from "./shelves";
import { htmlToText, isSingleBook, normalizeProduct, slugify, type RawPost, type RawProduct } from "./normalize";
import { categoriesOf, normalizeBlogPost, NOT_BLOG } from "./postBody";
import type { BlogPost, Book, BookLink, FeaturedEntry, HomeData, Post, RemoteImage } from "./types";

const ORIGIN = "https://sanhobooks.com";

async function getJson<T>(path: string): Promise<{ data: T; totalPages: number }> {
  const res = await fetch(`${ORIGIN}${path}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`San Hô API responded ${res.status} for ${path}`);
  return { data: (await res.json()) as T, totalPages: Number(res.headers.get("x-wp-totalpages") ?? 1) };
}

/** Every single (non-bundle) book in the store, newest first. */
export async function getBooks(): Promise<Book[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("sanho-books");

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
    .map((b) => ({ ...b, englishTitle: ENGLISH_TITLES[b.id] ?? null, shelf: shelfOf(b) }));
  uniqueSlugs(books, raws);
  // Articles are a nice-to-have: without them the books still have their curated links.
  const articles = await getArticles().catch(() => [] as Article[]);
  return books.map((b) => ({ ...b, links: linksFor(b, articles) }));
}

/**
 * Book pages are addressed by title alone. Two books with one title (two
 * editions) keep apart by the older one (lower id) keeping the plain slug
 * and the other taking the note in its product name, e.g. "(Bìa dẻo)".
 */
function uniqueSlugs(books: Book[], raws: RawProduct[]) {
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
async function getArticles(): Promise<Article[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("sanho-posts");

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
function linksFor(book: Book, articles: Article[]): BookLink[] {
  const named = book.slug.includes("-") && book.slug.length >= 8;
  const matched = articles
    .filter((a) => (named && a.words.includes(`-${book.slug}-`)) || a.html.includes(`/${book.storeSlug}`))
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || b.date.localeCompare(a.date))
    .map(({ kind, title, url, date, place }): BookLink => ({ kind, title, url, date, ...(place ? { place } : {}) }));
  const seen = new Set<string>();
  return [...(BOOK_LINKS[book.id] ?? []), ...matched].filter((l) => !seen.has(l.url) && seen.add(l.url)).slice(0, 6);
}

/** An image given by path or URL, used as is at every size. */
function artImage(src: string, alt: string): RemoteImage {
  return { src, width: 0, height: 0, alt, sm: src, lg: src };
}

/** Applies the book's entry in `designs.ts`: its printed size and artwork, and the design itself. */
function withDesign(book: Book): Book {
  const entry = BOOK_DESIGNS[book.id];
  if (!entry) return book;
  const design = checkDesign(book.id, entry);
  const { size, art } = design;
  return {
    ...book,
    design,
    dims: size ? { w: size.width, h: size.height, t: size.spine, exact: true } : book.dims,
    back: art?.back ? artImage(art.back, `${book.title} — bìa sau`) : book.back,
  };
}

/**
 * The San Hô blog, newest first: its reviews ("Điểm sách"), news and events,
 * each whole (its body as blocks: lib/sanho/postBody.ts) — not the shop's
 * policies or its job posts, which are posts there too.
 */
export async function getBlog(): Promise<BlogPost[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("sanho-posts");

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

/** Latest blog posts ("Điểm sách" reviews and news), without their bodies: the home page's reel. */
export async function getPosts(): Promise<Post[]> {
  const blog = await getBlog();
  return blog.slice(0, 6).map(({ id, slug, title, excerpt, date, link, category, image }) => ({ id, slug, title, excerpt, date, link, category, image }));
}

/** The featured book's backdrop: the design's pick, else the first landscape gallery image. */
function pickBackdrop(book: Book): RemoteImage;
function pickBackdrop(book: Book, coverFallback: false): RemoteImage | null;
function pickBackdrop(book: Book, coverFallback = true): RemoteImage | null {
  const pick = book.design.backdrop;
  const picked = pick ? book.gallery.find((img) => img.src.includes(pick)) : undefined;
  const landscape = book.gallery.find((img) => img.width > 0 && img.width > img.height * 1.15);
  return picked ?? landscape ?? book.gallery[0] ?? (coverFallback ? book.cover : null);
}

/**
 * Data for the home page. The featured books — those highlighted in
 * `highlights.ts`, one for each shelf's section of the tour — come first on
 * the shelf so the scroll tour can hand off to it seamlessly.
 */
export async function getHomeData(): Promise<HomeData> {
  // Posts are a nice-to-have; a failure there shouldn't take the page down
  // (and since the cached function threw, the failure itself isn't cached).
  const [all, posts] = await Promise.all([getBooks(), getPosts().catch(() => [] as Post[])]);

  for (const id of Object.keys(BOOK_DESIGNS)) {
    if (!all.some((b) => b.id === Number(id))) {
      console.warn(`lib/sanho/designs.ts: no single book with product id ${id} in the store (not published yet, or a bundle?).`);
    }
  }

  const highlights = pickHighlights(all);
  const featuredIds = new Set(highlights.map((h) => h.book.id));
  const books = [...highlights.map((h) => h.book), ...all.filter((b) => !featuredIds.has(b.id))];
  const featured: FeaturedEntry[] = highlights.map((h, index) => ({ index, shelf: h.shelf, backdrop: pickBackdrop(h.book) }));
  // Detail pages: the same artwork for featured books, a gallery photo for the rest (none = a plain panel).
  const backdrops = books.map((b, i) => (i < featured.length ? featured[i].backdrop : pickBackdrop(b, false)));

  return { books, featured, backdrops, posts };
}
