import type {
  BookDesignDto,
  BookDetailDto,
  BookOfferDto,
  BookSummaryDto,
  ContentRef,
  FeaturedDto,
  PostBlock,
  PostDetailDto,
  PostInline,
  PostSummaryDto,
  ShelfDto,
  ShelfPageDto,
} from "@/lib/api/contracts";
import type { BlogRecord, ProductRecord } from "./records";
import { artImage } from "./source";
import { pickHighlights } from "./seeds/featured";
import { POLICY_POSTS } from "./seeds/pages";
import { booksOn, labelFor, SHELF_PAGES, SHELVES, type ShelfSeed } from "./seeds/shelves";
import { slugify } from "./woo/normalize";

/*
 * The stand-in backend's records cut into the API's resources: each only
 * what its readers need (lib/api/contracts.ts).
 */

export function summaryOf(b: ProductRecord): BookSummaryDto {
  return {
    id: b.id,
    slug: b.slug,
    storeSlug: b.storeSlug,
    title: b.title,
    subtitle: b.subtitle,
    englishTitle: b.englishTitle,
    author: b.author,
    translator: b.translator,
    category: { slug: slugify(b.tag), name: b.tag },
    genre: b.genre,
    publisher: b.publisher,
    year: b.year,
    pages: b.pages,
    isbn: b.isbn,
    format: b.format,
    shelf: b.shelf,
    isKids: b.isKids,
    cover: b.cover,
  };
}

export function offerOf(b: ProductRecord): BookOfferDto {
  return {
    bookId: b.id,
    price: b.price,
    regularPrice: b.regularPrice,
    currency: "VND",
    stock: b.inStock ? "in_stock" : "out_of_stock",
    upcoming: b.comingSoon,
  };
}

/** The picture beside the book on its page: the design's pick, else the first landscape gallery photo, else the first. */
function backdropOf(b: ProductRecord) {
  const pick = b.design.backdrop;
  const picked = pick ? b.gallery.find((img) => img.src.includes(pick)) : undefined;
  const landscape = b.gallery.find((img) => img.width > 0 && img.width > img.height * 1.15);
  return picked ?? landscape ?? b.gallery[0] ?? null;
}

export function designOf(b: ProductRecord): BookDesignDto {
  const d = b.design;
  const backArt = d.art?.back;
  return {
    bookId: b.id,
    size: { width: b.dims.w, height: b.dims.h, spine: b.dims.t, exact: b.dims.exact },
    back: backArt ? { kind: "art", image: artImage(backArt, `${b.title} — bìa sau`) } : b.back ? { kind: "photo", image: b.back } : null,
    spine: d.art?.spine ?? null,
    backCopy: b.blurb,
    case: d.case ? { color: d.case.color, ink: d.case.ink ?? null } : null,
    endpaper: d.endpaper ? { color: d.endpaper.color, coral: d.endpaper.logo === null ? "none" : (d.endpaper.logo ?? null) } : null,
    pageEdges: d.pageEdges ?? null,
    theme: d.theme ?? null,
    coverColors: b.coverColors,
    backdrop: backdropOf(b),
  };
}

export function detailOf(b: ProductRecord): BookDetailDto {
  return {
    bookId: b.id,
    ...b.detail,
    gallery: b.gallery,
    samplePages: b.samplePages,
    links: b.links,
    storeUrl: b.permalink,
  };
}

/* ------------------------------------------------------------------ */
/* Shelves and the home page                                           */
/* ------------------------------------------------------------------ */

export function shelfOf(s: ShelfSeed, books: readonly ProductRecord[]): ShelfDto {
  return {
    slug: s.slug,
    name: s.name,
    title: s.title,
    english: s.english,
    motif: s.motif,
    creature: s.creature,
    tagline: s.tagline,
    kids: !!s.kids,
    bookIds: booksOn(s, books).map((b) => b.id),
  };
}

export function shelfPageOf(s: ShelfSeed, books: readonly ProductRecord[]): ShelfPageDto {
  const on = booksOn(s, books);
  const page = SHELF_PAGES[s.slug];
  return {
    ...shelfOf(s, books),
    seo: page?.seo ?? s.tagline,
    why: page?.why ?? "",
    meaning: page?.meaning ?? [],
    en: page?.en ?? null,
    colors: page?.colors ?? null,
    plate: page?.plate ?? null,
    arms: page?.arms ? { topics: Object.fromEntries(Object.entries(page.arms.topics)), free: page.arms.free } : null,
    labels: Object.fromEntries(on.map((b, i) => [String(b.id), labelFor(s.slug, b, i, on.length)])),
  };
}

export const allShelves = (books: readonly ProductRecord[]) => SHELVES.map((s) => shelfOf(s, books));

export function featuredOf(books: ProductRecord[]): FeaturedDto[] {
  return pickHighlights(books).map((h) => ({ bookId: h.book.id, shelf: h.shelf }));
}

/* ------------------------------------------------------------------ */
/* Posts                                                               */
/* ------------------------------------------------------------------ */

export function postSummaryOf(p: BlogRecord): PostSummaryDto {
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt,
    date: p.date,
    modified: p.modified,
    kind: p.kind,
    category: p.category,
    minutes: p.minutes,
    image: p.image,
    url: p.link,
  };
}

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * What a link in a post is, when it is to something the API serves: a book
 * (by its store address, `/san-pham/…` or `?product=…`), a shelf
 * (`?product_cat=sach-…`), another post, a policy, the home page.
 */
function refOf(href: string, books: readonly ProductRecord[], posts: readonly BlogRecord[]): ContentRef | undefined {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return undefined;
  }
  if (u.hostname !== "sanhobooks.com") return undefined;
  const q = u.searchParams;
  const path = u.pathname.replace(/^\/+|\/+$/g, "");

  const product = q.get("product") ?? path.match(/^san-pham\/([^/]+)$/)?.[1];
  if (product) {
    const book = books.find((b) => b.storeSlug === decode(product));
    return book ? { type: "book", slug: book.slug } : undefined;
  }
  const category = q.get("product_cat") ?? path.match(/^danh-muc-san-pham\/([^/]+)$/)?.[1];
  if (category) {
    const shelf = category.replace(/^sach-/, "");
    return SHELVES.some((s) => s.slug === shelf) ? { type: "shelf", slug: shelf } : undefined;
  }
  const id = q.get("p") ?? q.get("page_id");
  if (id || (path && !path.includes("/"))) {
    const key = id ?? decode(path);
    const post = posts.find((p) => (id ? String(p.id) === id : p.slug === key));
    if (post) return { type: "post", slug: post.slug };
    return POLICY_POSTS[key] ? { type: "page", slug: POLICY_POSTS[key] } : undefined;
  }
  return !path && ![...q.keys()].length ? { type: "home" } : undefined;
}

/** The post's body with each link's `ref`, and the books it is about: those it links to, and those whose links name it. */
export function postDetailOf(p: BlogRecord, books: readonly ProductRecord[], posts: readonly BlogRecord[]): PostDetailDto {
  const linked = new Set<string>();
  const runs = (c: PostInline[]): PostInline[] =>
    c.map((n) => {
      if (typeof n === "string" || n.t === "br") return n;
      if (n.t !== "a") return { ...n, c: runs(n.c) };
      const ref = refOf(n.href, books, posts);
      if (ref?.type === "book") linked.add(ref.slug);
      return { ...n, ...(ref ? { ref } : {}), c: runs(n.c) };
    });
  const body = p.body.map((b): PostBlock => {
    switch (b.t) {
      case "p":
      case "h":
        return { ...b, c: runs(b.c) };
      case "list":
        return { ...b, items: b.items.map(runs) };
      case "quote":
        return { ...b, c: b.c.map(runs) };
      case "figure":
        return { ...b, caption: runs(b.caption) };
      default:
        return b;
    }
  });
  const bookIds = books
    .filter((b) => linked.has(b.slug) || b.links.some((l) => l.url === p.link))
    .slice(0, 6)
    .map((b) => b.id);
  return { ...postSummaryOf(p), body, bookIds };
}
