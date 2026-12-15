import type { ShelfDto } from "@/lib/api/contracts";
import type { MotifId } from "@/lib/motifs";
import { siteData } from "@/lib/siteData";
import type { Book } from "./types";

/*
 * The shelves ("tủ sách"), each with its page at `/tu-sach/<slug>`: a
 * creature of the reef (lib/motifs.ts) that says what its books are. A book's
 * own page and its place on the home shelf wear its shelf's creature; a book
 * on no shelf wears San Hô's coral. The shelves, and which books are on
 * each, come from the API (`GET /store/shelves`).
 *
 * Server code passes the shelves it read (lib/data/site.ts); browser code
 * leaves them out, and gets the ones the root layout sent (lib/siteData.ts).
 */

/** A shelf's slug, its page's address (`/tu-sach/<slug>`). */
export type ShelfSlug = string;

/** A shelf, and its books (by id) in the shelf's own order. */
export type Shelf = ShelfDto;

/** The shelves, in the reef's order (browser code). */
export const allShelves = (): readonly Shelf[] => siteData().shelves;

export const shelfBySlug = (slug: string, shelves: readonly Shelf[] = allShelves()): Shelf | undefined => shelves.find((s) => s.slug === slug);

/** Whether the book is on the shelf (a hand-picked shelf's books are on their category's shelf too). */
export const isOnShelf = (shelf: Shelf, book: Pick<Book, "id">) => shelf.bookIds.includes(book.id);

/**
 * A shelf's books in the shelf's own order, whatever order `books` comes in.
 * The shelf's page, its 3D row and a book page opened from it all go by this
 * order, so they agree on which book is next.
 */
export function booksOn<B extends Pick<Book, "id">>(shelf: Shelf, books: readonly B[]): B[] {
  const byId = new Map(books.map((b) => [b.id, b]));
  return shelf.bookIds.map((id) => byId.get(id)).filter((b): b is B => !!b);
}

/** The creature a book wears (the coral when it's on no shelf). */
export const motifOf = (book: Pick<Book, "shelf">, shelves: readonly Shelf[] = allShelves()): MotifId =>
  (book.shelf ? shelfBySlug(book.shelf, shelves)?.motif : undefined) ?? "coral";

export const shelfPath = (slug: ShelfSlug) => `/tu-sach/${slug}`;
export const SHELVES_PATH = "/tu-sach";
