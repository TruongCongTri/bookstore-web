/**
 * Every API endpoint the site calls, in one place.
 *
 * `API_BASE_URL` is San Hô's backend, up to its version (`…/v1`). Until it
 * exists, it is the placeholder `mock://sanho-api/v1`: a stand-in backend
 * inside this app (lib/mock-api) that answers the same REST contract
 * (lib/api/contracts.ts, docs/api.md) from the public sanhobooks.com store.
 * When the real API is up, set `SANHO_API_URL` (e.g.
 * https://api.sanhobooks.com/v1), or replace the placeholder below: nothing
 * else changes.
 *
 * The paths follow the backend's conventions: the public storefront under
 * `/store`; lists paged by cursor (`?limit=` up to 100, `?cursor=`, each page's
 * `meta.nextCursor`) and narrowed with `filter[…]`; errors as problem
 * documents; an `X-Request-Id` on every call.
 *
 * The backend is only called from the server (lib/api/http.ts), so its
 * address and token never reach the browser. The browser calls this site's
 * own routes (`SITE_API`), which read through the server's cache.
 */

const PLACEHOLDER_API = "mock://sanho-api/v1";

/** The backend's base URL, without a trailing slash (read on the server). */
export const API_BASE_URL = (process.env.SANHO_API_URL || PLACEHOLDER_API).replace(/\/+$/, "");

/** True while the placeholder (the in-app stand-in backend) is in use. */
export const usesStandInApi = () => API_BASE_URL.startsWith("mock:");

const seg = (v: string | number) => encodeURIComponent(String(v));

/** The storefront's resources (paths under `API_BASE_URL`); lists take `?limit=&cursor=`. */
export const API = {
  books: {
    /** `filter[ids]=1,2` `filter[slug]=` (its slug, or the store's old one) `filter[shelf]=` → `ApiList<BookSummaryDto>`, newest first */
    list: "/store/books",
    /** → `ApiItem<BookSummaryDto>` */
    byId: (id: number) => `/store/books/${seg(id)}`,
    /** `filter[ids]=` → `ApiList<BookOfferDto>` */
    offers: "/store/books/offers",
    /** `filter[ids]=` → `ApiList<BookDesignDto>` */
    designs: "/store/books/designs",
    /** → `ApiItem<BookDesignDto>` */
    design: (id: number) => `/store/books/${seg(id)}/design`,
    /** → `ApiItem<BookDetailDto>` */
    detail: (id: number) => `/store/books/${seg(id)}/detail`,
  },
  catalog: {
    /** → `ApiItem<CatalogFiltersDto>` */
    filters: "/store/catalog/filters",
  },
  shelves: {
    /** → `ApiList<ShelfDto>`, in the reef's order */
    list: "/store/shelves",
    /** → `ApiItem<ShelfPageDto>` */
    bySlug: (slug: string) => `/store/shelves/${seg(slug)}`,
  },
  home: {
    /** → `ApiList<FeaturedDto>`, in the tour's order */
    featured: "/store/home/featured",
  },
  posts: {
    /** `filter[kind]=` → `ApiList<PostSummaryDto>`, newest first */
    list: "/store/posts",
    /** → `ApiItem<PostDetailDto>` */
    bySlug: (slug: string) => `/store/posts/${seg(slug)}`,
  },
  pages: {
    /** `filter[group]=legal` → `ApiList<PageSummaryDto>` */
    list: "/store/pages",
    /** → `ApiItem<PageDto>` */
    bySlug: (slug: string) => `/store/pages/${seg(slug)}`,
  },
  /** → `ApiItem<SiteSettingsDto>` */
  site: "/store/site",
  checkout: {
    /** → `ApiItem<CheckoutOptionsDto>` */
    options: "/store/checkout/options",
  },
} as const;

/** This site's own routes, which the browser calls (same origin). */
export const SITE_API = {
  /** GET → `ApiItem<BookDetailDto>`, cached like a page. */
  bookDetail: (id: number) => `/api/books/${seg(id)}/detail`,
  /** POST `{ tags: string[] }`, signed (`X-Signature`, an HMAC of the body with `REVALIDATE_SECRET`): the backend's webhook after an edit. */
  revalidate: "/api/revalidate",
} as const;
