import type { Book } from "./types";

/** The three kinds of book the home page highlights. */
export type HighlightKind = "fiction" | "nonfiction" | "children";

/**
 * The home page's highlighted books ("Sách mới & nổi bật", the tour at the
 * top): three, one of each kind, in the order they appear. The last one
 * carries the tour on to the shelf. Choose each by its book page's address,
 * the `<slug>` in `/book/<slug>`: "thu-quan-anh-trang" for the book at
 * /book/thu-quan-anh-trang.
 *
 * Leave a choice `null` and the newest book of that kind in stock takes the
 * place. So does a choice that can't be highlighted: not in the store (yet),
 * sold out, or not out yet; the server log says when that happens.
 *
 * A book's kind is its category on sanhobooks.com, else the genre in its
 * copy: fiction is Văn học, non-fiction Phi hư cấu, and a children's book is
 * Thiếu nhi (or a children's encyclopedia or bilingual book). A choice of
 * another kind is still highlighted (the log mentions it).
 */
export const HIGHLIGHTS: { kind: HighlightKind; book: string | null }[] = [
  { kind: "fiction", book: "thu-quan-anh-trang" },
  { kind: "nonfiction", book: "khi-co-the-noi-khong" },
  { kind: "children", book: "nay-loai-nguoi-mat-sap-mau-roi-nhe" },
];

const KIND_NAME: Record<HighlightKind, string> = {
  fiction: "fiction (Văn học)",
  nonfiction: "non-fiction (Phi hư cấu)",
  children: "children's (Thiếu nhi)",
};

/** Which of the three kinds a book is, if any. */
export function kindOf(b: Book): HighlightKind | null {
  if (b.isKids) return "children";
  if (b.tag === "Văn học") return "fiction";
  if (b.tag === "Phi hư cấu") return "nonfiction";
  return null;
}

/**
 * The books to highlight, in order (`books` newest first): each choice if it
 * can be, else the newest book of its kind in stock, else the newest new
 * release in stock — never the same book twice.
 */
export function pickHighlights(books: Book[]): Book[] {
  const ready = (b: Book) => b.inStock && !b.comingSoon;
  const picked: Book[] = [];
  const taken = new Set<number>();
  for (const { kind, book } of HIGHLIGHTS) {
    let pick: Book | undefined;
    if (book) {
      const b = books.find((x) => x.slug === book);
      const instead = `the newest ${KIND_NAME[kind]} book in stock is highlighted instead`;
      if (!b) console.warn(`lib/sanho/highlights.ts: no book at /book/${book}; ${instead}.`);
      else if (!ready(b)) console.warn(`lib/sanho/highlights.ts: /book/${book} is ${b.comingSoon ? "not out yet" : "sold out"}; ${instead}.`);
      else if (taken.has(b.id)) console.warn(`lib/sanho/highlights.ts: /book/${book} is chosen twice; ${instead}.`);
      else {
        if (kindOf(b) !== kind) console.warn(`lib/sanho/highlights.ts: /book/${book} isn't ${KIND_NAME[kind]} on the store; highlighted anyway.`);
        pick = b;
      }
    }
    pick ??= books.find((b) => ready(b) && !taken.has(b.id) && kindOf(b) === kind) ?? books.find((b) => ready(b) && !taken.has(b.id) && b.isNew);
    if (!pick) continue;
    picked.push(pick);
    taken.add(pick.id);
  }
  return picked;
}
