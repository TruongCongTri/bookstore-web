import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import { TAGS } from "@/lib/api/cache";
import type { BookDesignDto, BookDetailDto, BookOfferDto, BookSummaryDto, FeaturedDto } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiAll, apiItemOrNull } from "@/lib/api/http";
import { isHex } from "@/lib/color";
import type { Book, BookDesign, BookDetail, HomeData, Hex } from "@/lib/sanho/types";
import { getBlogPage, getLatestPosts } from "./posts";

/*
 * The books, as the server reads them from the API: each resource cached on
 * its own (summaries and designs for an hour, offers for five minutes, a
 * book's detail until it changes), then put together into what the pages
 * send. A book's page copy (`BookDetail`) is not part of `Book`: the browser
 * fetches it when the page is read (app/api/books/[id]/detail).
 */

export async function getBookSummaries(): Promise<BookSummaryDto[]> {
  "use cache";
  cacheLife("catalog");
  cacheTag(TAGS.books);
  return apiAll<BookSummaryDto>(API.books.list);
}

export async function getOffers(): Promise<BookOfferDto[]> {
  "use cache";
  cacheLife("offers");
  cacheTag(TAGS.offers);
  return apiAll<BookOfferDto>(API.books.offers);
}

export async function getDesigns(): Promise<BookDesignDto[]> {
  "use cache";
  cacheLife("catalog");
  cacheTag(TAGS.designs);
  return apiAll<BookDesignDto>(API.books.designs);
}

export async function getFeatured(): Promise<FeaturedDto[]> {
  "use cache";
  cacheLife("catalog");
  cacheTag(TAGS.featured);
  return apiAll<FeaturedDto>(API.home.featured);
}

/** A book's page copy, photos and sample pages; null for no such book. */
export async function getBookDetail(id: number): Promise<BookDetail | null> {
  "use cache";
  cacheLife("catalog");
  cacheTag(TAGS.details, TAGS.edition(id));
  const dto = await apiItemOrNull<BookDetailDto>(API.books.detail(id));
  return dto ? detailFrom(dto) : null;
}

function detailFrom(d: BookDetailDto): BookDetail {
  return {
    bookId: d.bookId,
    description: d.description,
    audience: d.audience,
    quotes: d.quotes,
    aboutAuthor: d.aboutAuthor,
    highlights: d.highlights,
    language: d.language,
    weight: d.weight,
    materials: d.materials,
    gift: d.gift,
    gallery: d.gallery,
    samplePages: d.samplePages,
    links: d.links,
    permalink: d.storeUrl,
  };
}

const hex = (v: unknown): Hex | undefined => (isHex(v) ? (v as Hex) : undefined);

/** The API's design as the 3D book reads it; a colour that isn't one is left to the cover. */
function designFrom(d: BookDesignDto | undefined): BookDesign {
  const design: BookDesign = {};
  if (!d) return design;
  const caseColor = hex(d.case?.color);
  if (caseColor) design.case = { color: caseColor, ...(hex(d.case?.ink) ? { ink: hex(d.case?.ink) } : {}) };
  const paper = hex(d.endpaper?.color);
  if (paper) {
    const coral = d.endpaper?.coral;
    design.endpaper = { color: paper, ...(coral === "none" ? { logo: null } : hex(coral) ? { logo: hex(coral) } : {}) };
  }
  if (hex(d.pageEdges)) design.pageEdges = hex(d.pageEdges);
  if (hex(d.theme)) design.theme = hex(d.theme);
  const edge = hex(d.coverColors?.edge);
  const main = hex(d.coverColors?.main);
  if (edge && main) design.coverColors = { edge, main };
  const art = { ...(d.spine ? { spine: d.spine } : {}), ...(d.back?.kind === "art" ? { back: d.back.image.src } : {}) };
  if (art.spine || art.back) design.art = art;
  return design;
}

function bookFrom(s: BookSummaryDto, o: BookOfferDto | undefined, d: BookDesignDto | undefined): Book {
  return {
    id: s.id,
    slug: s.slug,
    storeSlug: s.storeSlug,
    title: s.title,
    subtitle: s.subtitle,
    englishTitle: s.englishTitle,
    author: s.author,
    translator: s.translator,
    genre: s.genre,
    publisher: s.publisher,
    year: s.year,
    pages: s.pages,
    isbn: s.isbn,
    format: s.format,
    tag: s.category.name,
    shelf: s.shelf,
    isKids: s.isKids,
    // No offer: shown, not sold.
    comingSoon: o?.upcoming ?? false,
    inStock: o?.stock === "in_stock",
    price: o?.price ?? 0,
    regularPrice: o?.regularPrice ?? o?.price ?? 0,
    blurb: d?.backCopy ?? "",
    dims: d
      ? { w: d.size.width, h: d.size.height, t: d.size.spine, exact: d.size.exact }
      : { w: s.isKids ? 21 : 14, h: s.isKids ? 24 : 20.5, t: s.isKids ? 0.9 : 2, exact: false },
    cover: s.cover,
    back: d?.back?.image ?? null,
    design: designFrom(d),
    backdrop: d?.backdrop ?? null,
  };
}

/**
 * Every book as the pages send it (summary, offer and design), newest first.
 * Once per request, however many components ask.
 */
export const getCatalog = cache(async (): Promise<Book[]> => {
  const [summaries, offers, designs] = await Promise.all([getBookSummaries(), getOffers(), getDesigns()]);
  const offerOf = new Map(offers.map((o) => [o.bookId, o]));
  const designOf = new Map(designs.map((d) => [d.bookId, d]));
  return summaries.map((s) => bookFrom(s, offerOf.get(s.id), designOf.get(s.id)));
});

/** A book by its page's address, or by its old address in the store. */
export async function findBook(slug: string): Promise<Book | null> {
  let key = slug;
  try {
    key = decodeURIComponent(slug);
  } catch {
    /* a malformed address finds nothing */
  }
  const books = await getCatalog();
  return books.find((b) => b.slug === key) ?? books.find((b) => b.storeSlug === key) ?? null;
}

/**
 * The home page's data. The featured books (one for each shelf's section of
 * the tour) come first on the shelf, so the tour hands off to it seamlessly;
 * each has a picture behind it on the tour (its own, else its cover).
 */
export const getHomeData = cache(async (): Promise<HomeData> => {
  // The posts are a nice-to-have: a failure there shouldn't take the page down.
  const [all, featured, posts, blog] = await Promise.all([
    getCatalog(),
    getFeatured(),
    getLatestPosts(6).catch(() => []),
    getBlogPage().catch(() => null),
  ]);
  const byId = new Map(all.map((b) => [b.id, b]));
  const picks = featured.filter((f, i) => byId.has(f.bookId) && featured.findIndex((g) => g.bookId === f.bookId) === i);
  const lead = picks.map((f) => {
    const b = byId.get(f.bookId)!;
    return { ...b, backdrop: b.backdrop ?? b.cover };
  });
  const taken = new Set(picks.map((f) => f.bookId));
  return {
    books: [...lead, ...all.filter((b) => !taken.has(b.id))],
    featured: picks.map((f, index) => ({ index, shelf: f.shelf, backdrop: lead[index].backdrop! })),
    posts,
    blog,
  };
});
