import type { MotifId } from "@/lib/motifs";
import type { Book } from "./types";

/*
 * The shelves ("tủ sách") San Hô Books is known for, each with its page at
 * `/tu-sach/<slug>`. A shelf is a creature of the reef (lib/motifs.ts) that
 * says what its books are: the pearl for fiction, the nautilus for
 * non-fiction, the starfish, the two fish and the octopus for children's
 * books, the seahorse for the shelf on gender. A book's own page and its
 * place on the home shelf wear its shelf's creature; a book on no shelf
 * wears San Hô's coral.
 *
 * Five shelves are the store's categories (a book's `tag`, as the home
 * page's "Thể loại" filter has them). The sixth, Giới, is hand-picked across
 * them: its books stay on their category's shelf too, but wear the seahorse.
 * This file is small and shared with the browser; the shelves' pages' long
 * copy is in `shelfPages.ts`.
 */

export const SHELF_SLUGS = ["gioi", "van-hoc", "phi-hu-cau", "thieu-nhi", "song-ngu", "bach-khoa"] as const;
export type ShelfSlug = (typeof SHELF_SLUGS)[number];

export interface Shelf {
  slug: ShelfSlug;
  /** On tabs and chips: "Văn học". */
  name: string;
  /** The page's title: "Tủ sách Văn học". */
  title: string;
  /** In English, under the title (and for searches in English). */
  english: string;
  motif: MotifId;
  /** The creature, by its Vietnamese name. */
  creature: string;
  /** What the creature says about the books, in a line. */
  tagline: string;
  /** For a category shelf: the books' `tag` (its slug is the shelf's, as the home page's filter has it). */
  tag: string | null;
  /** For a hand-picked shelf: its books, by product id, in the order they were picked. */
  picks?: readonly number[];
  /** Who it is for, when that's children (the shelves for children name each other). */
  kids?: boolean;
}

/**
 * Tủ sách Giới: books on gender — women's voices, the body and consent,
 * marriage, love between men, a woman's name put right by history. Add or
 * remove a book by its product id (the number in its sanhobooks.com admin).
 */
const GIOI_PICKS = [
  3974, // Mắt Nào Xanh Nhất — Toni Morrison: a black girl who prays for blue eyes
  4369, // Đây Là Lạc Thú — Mary Gaitskill: #MeToo, from both sides
  5228, // Bảy Người Chồng Của Evelyn Hugo — Taylor Jenkins Reid
  5197, // Hôm nay một người đàn bà hóa điên trong siêu thị — Hilma Wolitzer
  5200, // Người tình ác quỷ — Shirley Jackson: women worn down by the everyday
  4816, // Thị Lộ Chính Danh (bìa cứng) — Nguyễn Thị Lộ's name restored
  5334, // Thị Lộ Chính Danh (bìa dẻo)
  5608, // Một ngày trong đời — ChuKim: a society that assigns its children's sex
  5351, // Chặng cuối — Graham Norton: a gay man driven out of his village, coming home
] as const;

export const SHELVES: readonly Shelf[] = [
  {
    slug: "gioi",
    name: "Giới",
    title: "Tủ sách Giới",
    english: "On gender",
    motif: "seahorse",
    creature: "Cá ngựa",
    tagline: "Ở loài cá ngựa, cá bố mang thai.",
    tag: null,
    picks: GIOI_PICKS,
  },
  {
    slug: "van-hoc",
    name: "Văn học",
    title: "Tủ sách Văn học",
    english: "Fiction",
    motif: "pearl",
    creature: "Ngọc trai",
    tagline: "Một câu chuyện hay lớn lên như ngọc: từng lớp, từng lớp.",
    tag: "Văn học",
  },
  {
    slug: "phi-hu-cau",
    name: "Phi hư cấu",
    title: "Tủ sách Phi hư cấu",
    english: "Non-fiction",
    motif: "nautilus",
    creature: "Ốc anh vũ",
    tagline: "Hiểu thêm một điều là dọn sang một khoang rộng hơn.",
    tag: "Phi hư cấu",
  },
  {
    slug: "thieu-nhi",
    name: "Thiếu nhi",
    title: "Tủ sách Thiếu nhi",
    english: "Picture books",
    motif: "starfish",
    creature: "Sao biển",
    tagline: "Những ngôi sao vừa tầm mắt bé.",
    tag: "Thiếu nhi",
    kids: true,
  },
  {
    slug: "song-ngu",
    name: "Song ngữ",
    title: "Tủ sách Song ngữ",
    english: "Bilingual books",
    motif: "twofish",
    creature: "Đôi cá",
    tagline: "Hai ngôn ngữ, một câu chuyện.",
    tag: "Song ngữ",
    kids: true,
  },
  {
    slug: "bach-khoa",
    name: "Bách khoa",
    title: "Tủ sách Bách khoa",
    english: "Encyclopedias for children",
    motif: "octopus",
    creature: "Bạch tuộc",
    tagline: "Tám cánh tay, tám hướng tò mò.",
    tag: "Bách khoa",
    kids: true,
  },
];

const BY_SLUG = new Map<string, Shelf>(SHELVES.map((s) => [s.slug, s]));
const PICKED = new Map<number, ShelfSlug>(SHELVES.flatMap((s) => (s.picks ?? []).map((id) => [id, s.slug] as const)));

export const shelfBySlug = (slug: string): Shelf | undefined => BY_SLUG.get(slug);

/** Whether the book is on the shelf (a hand-picked shelf's books are on their category's shelf too). */
export const isOnShelf = (shelf: Shelf, book: Pick<Book, "id" | "tag">) =>
  shelf.picks ? shelf.picks.includes(book.id) : book.tag === shelf.tag;

/** The shelf a book wears: a hand-picked shelf first, else its category's; none (the coral) for the rest. */
export function shelfOf(book: Pick<Book, "id" | "tag">): ShelfSlug | null {
  return PICKED.get(book.id) ?? SHELVES.find((s) => s.tag !== null && s.tag === book.tag)?.slug ?? null;
}

/**
 * A shelf's books in the shelf's own order, whatever order `books` comes in:
 * a category's newest first (by product id, as "Mới nhất" sorts a search),
 * hand-picked ones as picked. The shelf's page, its 3D row and a book page
 * opened from it all go by this order, so they agree on which book is next.
 */
export function booksOn<B extends Pick<Book, "id" | "tag">>(shelf: Shelf, books: readonly B[]): B[] {
  if (!shelf.picks) return books.filter((b) => isOnShelf(shelf, b)).sort((a, b) => b.id - a.id);
  const byId = new Map(books.map((b) => [b.id, b]));
  return shelf.picks.map((id) => byId.get(id)).filter((b): b is B => !!b);
}

/** The creature a book wears (the coral when it's on no shelf). */
export const motifOf = (book: Pick<Book, "shelf">): MotifId => (book.shelf ? (BY_SLUG.get(book.shelf)?.motif ?? "coral") : "coral");

export const shelfPath = (slug: ShelfSlug) => `/tu-sach/${slug}`;
export const SHELVES_PATH = "/tu-sach";
