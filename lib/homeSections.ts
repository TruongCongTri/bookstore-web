/*
 * The home page's sections in its address (`/#tim-sach`). The section on
 * screen is kept there as the reader scrolls (replaced, not pushed: no
 * history entry per section), and an address naming one opens the page
 * there. The tour's sections go by their shelves (`#tu-sach-van-hoc`, from
 * the shelf's slug); the others are fixed. The sections' elements carry these
 * as their ids, so the browser (or the router, coming from another page) has
 * the page about there before the home page's own script places it exactly.
 */

/** The fragments of the sections after the tour. */
export const HOME_ANCHORS = {
  shelf: "toan-bo-tu-sach",
  catalog: "tim-sach",
  reviews: "diem-sach",
  footer: "chan-trang",
} as const;

export type HomeAnchorSection = keyof typeof HOME_ANCHORS;

/**
 * The tour's sections' fragments, in its order: each its shelf's
 * (`tu-sach-<slug>`); a shelf the tour comes back to numbers its later
 * sections (`tu-sach-<slug>-<n>`).
 */
export function tourAnchors(shelves: readonly string[]): string[] {
  return shelves.map((slug, j) => {
    const name = `tu-sach-${slug}`;
    return shelves.indexOf(slug) === j ? name : `${name}-${j + 1}`;
  });
}

/** An address's fragment (`location.hash`): without its "#", decoded; "" for none. */
export function fragmentOf(hash: string): string {
  try {
    return decodeURIComponent(hash.replace(/^#/, ""));
  } catch {
    return "";
  }
}
