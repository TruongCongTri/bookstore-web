import type { ShelfSlug } from "./sanho/shelves";

/*
 * Back to the shelf. A book page (or the cart) opened from one of the
 * shelves' pages remembers that page: where it was scrolled to, and — for a
 * book — which book the reader has since read on to. Esc then goes back
 * there (the browser's Back, when this tab came from it), and the page picks
 * up where it was, that book chosen on its shelf. Kept for this tab only.
 */

const KEY = "sanho-return";

export interface ReturnMark {
  /** The page to go back to: its path and query. */
  href: string;
  /** What it is called, for "[Esc] về …" ("Tủ sách Giới"; "Tủ sách" for the page of every shelf). */
  title: string;
  /** Where it was scrolled to; null for wherever its address puts it (its books, by the #shelf-books anchor). */
  y: number | null;
  /** The shelf a book was opened from; null when it was the cart. */
  shelf: ShelfSlug | null;
  /** The book (id) to choose on that shelf once back. */
  book: number | null;
}

export function markReturn(mark: ReturnMark) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(mark));
  } catch {
    /* storage unavailable: Esc still goes to the shelf, just not back to the same place */
  }
}

export function peekReturn(): ReturnMark | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    const m = raw ? (JSON.parse(raw) as ReturnMark) : null;
    return m && typeof m.href === "string" && typeof m.title === "string" ? m : null;
  } catch {
    return null;
  }
}

export function clearReturn() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}

/** The reader has read on to book `id`: that's the one to choose on the shelf once back. */
export function returnToBook(id: number) {
  const m = peekReturn();
  if (m?.shelf && m.book !== id) markReturn({ ...m, book: id });
}

/** Arriving at `href`: the mark left on this page when a book or the cart was opened from it (taken off). */
export function takeReturn(href: string): ReturnMark | null {
  const m = peekReturn();
  if (!m || m.href !== href) return null;
  clearReturn();
  return m;
}
