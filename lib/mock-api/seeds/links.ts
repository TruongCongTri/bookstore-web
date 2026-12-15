import type { BookLink } from "@/lib/api/contracts";

/**
 * Talks, podcasts and recordings about a book that sanhobooks.com's posts
 * don't cover, keyed by WooCommerce product id (as in `designs.ts`). San
 * Hô's own posts are matched to books automatically (an event or review
 * that names the book or links to it); add here what lives elsewhere: a
 * podcast episode, a recording of a launch on Facebook or YouTube, the
 * author's website.
 *
 *   1234: [
 *     // Tên sách
 *     { kind: "podcast", title: "Tên tập podcast", url: "https://…", date: "2025-03-14" },
 *     { kind: "event", title: "Ra mắt sách …", url: "https://facebook.com/events/…", date: "2025-03-01", place: "Hà Nội" },
 *     { kind: "video", title: "Ghi hình buổi ra mắt", url: "https://youtube.com/…" },
 *     { kind: "website", title: "Trang của tác giả", url: "https://…" },
 *   ],
 *
 * Kinds: "event" (an event San Hô hosted), "podcast", "video", "review",
 * "news", "website". Entries here are listed before the matched posts.
 */
export const BOOK_LINKS: Record<number, BookLink[]> = {};
