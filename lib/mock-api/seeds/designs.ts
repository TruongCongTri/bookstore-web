import { isHex } from "@/lib/color";
import type { DesignRecord as BookDesign } from "../records";

/**
 * Printed designs, keyed by WooCommerce product id (the number in the
 * product's edit link: `post.php?post=5921`). The book itself (title,
 * price, cover, copy) still comes from sanhobooks.com; an entry here adds
 * how the finished book looks. Every field is optional, and anything left
 * out is worked out from the cover photo. See `BookDesign` for each field.
 *
 * To add a book, copy this and fill in what the final files specify:
 *
 *   1234: {
 *     // Tên sách
 *     size: { width: 14, height: 20.5, spine: 2.4 }, // cm
 *     case: { color: "#1f3a5f", ink: "#f2ead8" },    // spine + board edges, spine lettering
 *     endpaper: { color: "#c8553d", logo: "#f6e3c4" }, // logo: null = plain endpapers
 *     pageEdges: "#c8553d",                          // only for sprayed edges
 *     art: { spine: "/books/ten-sach/spine.jpg", back: "/books/ten-sach/back.jpg" },
 *     theme: "#1f3a5f",                              // "Màu sách" page colour
 *     backdrop: "/3-1.png",                          // featured books only
 *   },
 *
 * Colours are `#rrggbb`. Artwork goes in `public/books/<slug>/`, at the
 * printed aspect ratio (the spine as a narrow upright strip).
 */
export const BOOK_DESIGNS: Record<number, BookDesign> = {
  5963: {
    // Thư Quán Ánh Trăng
    backdrop: "/3-1.png", // teal illustrated spread
  },
  5950: {
    // Cây
    backdrop: "/4.png", // leaf illustration
  },
  5933: {
    // Này Loài Người, Mất Sáp Màu Rồi Nhé!
    backdrop: "_ruot2.jpg", // swirling crayon spread
  },
  5228: {
    // Bảy Người Chồng Của Evelyn Hugo
    backdrop: "/4.png", // the green endpapers
  },
  4985: {
    // Lịch Sử Âm Nhạc Cho Trẻ Em
    backdrop: "history-of-music4", // the blue spread of musicians playing
  },
  5921: {
    // Khi Cơ Thể Nói Không. The cover is mostly white but the endpapers are
    // gold, so the colours can't be guessed from the cover. Sampled from the
    // store's photos; replace with the print spec when it's to hand.
    case: { color: "#eceae4" },
    endpaper: { color: "#f0a83e", logo: "#f7ddb0" },
    backdrop: "/2.png", // the gold endpapers
  },
};

/** Throws on a malformed entry, so a typo fails the build instead of drawing the wrong book. */
export function checkDesign(id: number, d: BookDesign): BookDesign {
  const fail = (field: string, value: unknown) => {
    throw new Error(`lib/mock-api/seeds/designs.ts, book ${id}: ${field} must be ${value}`);
  };
  const colour = (field: string, v: unknown) => {
    if (v !== undefined && !isHex(v)) fail(field, `a colour like "#f0a83e" (got ${JSON.stringify(v)})`);
  };
  const cm = (field: string, v: unknown, min: number, max: number) => {
    if (typeof v !== "number" || !(v >= min && v <= max)) fail(field, `a size in cm between ${min} and ${max} (got ${JSON.stringify(v)})`);
  };
  const path = (field: string, v: unknown) => {
    if (v !== undefined && (typeof v !== "string" || !/^(\/|https:\/\/)/.test(v))) fail(field, `a path under public/ ("/books/…") or an https:// URL`);
  };
  if (d.size) {
    cm("size.width", d.size.width, 5, 40);
    cm("size.height", d.size.height, 5, 45);
    cm("size.spine", d.size.spine, 0.2, 8);
  }
  if (d.case) {
    colour("case.color", d.case.color);
    colour("case.ink", d.case.ink);
  }
  if (d.endpaper) {
    colour("endpaper.color", d.endpaper.color);
    if (d.endpaper.logo !== null) colour("endpaper.logo", d.endpaper.logo);
  }
  colour("pageEdges", d.pageEdges);
  colour("theme", d.theme);
  path("art.spine", d.art?.spine);
  path("art.back", d.art?.back);
  return d;
}
