import type { FilterBook } from "@/lib/catalogFilter";
import type { ShelfSlug } from "./shelves";
import type { Book } from "./types";

/**
 * A book as a shelf's page sends it to the browser for its 3D shelf: what
 * the shelf draws (size, covers, the printed design), what its bar shows
 * (title, price) and what its search and filters read — not the book page's
 * long copy, which only the book's own page needs.
 */
export type ShelfBook = FilterBook &
  Pick<Book, "slug" | "regularPrice" | "dims" | "blurb" | "isbn" | "publisher" | "design"> & {
    cover: Pick<Book["cover"], "src" | "sm" | "lg">;
    backSm: string | null;
    /** What the book is to the shelf (its chamber, its subject…), beside its title in the strip; else its category. */
    label: string;
    /** Another shelf whose creature it wears (a Giới pick, on its category's shelf). */
    also: ShelfSlug | null;
  };

export function toShelfBook(b: Book, on: ShelfSlug, label: string | null): ShelfBook {
  return {
    id: b.id,
    slug: b.slug,
    storeSlug: b.storeSlug,
    title: b.title,
    subtitle: b.subtitle,
    englishTitle: b.englishTitle,
    author: b.author,
    translator: b.translator,
    tag: b.tag,
    isKids: b.isKids,
    comingSoon: b.comingSoon,
    inStock: b.inStock,
    price: b.price,
    regularPrice: b.regularPrice,
    dims: b.dims,
    cover: { src: b.cover.src, sm: b.cover.sm, lg: b.cover.lg },
    backSm: b.back?.sm ?? null,
    blurb: b.blurb,
    isbn: b.isbn,
    publisher: b.publisher,
    design: b.design,
    label: label ?? b.tag,
    also: b.shelf && b.shelf !== on ? b.shelf : null,
  };
}
