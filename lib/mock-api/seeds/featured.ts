import type { ProductRecord as Book } from "../records";
import { isOnShelf, SHELVES } from "./shelves";

/**
 * The home page's highlighted books ("Sách mới & nổi bật", the tour at the
 * top): one for each shelf, each its shelf's section of the tour, in the
 * order they appear. The last one carries the tour on to the shelf. Choose
 * each by its book page's address, the `<slug>` in `/book/<slug>`:
 * "thu-quan-anh-trang" for the book at /book/thu-quan-anh-trang.
 *
 * Leave a choice `null` and the newest book in stock that wears the shelf's
 * creature takes the place. So does a choice that can't be highlighted: not
 * in the store (yet), sold out, not out yet, or not on that shelf; the
 * server log says when that happens. A shelf with nothing in stock has no
 * section.
 *
 * A Giới book is on its category's shelf too, so it can be chosen there; it
 * still wears the seahorse on its own page.
 */
export const HIGHLIGHTS: { shelf: string; book: string | null }[] = [
  { shelf: "gioi", book: "bay-nguoi-chong-cua-evelyn-hugo" },
  { shelf: "van-hoc", book: "thu-quan-anh-trang" },
  { shelf: "phi-hu-cau", book: "khi-co-the-noi-khong" },
  { shelf: "thieu-nhi", book: "nay-loai-nguoi-mat-sap-mau-roi-nhe" },
  { shelf: "song-ngu", book: "monet-s-cat" },
  { shelf: "bach-khoa", book: "lich-su-am-nhac-cho-tre-em" },
];

/** A highlighted book and the shelf whose section it is. */
export interface Highlight {
  book: Book;
  shelf: string;
}

/**
 * The books to highlight, in order (`books` newest first), each with its
 * section's shelf: each choice if it can be, else the newest book in stock
 * that wears the shelf's creature, else the newest on the shelf at all —
 * never the same book twice.
 */
export function pickHighlights(books: Book[]): Highlight[] {
  const ready = (b: Book) => b.inStock && !b.comingSoon;
  const picked: Highlight[] = [];
  const taken = new Set<number>();
  for (const { shelf: slug, book } of HIGHLIGHTS) {
    const shelf = SHELVES.find((s) => s.slug === slug);
    if (!shelf) continue;
    let pick: Book | undefined;
    if (book) {
      const b = books.find((x) => x.slug === book);
      const instead = `the newest book in stock on ${shelf.title} is highlighted instead`;
      if (!b) console.warn(`lib/mock-api/seeds/featured.ts: no book at /book/${book}; ${instead}.`);
      else if (!ready(b)) console.warn(`lib/mock-api/seeds/featured.ts: /book/${book} is ${b.comingSoon ? "not out yet" : "sold out"}; ${instead}.`);
      else if (taken.has(b.id)) console.warn(`lib/mock-api/seeds/featured.ts: /book/${book} is chosen twice; ${instead}.`);
      else if (!isOnShelf(shelf, b)) console.warn(`lib/mock-api/seeds/featured.ts: /book/${book} isn't on ${shelf.title}; ${instead}.`);
      else pick = b;
    }
    const free = (b: Book) => ready(b) && !taken.has(b.id);
    pick ??= books.find((b) => free(b) && b.shelf === slug) ?? books.find((b) => free(b) && isOnShelf(shelf, b));
    if (!pick) {
      console.warn(`lib/mock-api/seeds/featured.ts: nothing on ${shelf.title} is in stock; the tour has no section for it.`);
      continue;
    }
    picked.push({ book: pick, shelf: slug });
    taken.add(pick.id);
  }
  return picked;
}
