import { BLOG_PATH } from "../site";
import { SHELF_SLUGS, shelfPath, type ShelfSlug } from "./shelves";
import type { Book, Post } from "./types";

/** The shop's policies are posts on the blog; here they are pages of their own. */
const POLICIES: Record<string, string> = {
  "4024": "/dieu-khoan",
  "4027": "/bao-mat",
  "4029": "/doi-tra",
  "4031": "/van-chuyen",
  "dieu-khoan-su-dung": "/dieu-khoan",
  "chinh-sach-bao-mat": "/bao-mat",
  "chinh-sach-doi-tra": "/doi-tra",
  "phuong-thuc-thanh-toan-van-chuyen": "/van-chuyen",
};

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * Where a link in a post goes on this site, if it is to one of San Hô's
 * own pages that is here too: a book (by its store address, `/san-pham/…`
 * or `?product=…`), a shelf (`?product_cat=sach-…`), another post, a
 * policy, the home page. Null for everything else (it stays a link out).
 */
export function localHref(
  href: string,
  books: readonly Pick<Book, "slug" | "storeSlug">[],
  posts: readonly Pick<Post, "id" | "slug">[],
): string | null {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  if (u.hostname !== "sanhobooks.com") return null;
  const q = u.searchParams;
  const path = u.pathname.replace(/^\/+|\/+$/g, "");

  const product = q.get("product") ?? path.match(/^san-pham\/([^/]+)$/)?.[1];
  if (product) {
    const book = books.find((b) => b.storeSlug === decode(product));
    return book ? `/book/${book.slug}` : null;
  }
  const category = q.get("product_cat") ?? path.match(/^danh-muc-san-pham\/([^/]+)$/)?.[1];
  if (category) {
    const shelf = category.replace(/^sach-/, "");
    return (SHELF_SLUGS as readonly string[]).includes(shelf) ? shelfPath(shelf as ShelfSlug) : null;
  }
  const id = q.get("p") ?? q.get("page_id");
  if (id || (path && !path.includes("/"))) {
    const key = id ?? decode(path);
    const post = posts.find((p) => (id ? String(p.id) === id : p.slug === key));
    return post ? `${BLOG_PATH}/${post.slug}` : (POLICIES[key] ?? null);
  }
  return !path && ![...q.keys()].length ? "/" : null;
}
