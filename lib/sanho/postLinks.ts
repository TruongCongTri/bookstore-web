import type { ContentRef } from "@/lib/api/contracts";
import { BLOG_PATH } from "../site";
import { shelfPath } from "./shelves";

/**
 * Where a link in a post goes on this site. The API marks each link to
 * something it serves (a book, a shelf, another post, a page, the home page)
 * with a `ref` (lib/api/contracts.ts); this says where that lives here.
 * Links without one stay links out.
 */
export function refHref(ref: ContentRef): string {
  switch (ref.type) {
    case "book":
      return `/book/${ref.slug}`;
    case "shelf":
      return shelfPath(ref.slug);
    case "post":
      return `${BLOG_PATH}/${ref.slug}`;
    case "page":
      return `/${ref.slug}`;
    case "home":
      return "/";
  }
}
