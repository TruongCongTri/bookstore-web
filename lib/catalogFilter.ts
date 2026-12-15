import type { CatalogFiltersDto } from "./api/contracts";
import type { Book } from "./sanho/types";
import { siteData } from "./siteData";

/** What searching, filtering and sorting a book reads (a whole Book, or a shelf's slimmer copy of one). */
export type FilterBook = Pick<
  Book,
  "id" | "title" | "subtitle" | "englishTitle" | "author" | "translator" | "tag" | "isKids" | "storeSlug" | "comingSoon" | "inStock" | "price"
>;

/** The options for stock, price and sort (`GET /store/catalog/filters`); categories, authors and translators are read off the books. */
export type FilterOptions = CatalogFiltersDto;

/**
 * "Tìm sách": what the reader searches and filters the shelf by. It lives in
 * the page's URL (`/?q=cao&the-loai=thieu-nhi&tac-gia=gabor-mate`, and the same on
 * a shelf's page), so a filtered shelf can be shared, and Back steps through
 * earlier filters. Stock, price and sort are their options' slugs.
 */
export interface ShelfFilter {
  q: string;
  /** A category's slug (`van-hoc`), or null for every category. */
  tag: string | null;
  /** One of the books' authors, as a slug (`gabor-mate`), or null for any. */
  author: string | null;
  /** One of the books' translators, the same way. */
  translator: string | null;
  /** An availability option's slug (`con-hang`), or null for any. */
  stock: string | null;
  /** A price range's slug (`duoi-150k`), or null for any. */
  price: string | null;
  /** A sort's slug (`gia-tang`), or null for the default. */
  sort: string | null;
}

export const NO_FILTER: ShelfFilter = { q: "", tag: null, author: null, translator: null, stock: null, price: null, sort: null };

/** The options the root layout sent (browser code; the server passes its own). */
const options = (): FilterOptions => siteData().filters;

/** Lowercase, accents dropped ("Thư Quán" and "thu quan" both match). */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}

export const tagSlug = (tag: string) =>
  fold(tag)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// The URL's words for each part of the filter (Vietnamese, without accents).
const KEYS = { q: "q", tag: "the-loai", author: "tac-gia", translator: "dich-gia", stock: "tinh-trang", price: "gia", sort: "sap-xep" } as const;

/** The filter in a page's query string; an option that isn't one (any more) is left unset. */
export function filterFromSearch(search: string, opts: FilterOptions = options()): ShelfFilter {
  const p = new URLSearchParams(search);
  const known = (list: readonly { slug: string }[], v: string | null) => (v && list.some((o) => o.slug === v) ? v : null);
  const sort = known(opts.sorts, p.get(KEYS.sort));
  return {
    q: p.get(KEYS.q)?.slice(0, 80) ?? "",
    tag: p.get(KEYS.tag) || null,
    author: p.get(KEYS.author) || null,
    translator: p.get(KEYS.translator) || null,
    stock: known(opts.availability, p.get(KEYS.stock)),
    price: known(opts.priceRanges, p.get(KEYS.price)),
    sort: sort === opts.defaultSort ? null : sort,
  };
}

/** The filter as the page's query string ("" when nothing is set); other parameters are kept. */
export function searchFromFilter(f: ShelfFilter, current: string): string {
  const p = new URLSearchParams(current);
  for (const k of Object.values(KEYS)) p.delete(k);
  if (f.q.trim()) p.set(KEYS.q, f.q.trim());
  if (f.tag) p.set(KEYS.tag, f.tag);
  if (f.author) p.set(KEYS.author, f.author);
  if (f.translator) p.set(KEYS.translator, f.translator);
  if (f.stock) p.set(KEYS.stock, f.stock);
  if (f.price) p.set(KEYS.price, f.price);
  if (f.sort) p.set(KEYS.sort, f.sort);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export const sameFilter = (a: ShelfFilter, b: ShelfFilter) =>
  a.q === b.q && a.tag === b.tag && a.author === b.author && a.translator === b.translator && a.stock === b.stock && a.price === b.price && a.sort === b.sort;

/** Anything narrowing or reordering the shelf. */
export const isFiltered = (f: ShelfFilter) => !sameFilter({ ...f, q: f.q.trim() }, NO_FILTER);

/** Anything narrowing the shelf (as against only reordering it). */
const isNarrowed = (f: ShelfFilter) => !!(f.q.trim() || f.tag || f.author || f.translator || f.stock || f.price);

/** Where the book stands, as the availability options name it. */
export const stockOf = (b: FilterBook): FilterOptions["availability"][number]["match"] =>
  b.comingSoon ? "upcoming" : b.inStock ? "in_stock" : "out_of_stock";

/** Who wrote or translated a book, one name each ("Chris Hadfield, Kate Fillion" is two). */
export const namesOf = (who: string | null): string[] =>
  who
    ? who
        .split(",")
        .map((n) => n.trim())
        .filter(Boolean)
    : [];

const hasName = (who: string | null, slug: string) => namesOf(who).some((n) => tagSlug(n) === slug);

/**
 * The authors (or translators) among these books, the most books first, then by name: each name with its slug (for
 * the URL) and how many of the books it's on.
 */
export function peopleOf(books: readonly FilterBook[], key: "author" | "translator"): { name: string; slug: string; n: number }[] {
  const by = new Map<string, { name: string; slug: string; n: number }>();
  for (const b of books) {
    for (const name of namesOf(b[key])) {
      const slug = tagSlug(name);
      const had = by.get(slug);
      if (had) had.n++;
      else by.set(slug, { name, slug, n: 1 });
    }
  }
  return [...by.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "vi"));
}

/** The categories among these books, the most common first: each with its slug (for the URL) and count. */
export function categoriesOf(books: readonly FilterBook[]): { name: string; slug: string; n: number }[] {
  const by = new Map<string, number>();
  for (const b of books) by.set(b.tag, (by.get(b.tag) ?? 0) + 1);
  return [...by]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"))
    .map(([name, n]) => ({ name, slug: tagSlug(name), n }));
}

/** English words for the shelf's kinds of book, so "children" or "fiction" finds them too. */
const KIND_WORDS: Record<string, string> = {
  "Văn học": "fiction novel literature",
  "Phi hư cấu": "nonfiction",
  "Thiếu nhi": "children kids picture book",
  "Bách khoa": "children kids encyclopedia",
  "Song ngữ": "children kids bilingual",
  "Sắp ra mắt": "coming soon",
};

/**
 * Text as search words: accents folded, an apostrophe dropped ("shibu's" → "shibus"), other punctuation a space,
 * and "non-fiction" one word (so "fiction" doesn't find it).
 */
function searchWords(s: string): string[] {
  return fold(s)
    .replace(/[’']/g, "")
    .replace(/non[\s-]*fiction/g, "nonfiction")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean);
}

/**
 * What a search looks through, accents folded, worked out once per book: the
 * Vietnamese title and its subtitle, the English title, author and
 * translator, the kind of book (in Vietnamese and English), and the store's
 * own address for it.
 */
const textCache = new WeakMap<FilterBook, string>();
const textOf = (b: FilterBook) => {
  let t = textCache.get(b);
  if (t === undefined) {
    const parts = [b.title, b.subtitle, b.englishTitle, b.author, b.translator, b.tag, KIND_WORDS[b.tag], b.isKids ? KIND_WORDS["Thiếu nhi"] : null, b.storeSlug.replace(/-/g, " ")];
    // Punctuation counts as a space ("shibu's" and "shibus" both find Shibu's Tail; "101" stays a word).
    t = ` ${searchWords(parts.filter(Boolean).join(" ")).join(" ")}`;
    textCache.set(b, t);
  }
  return t;
};

const inRange = (price: number, r: FilterOptions["priceRanges"][number]) => (r.min === null || price >= r.min) && (r.max === null || price <= r.max);

/** Results already worked out, per list of books (the shelf's bar, stage, catalogue and count all ask the same). */
const results = new WeakMap<readonly FilterBook[], Map<string, number[]>>();
const RESULTS_KEPT = 32;

/**
 * The books (indices into `books`) that match, in the chosen order. With no
 * sort chosen they keep `order` (the shelf's own order) until something
 * narrows them, when the newest come first.
 */
export function matchBooks(books: readonly FilterBook[], order: readonly number[], f: ShelfFilter, opts: FilterOptions = options()): number[] {
  const key = `${f.q.trim()}|${f.tag}|${f.author}|${f.translator}|${f.stock}|${f.price}|${f.sort}|${order.join(",")}`;
  let kept = results.get(books);
  const hit = kept?.get(key);
  if (hit) return hit.slice();
  if (!kept) results.set(books, (kept = new Map()));

  // Each word the reader types must start a word of the book's text ("pat" finds "patient", "fiction" not "nonfiction").
  const words = searchWords(f.q);
  const stock = f.stock ? opts.availability.find((o) => o.slug === f.stock) : undefined;
  const range = f.price ? opts.priceRanges.find((r) => r.slug === f.price) : undefined;
  const hits = order.filter((i) => {
    const b = books[i];
    return (
      words.every((w) => textOf(b).includes(` ${w}`)) &&
      (!f.tag || tagSlug(b.tag) === f.tag) &&
      (!f.author || hasName(b.author, f.author)) &&
      (!f.translator || hasName(b.translator, f.translator)) &&
      (!stock || stockOf(b) === stock.match) &&
      (!range || inRange(b.price, range))
    );
  });
  const sort = opts.sorts.find((s) => s.slug === (f.sort ?? opts.defaultSort));
  const dir = sort?.order === "asc" ? 1 : -1;
  let cmp: ((a: number, b: number) => number) | null = null;
  if (sort?.by === "price") cmp = (a, b) => dir * (books[a].price - books[b].price);
  else if (sort?.by === "title") cmp = (a, b) => dir * books[a].title.localeCompare(books[b].title, "vi");
  // Newest (by product id): the shelf's own order stands until the reader searches or filters.
  else if (sort?.by === "newest" && (f.sort || isNarrowed(f))) cmp = (a, b) => dir * (books[a].id - books[b].id);
  const out = cmp ? hits.sort(cmp) : hits;

  if (kept.size >= RESULTS_KEPT) kept.delete(kept.keys().next().value!);
  kept.set(key, out);
  return out.slice();
}
