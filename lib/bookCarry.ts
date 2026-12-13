/*
 * A book opened from one of the shelves' pages flies from its seat there onto
 * its page's artwork panel, as one opened from the home page's shelf does.
 * The two pages draw their books in 3D scenes of their own, so the shelf's
 * page hands the book over as it goes: where its cover stood on the screen
 * and how it was turned, its colour, and two pictures of its shelf as it was
 * left. The book's page holds up the one with the book while its own scene
 * gets ready, then lets the one without it sink away as the book flies. Kept
 * in memory for a moment only: the book's page reached any other way (a link,
 * a reload, a new tab, Back) opens as before, the book rising onto its panel.
 */

/** A book handed over by a shelf's page (CSS px in the viewport). */
export interface BookCarry {
  /** The book's slug: only its page takes it. */
  slug: string;
  /** When it was handed over (`performance.now()`). */
  at: number;
  /** Its cover where it stood: centre and height, and how the book was turned (a quaternion: x, y, z, w). */
  cover: { cx: number; cy: number; h: number; quat: [number, number, number, number] };
  /** Where the shelf's canvas was. */
  rect: { x: number; y: number; w: number; h: number };
  /** The book's own colour, as the shelf read it off its cover: its page eases into it while the shelf is held up. */
  color?: { r: number; g: number; b: number };
  /** The shelf as it was left, with the book and without it (canvases as large as the shelf's drawing). */
  full: HTMLCanvasElement;
  row: HTMLCanvasElement;
}

/** How long a book handed over waits for its page. */
const FRESH_MS = 5000;

let pending: BookCarry | null = null;

/** Hand a book over to its page, about to open. */
export function carryBook(carry: BookCarry) {
  pending = carry;
}

/** The book handed over to book `slug`'s page just now, if it was (left in place until dropped: renders may repeat). */
export function peekCarry(slug: string | undefined): BookCarry | null {
  const c = pending;
  return c && slug && c.slug === slug && performance.now() - c.at < FRESH_MS ? c : null;
}

/** The book has arrived (or its page has gone). */
export function dropCarry(carry: BookCarry) {
  if (pending === carry) pending = null;
}
