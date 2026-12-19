/**
 * The REST contract between this site and San Hô's backend: what each endpoint
 * in `endpoints.ts` returns. Field names are camelCase JSON; dates are ISO 8601;
 * money is in VND (whole đồng, which are its minor units); colours are
 * `#rrggbb`. Every response is an envelope (`ApiItem` or `ApiList`, a list
 * paged by cursor); an error is a problem document (`ApiProblem`, RFC 9457).
 * docs/api.md describes the same contract for the backend team.
 *
 * Written by hand until the backend publishes its OpenAPI spec; then these
 * types are generated from the spec (openapi-typescript) and this file goes.
 *
 * A resource carries only what its readers need: a book is split into its
 * summary (listings, search, filters), its offer (price and stock, which change
 * often), its design (the 3D book) and its detail (its page's copy, photos and
 * sample pages, fetched when the page is read).
 */

import type { MotifId } from "@/lib/motifs";

/* ------------------------------------------------------------------ */
/* Envelopes                                                           */
/* ------------------------------------------------------------------ */

export interface ApiItem<T> {
  data: T;
}

/** A page of a collection, asked for with `?limit=` (1–100) and `?cursor=` (the page before's `nextCursor`). */
export interface ApiListMeta {
  /** Where the next page starts (pass it back as `?cursor=`, as it is); null on the last page. */
  nextCursor: string | null;
  /** How many items a page holds (`?limit=`, or the default). */
  limit: number;
}

export interface ApiList<T> {
  data: T[];
  meta: ApiListMeta;
}

/** An error (RFC 9457 problem details, `application/problem+json`). */
export interface ApiProblem {
  /** A URI naming the kind of problem, or "about:blank". */
  type: string;
  title: string;
  status: number;
  detail?: string;
  /** Machine-readable, e.g. "BOOK_NOT_FOUND". */
  code?: string;
  /** The request's id (echoed from `X-Request-Id`), for the logs. */
  requestId?: string;
}

/* ------------------------------------------------------------------ */
/* Shared values                                                       */
/* ------------------------------------------------------------------ */

/** A colour as `#rrggbb` (or `#rgb`). */
export type Hex = `#${string}`;

/** A picture, with the renditions the site uses. */
export interface ImageAsset {
  /** Full-size original. */
  src: string;
  /** Pixel size of the original when known, else 0. */
  width: number;
  height: number;
  alt: string;
  /** A rendition at least 300px wide (thumbnails, colour sampling). */
  sm: string;
  /** A rendition at least 768px wide (the 3D cover). */
  lg: string;
}

export type BookFormat = "paperback" | "hardcover";

/** Something about a book elsewhere: an event, a podcast episode, a recording, a review or news post, a website. */
export interface BookLink {
  kind: "event" | "podcast" | "video" | "review" | "news" | "website";
  title: string;
  url: string;
  /** When it happened (events) or was published, `YYYY-MM-DD`. */
  date?: string;
  /** Where an event took place, e.g. "Hà Nội". */
  place?: string;
}

/** What a post is (a review that is also news is a review). */
export type PostKind = "review" | "event" | "release" | "promotion" | "news";

/** What a link points at when it is something this API serves: the site opens its own page for it. */
export type ContentRef = { type: "book" | "shelf" | "post" | "page"; slug: string } | { type: "home" };

/**
 * Running text in a post: words, bold and italic runs, links (absolute URLs;
 * `ref` when it is to a book, shelf, post or page of the API's) and line breaks.
 */
export type PostInline =
  string | { t: "b" | "i"; c: PostInline[] } | { t: "a"; href: string; ref?: ContentRef; c: PostInline[] } | { t: "br" };

/** A picture in a post; width and height are 0 when unknown. */
export interface PostImage {
  src: string;
  width: number;
  height: number;
  alt: string;
}

/** A post's body as blocks. */
export type PostBlock =
  | { t: "p"; c: PostInline[] }
  /** A section heading; `minor` for the lesser ones. */
  | { t: "h"; minor: boolean; c: PostInline[] }
  | { t: "list"; ordered: boolean; items: PostInline[][] }
  | { t: "quote"; c: PostInline[][] }
  | { t: "figure"; image: PostImage; caption: PostInline[] }
  | { t: "audio"; src: string };

/* ------------------------------------------------------------------ */
/* Books                                                               */
/* ------------------------------------------------------------------ */

/** `GET /store/books`, `GET /store/books/{id}`: a book as listings, search and the filters read it. */
export interface BookSummaryDto {
  id: number;
  /** The book page's address: `/book/{slug}` (the title alone). */
  slug: string;
  /** The product's slug in the store (old addresses redirect from it). */
  storeSlug: string;
  title: string;
  subtitle: string | null;
  /** Its English title (the original's, or its English edition's), searched too. */
  englishTitle: string | null;
  /** One or more names, comma-separated. */
  author: string | null;
  translator: string | null;
  /** The shop category it is filed under (the "Thể loại" filter). */
  category: { slug: string; name: string };
  genre: string | null;
  publisher: string | null;
  year: string | null;
  pages: number | null;
  isbn: string | null;
  format: BookFormat | null;
  /** The shelf it wears (`/tu-sach/{slug}`); null for none. */
  shelf: string | null;
  isKids: boolean;
  /** Its main product picture (listings, link previews). */
  cover: ImageAsset;
}

/** `GET /store/books/offers`: price and stock. Short-lived: cached for minutes, not hours. */
export interface BookOfferDto {
  bookId: number;
  price: number;
  /** Before any discount (equal to `price` without one). */
  regularPrice: number;
  currency: "VND";
  stock: "in_stock" | "out_of_stock";
  /** Not out yet ("Sắp phát hành"): shown, not sold. */
  upcoming: boolean;
}

/**
 * `GET /store/books/designs`, `GET /store/books/{id}/design`: the book as printed, which
 * the 3D book is drawn from. Its front cover is the summary's `cover`. Every
 * colour may be null: the site then takes it from the cover (`coverColors`).
 */
export interface BookDesignDto {
  bookId: number;
  /** Trim size and spine width in cm; `exact` is false when worked out from the cover's proportions. */
  size: { width: number; height: number; spine: number; exact: boolean };
  /**
   * The back cover: its print file (`art`, drawn as it is) or a photo of the
   * printed book (`photo`, trimmed to the board); null for neither, when
   * `backCopy` is typeset on it.
   */
  back: { kind: "art" | "photo"; image: ImageAsset } | null;
  /** The spine's print file (upright, letter tops towards the front cover); null to set the spine in `case`'s colours. */
  spine: string | null;
  /** The back cover's text: the book in a paragraph. */
  backCopy: string;
  /** The cloth or paper round the boards and on the spine, and the spine's lettering. */
  case: { color: Hex; ink: Hex | null } | null;
  /**
   * The endpapers, and the San Hô coral printed on their free leaves:
   * `coral` null for the default (cream, or a deeper tone on pale paper),
   * `"none"` for plain endpapers.
   */
  endpaper: { color: Hex; coral: Hex | "none" | null } | null;
  /** Sprayed page edges (head, tail and fore-edge). */
  pageEdges: Hex | null;
  /** The page colour for the "Màu sách" theme. */
  theme: Hex | null;
  /**
   * The front cover's own colours, read off its picture once: `edge` along
   * its spine side, which the case takes when `case` is null, and `main`,
   * what fills most of it, which the endpapers and the theme take when they
   * are null (and a typeset back cover always). Null for a cover not read
   * yet: the site then reads them off the picture itself, in the browser,
   * where they vary a little with the picture's encoding.
   */
  coverColors: { edge: Hex; main: Hex } | null;
  /** The picture beside the book on its page (and behind it on the home page's tour); null for a plain panel. */
  backdrop: ImageAsset | null;
}

/** `GET /store/books/{id}/detail`: the book page's copy, photos and sample pages, fetched when the page is read. */
export interface BookDetailDto {
  bookId: number;
  /** "Giới thiệu": paragraphs. */
  description: string[];
  /** Who it is for. */
  audience: string[];
  quotes: { text: string; by: string | null }[];
  aboutAuthor: string[];
  highlights: string[];
  language: string | null;
  weight: string | null;
  /** Binding and paper. */
  materials: string | null;
  /** What comes with it. */
  gift: string | null;
  gallery: ImageAsset[];
  /** Scans of the printed book's first pages ("Đọc thử"), in order. */
  samplePages: ImageAsset[];
  /** Talks, podcasts and articles about the book, at most six. */
  links: BookLink[];
  /** The product's page in the store. */
  storeUrl: string;
}

/* ------------------------------------------------------------------ */
/* Catalogue filters                                                   */
/* ------------------------------------------------------------------ */

/**
 * `GET /store/catalog/filters`: the filters' options. Categories, authors and
 * translators are read off the books themselves (with counts for the books on
 * the page); these are the options that aren't.
 */
export interface CatalogFiltersDto {
  availability: { slug: string; label: string; match: "in_stock" | "upcoming" | "out_of_stock" }[];
  /** Inclusive bounds in VND; null for open-ended. */
  priceRanges: { slug: string; label: string; min: number | null; max: number | null }[];
  sorts: { slug: string; label: string; by: "newest" | "price" | "title"; order: "asc" | "desc" }[];
  /** The sort when none is chosen (it keeps the shelf's own order until something is searched or filtered). */
  defaultSort: string;
}

/* ------------------------------------------------------------------ */
/* Shelves and the home page                                           */
/* ------------------------------------------------------------------ */

/** `GET /store/shelves`: a shelf ("tủ sách"), its creature, and its books in the shelf's order. */
export interface ShelfDto {
  slug: string;
  /** On tabs and chips: "Văn học". */
  name: string;
  /** "Tủ sách Văn học". */
  title: string;
  english: string;
  motif: MotifId;
  /** The creature, by its Vietnamese name. */
  creature: string;
  tagline: string;
  /** A shelf for children. */
  kids: boolean;
  bookIds: number[];
}

/** `GET /store/shelves/{slug}`: the shelf and its page's copy. */
export interface ShelfPageDto extends ShelfDto {
  /** For search engines and link previews. */
  seo: string;
  /** "Vì sao là cá ngựa?" */
  why: string;
  meaning: string[];
  /** The page in English too, beside the Vietnamese. */
  en: { title: string; tagline: string; why: string; meaning: string[] } | null;
  /** The colours the page wears, and where they come from. */
  colors: { note: string; swatches: { name: string; stands: string; css: string }[] } | null;
  /** The creature as a figure in a natural history book. */
  plate: { caption: string; chamber: string; septum: string; siphuncle: string; first: string } | null;
  /** What each book's arm reaches for (by book id), and the arm left free. */
  arms: { topics: Record<string, string>; free: string } | null;
  /** What each book is to the shelf (by book id), beside its title. */
  labels: Record<string, string>;
}

/** `GET /store/home/featured`: the home page's tour, a book for each shelf's section, in order. */
export interface FeaturedDto {
  bookId: number;
  shelf: string;
}

/* ------------------------------------------------------------------ */
/* Posts                                                               */
/* ------------------------------------------------------------------ */

/** `GET /store/posts`: a post as lists show it (no body). */
export interface PostSummaryDto {
  id: number;
  /** Its page here: `/diem-sach/{slug}`. */
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  modified: string;
  kind: PostKind;
  category: string | null;
  /** Minutes to read it. */
  minutes: number;
  image: ImageAsset | null;
  /** Where it was first published. */
  url: string;
}

/** `GET /store/posts/{slug}`: the whole post, and the books it is about. */
export interface PostDetailDto extends PostSummaryDto {
  body: PostBlock[];
  bookIds: number[];
}

/* ------------------------------------------------------------------ */
/* Pages, site settings, checkout                                      */
/* ------------------------------------------------------------------ */

/** `GET /store/pages`: a page as menus list it. */
export interface PageSummaryDto {
  slug: string;
  group: "legal" | "landing";
  /** Short name (footer, tabs). */
  label: string;
  title: string;
}

/** `GET /store/pages/{slug}`: an editorial page (a policy, the shelves' or the blog's landing page). */
export interface PageDto extends PageSummaryDto {
  description: string;
  intro: string[];
  blocks: { heading: string; body?: string[]; list?: string[] }[];
  /** The page's own lines (e.g. the shelves' page's note on the coral). */
  fields: Record<string, string>;
  /** `YYYY-MM-DD`. */
  updatedAt: string;
}

/** `GET /store/site`: who the shop is, how to reach it, and its words about itself. */
export interface SiteSettingsDto {
  name: string;
  /** The home page's title. */
  title: string;
  description: string;
  keywords: string[];
  /** The seller (every policy names it); `address` in lines. */
  company: { name: string; shortName: string; taxCode: string; address: string[]; hotline: string; email: string; website: string };
  /** The online store where orders are placed. */
  storeUrl: string;
  social: { label: string; url: string }[];
  /** The footer's entry for the name, and the shop's manifesto. */
  about: { word: string; gloss: string; meaning: string; manifesto: string };
}

/** `GET /store/checkout/options`: delivery and payment, as the cart estimates them. */
export interface CheckoutOptionsDto {
  shipping: { id: string; label: string; fee: number; currency: "VND"; deliveryTime: string }[];
  payment: { methods: { id: string; label: string }[]; note: string };
}
