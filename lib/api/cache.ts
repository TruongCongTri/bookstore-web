/**
 * How long the server keeps what the API says, and the tags that let the
 * backend expire it the moment something changes (POST /api/revalidate with
 * the tags; docs/api.md).
 *
 * The profiles are in next.config.ts (`cacheLife`): `stale` is how long a
 * browser may reuse a page without asking, `revalidate` how often the server
 * refreshes in the background, `expire` how long a stale copy may still be
 * served: to a page's first reader in a while, who would otherwise wait for
 * it to be rendered, and while the backend is down.
 */

export const PROFILES = {
  /** Books, their designs and detail, shelves, featured books, posts: edited now and then. */
  catalog: "catalog",
  /** Prices and stock: may change any minute; checked again at checkout. */
  offers: "offers",
  /** Site settings, policies, filter options, delivery and payment: rarely edited. */
  settings: "settings",
} as const;

/**
 * Cache tags, one per resource and one per item. A book here is an edition in
 * the backend's catalogue (what is sold), so its tag is the one the backend's
 * outbox sends for a catalogue edit: `edition:<id>`.
 */
export const TAGS = {
  books: "books",
  edition: (id: number) => `edition:${id}`,
  offers: "offers",
  designs: "designs",
  details: "details",
  shelves: "shelves",
  shelf: (slug: string) => `shelf:${slug}`,
  featured: "featured",
  filters: "filters",
  posts: "posts",
  post: (slug: string) => `post:${slug}`,
  pages: "pages",
  page: (slug: string) => `page:${slug}`,
  site: "site",
  checkout: "checkout",
} as const;

/** A tag the webhook may expire: a resource's (`books`), or an item's (`edition:5963`, `post:<slug>`). */
export const TAG_PATTERN =
  /^(?:books|offers|designs|details|shelves|featured|filters|posts|pages|site|checkout|(?:edition|shelf|post|page):[\p{L}\p{N}_.-]{1,200})$/u;
