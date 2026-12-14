import type { Book } from "./sanho/types";

/** What searching, filtering and sorting a book reads (a whole Book, or a shelf's slimmer copy of one). */
export type FilterBook = Pick<
  Book,
  "id" | "title" | "subtitle" | "englishTitle" | "author" | "translator" | "tag" | "isKids" | "storeSlug" | "comingSoon" | "inStock" | "price"
>;

/**
 * "Tìm sách": what the reader searches and filters the shelf by. It lives in
 * the page's URL (`/?q=cao&the-loai=thieu-nhi&tac-gia=gabor-mate`, and the same on
 * a shelf's page), so a filtered shelf can be shared, and Back steps through
 * earlier filters.
 */
export type Stock = "all" | "inStock" | "soon" | "soldOut";
export type Price = "all" | "low" | "mid" | "high";
export type Sort = "newest" | "priceUp" | "priceDown" | "title";

export interface ShelfFilter {
  q: string;
  /** A category's slug (`van-hoc`), or null for every category. */
  tag: string | null;
  /** One of the books' authors, as a slug (`gabor-mate`), or null for any. */
  author: string | null;
  /** One of the books' translators, the same way. */
  translator: string | null;
  stock: Stock;
  price: Price;
  sort: Sort;
}

export const NO_FILTER: ShelfFilter = { q: "", tag: null, author: null, translator: null, stock: "all", price: "all", sort: "newest" };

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

// URL words (Vietnamese, without accents) for each value.
const STOCK_URL: Record<Exclude<Stock, "all">, string> = { inStock: "con-hang", soon: "sap-phat-hanh", soldOut: "het-hang" };
const PRICE_URL: Record<Exclude<Price, "all">, string> = { low: "duoi-150k", mid: "150k-250k", high: "tren-250k" };
const SORT_URL: Record<Exclude<Sort, "newest">, string> = { priceUp: "gia-tang", priceDown: "gia-giam", title: "ten" };
const KEYS = { q: "q", tag: "the-loai", author: "tac-gia", translator: "dich-gia", stock: "tinh-trang", price: "gia", sort: "sap-xep" } as const;

const back = <T extends string>(map: Record<T, string>, v: string | null): T | null =>
  (Object.keys(map) as T[]).find((k) => map[k] === v) ?? null;

export function filterFromSearch(search: string): ShelfFilter {
  const p = new URLSearchParams(search);
  return {
    q: p.get(KEYS.q)?.slice(0, 80) ?? "",
    tag: p.get(KEYS.tag) || null,
    author: p.get(KEYS.author) || null,
    translator: p.get(KEYS.translator) || null,
    stock: back(STOCK_URL, p.get(KEYS.stock)) ?? "all",
    price: back(PRICE_URL, p.get(KEYS.price)) ?? "all",
    sort: back(SORT_URL, p.get(KEYS.sort)) ?? "newest",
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
  if (f.stock !== "all") p.set(KEYS.stock, STOCK_URL[f.stock]);
  if (f.price !== "all") p.set(KEYS.price, PRICE_URL[f.price]);
  if (f.sort !== "newest") p.set(KEYS.sort, SORT_URL[f.sort]);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export const sameFilter = (a: ShelfFilter, b: ShelfFilter) =>
  a.q === b.q && a.tag === b.tag && a.author === b.author && a.translator === b.translator && a.stock === b.stock && a.price === b.price && a.sort === b.sort;

/** Anything narrowing or reordering the shelf. */
export const isFiltered = (f: ShelfFilter) => !sameFilter({ ...f, q: f.q.trim() }, NO_FILTER);

export const stockOf = (b: FilterBook): Exclude<Stock, "all"> => (b.comingSoon ? "soon" : b.inStock ? "inStock" : "soldOut");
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

export const priceOf = (b: FilterBook): Exclude<Price, "all"> => (b.price < 150000 ? "low" : b.price <= 250000 ? "mid" : "high");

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

const textCache = new WeakMap<FilterBook, string>();
/**
 * What a search looks through, accents folded: the Vietnamese title and its
 * subtitle, the English title, author and translator, the kind of book (in
 * Vietnamese and English), and the store's own address for it.
 */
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

/**
 * The books (indices into `books`) that match, in the chosen order. With no
 * sort chosen they keep `order` (the shelf's own order).
 */
export function matchBooks(books: readonly FilterBook[], order: readonly number[], f: ShelfFilter): number[] {
  // Each word the reader types must start a word of the book's text ("pat" finds "patient", "fiction" not "nonfiction").
  const words = searchWords(f.q);
  const hits = order.filter((i) => {
    const b = books[i];
    return (
      words.every((w) => textOf(b).includes(` ${w}`)) &&
      (!f.tag || tagSlug(b.tag) === f.tag) &&
      (!f.author || hasName(b.author, f.author)) &&
      (!f.translator || hasName(b.translator, f.translator)) &&
      (f.stock === "all" || stockOf(b) === f.stock) &&
      (f.price === "all" || priceOf(b) === f.price)
    );
  });
  const by: Record<Sort, ((a: number, b: number) => number) | null> = {
    newest: f.q.trim() || f.tag || f.author || f.translator || f.stock !== "all" || f.price !== "all" ? (a, b) => books[b].id - books[a].id : null,
    priceUp: (a, b) => books[a].price - books[b].price,
    priceDown: (a, b) => books[b].price - books[a].price,
    title: (a, b) => books[a].title.localeCompare(books[b].title, "vi"),
  };
  const cmp = by[f.sort];
  return cmp ? hits.sort(cmp) : hits;
}
