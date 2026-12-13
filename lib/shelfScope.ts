import { filterFromSearch, isFiltered, matchBooks, NO_FILTER, searchFromFilter, type FilterBook, type ShelfFilter } from "./catalogFilter";
import { booksOn, shelfBySlug, shelfPath, type Shelf, type ShelfSlug } from "./sanho/shelves";
import type { Book } from "./sanho/types";
import { shelfOrder } from "./shelf";

/*
 * A book page opened from a shelf (`/book/<slug>?tu-sach=gioi`, with the
 * shelf's search and filters when it had any) reads on through that shelf's
 * books only, in the order its 3D row stands in, and Esc goes back to the
 * shelf. Without the parameter a book page reads on through every book, as
 * the home page's shelf stands.
 */

/** The book page's query parameter naming the shelf it was opened from. */
export const SCOPE_PARAM = "tu-sach";

/**
 * A shelf's 3D row, left to right, as indices into the shelf's `books` (in
 * their `booksOn` order): every book, the first in the middle (as the home
 * page's row stands round its first book); or what a search or the filters
 * keep, in their order.
 */
export function shelfRow(books: readonly FilterBook[], filter: ShelfFilter): number[] {
  const all = shelfOrder(books.length, 0).order;
  return isFiltered(filter) ? matchBooks(books, all, filter) : all;
}

/** The shelf's page, as it was searched and filtered. */
export const shelfHref = (shelf: ShelfSlug, filter: ShelfFilter = NO_FILTER) => `${shelfPath(shelf)}${searchFromFilter(filter, "")}`;

/** A book's page, opened from shelf `shelf` (as filtered), with any other parameters (`trang`: open it to read). */
export function scopedBookHref(
  slug: string,
  shelf: ShelfSlug,
  filter: ShelfFilter = NO_FILTER,
  extra: Record<string, string> = {},
): string {
  const p = new URLSearchParams(searchFromFilter(filter, `?${SCOPE_PARAM}=${shelf}`));
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return `/book/${slug}?${p}`;
}

/** The shelf a book page was opened from, read from its query string, with the search and filters it had. */
export function scopeFromSearch(search: string): { shelf: Shelf; filter: ShelfFilter } | null {
  const slug = new URLSearchParams(search).get(SCOPE_PARAM);
  const shelf = slug ? shelfBySlug(slug) : undefined;
  return shelf ? { shelf, filter: filterFromSearch(search) } : null;
}

/**
 * The books a page opened from `shelf` reads on through, top to bottom, as
 * indices into `books`: the shelf's row as it was filtered, or the whole
 * shelf when the filter leaves out book `at` (a link edited by hand). Null
 * when book `at` isn't on the shelf at all.
 */
export function scopedStream(books: readonly Book[], shelf: Shelf, filter: ShelfFilter, at: number): number[] | null {
  const on = booksOn(shelf, books);
  const k = on.findIndex((b) => b.id === books[at]?.id);
  if (k < 0) return null;
  let row = shelfRow(on, filter);
  if (!row.includes(k)) row = shelfRow(on, NO_FILTER);
  const index = new Map(books.map((b, i) => [b.id, i]));
  return row.map((j) => index.get(on[j].id)!);
}
