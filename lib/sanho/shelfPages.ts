import type { ShelfPageDto } from "@/lib/api/contracts";
import { copy } from "@/lib/copy";
import { toShelfBook, type ShelfBook } from "./shelfBook";
import type { Shelf } from "./shelves";
import type { Book } from "./types";

/*
 * The shelves' pages (`/tu-sach`, `/tu-sach/<slug>`): why each shelf is the
 * creature it is, and what is on it (`GET /store/shelves/{slug}`).
 */

/** A shelf's page: the shelf, its page's copy, and what each of its books is to it. */
export type ShelfPage = ShelfPageDto;

/** What a shelf's page says besides the shelf itself. */
export type ShelfPageCopy = Pick<ShelfPageDto, "seo" | "why" | "meaning" | "en" | "colors" | "plate" | "arms">;

/**
 * A shelf's books (in its `booksOn` order) as its page sends them to its 3D
 * shelf, each with what it is to the shelf (`labels`, by book id; else its
 * category); two editions of one book on a shelf say which is which.
 */
export function shelfBooks(shelf: Shelf, books: Book[], labels: Record<string, string> = {}): ShelfBook[] {
  const sameTitle = new Map<string, number>();
  for (const b of books) sameTitle.set(b.title, (sameTitle.get(b.title) ?? 0) + 1);
  return books.map((b) => {
    const label = labels[String(b.id)] ?? b.tag;
    const edition = (sameTitle.get(b.title) ?? 0) > 1 && b.format ? copy.formats[b.format] : null;
    return toShelfBook(b, shelf.slug, edition ? `${label} · ${edition}` : label);
  });
}
