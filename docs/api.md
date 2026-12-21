# The storefront API, as the web uses it

What bookstore-web reads from the backend (bookstore-api), how it calls it, how long it caches each answer, and
how the backend tells it something changed. The TypeScript shapes are in `lib/api/contracts.ts` and every path is
in `lib/api/endpoints.ts`. This document and those two files describe the same contract.

## Status: a stand-in until the API is up

Until `SANHO_API_URL` is set, the web's API base URL is the placeholder `mock://sanho-api/v1`. Calls to it never
leave the process: `lib/mock-api` answers this contract from the public sanhobooks.com store (its WooCommerce
Store API and WordPress posts), plus seed files for what the store doesn't hold (book designs, shelves, pages, site
settings, filter options). It behaves like the real thing: status codes, problem documents, cursors, `filter[…]`
validation, `X-Request-Id`.

To switch, set these where the web is built and run:

```sh
SANHO_API_URL=https://api.example.com/v1   # the version is part of the base URL
SANHO_API_TOKEN=…                          # only if /store/* asks for one
REVALIDATE_SECRET=…                        # shared with the API's outbox, see "Webhook"
NEXT_PUBLIC_IMAGE_SOURCES=cdn.example.com/books   # where pictures are served from, see "Pictures"
```

Nothing else in the web changes. Build it against staging first. Every page is prerendered at build time, so the
build calls every endpoint below except `/store/books/{id}` and `/store/books/{id}/design`. A missing endpoint,
or an answer that isn't the contract's envelope, fails the build. The web checks envelopes, not each field, until
it validates answers against the OpenAPI spec. So look over a few pages as well, and check the build log for
`[api]` lines.

## How the web calls the API

- **Only from its server**, at build time and when a cached answer is refreshed, never from a browser. The API
  needs no CORS for JSON, and its address and token stay on the server. Browsers call the web's own routes
  (`/api/books/{id}/detail`), which read through the same cache.
- **Every call** is a `GET` with:
  - `Accept: application/json`;
  - `X-Request-Id: <uuid>`, the same on each retry. Please log it, and return it in problem documents as
    `requestId`;
  - `Authorization: Bearer <SANHO_API_TOKEN>`, when that is set.
- **Timeout and retries.**
  - Each try times out after 10 s (`SANHO_API_TIMEOUT_MS`).
  - No answer, a timeout, 408, 429 or any 5xx is tried twice more. The wait is exponential with full jitter
    (300 ms base, 4 s cap), or what `Retry-After` asks (seconds or an HTTP date, at most 8 s).
  - Other 4xx are not retried.
  - A 404 on an item means it doesn't exist, and the web's page for it is a 404.
- **Lists are read whole**: `?limit=100`, then each `meta.nextCursor` in turn, up to 50 pages (5,000 items). Past
  that, the rest is left out and the server log says so.
- **Load.**
  - Each answer is cached (see "Endpoints"), so in steady state the API gets about one read per resource per
    refresh interval for each web server instance. A webhook adds one read per tag it expires, on the next page
    view.
  - A build is a burst: it prerenders in parallel workers, each reading the lists it needs, plus one detail
    per book. That is a few hundred requests in a minute or two. Rate limits on `/store/*` should allow it from
    the build's addresses. Failing that, send `Retry-After`, which the web honours.

## Conventions

- **Envelopes.** One item is `{ "data": { … } }`. A page of a list is
  `{ "data": [ … ], "meta": { "nextCursor": "…" | null, "limit": 24 } }`.
- **Pages of a list.**
  - `?limit=` takes 1 to 100 and defaults to 24.
  - `?cursor=` is opaque: the previous page's `nextCursor`, passed back as it is. `nextCursor` is null on the
    last page.
  - A limit out of range, or a cursor the API didn't make, is a 400.
- **Filters** are `?filter[name]=value`. A list of values is comma-separated: `filter[ids]=5963,6120` takes at
  most 100 ids. A filter that a list doesn't take is a 400, so a misspelt filter can't quietly return everything.
- **Order.** Each list has a fixed order, given in the table below, and the web relies on it. The web doesn't
  send `sort`. Supporting `sort` is fine, as long as the default order stays the same.
- **Errors** are RFC 9457 problem documents (`application/problem+json`):
  `{ type, title, status, detail?, code?, requestId? }`. The web acts on `status` and logs `code`, `detail` and
  `requestId`.
- **Values.**
  - Field names are camelCase.
  - Timestamps are ISO 8601. Date-only fields are `YYYY-MM-DD` and are marked as such.
  - Money is VND in whole đồng (integers), with `currency: "VND"`.
  - Colours are `#rrggbb`. One that doesn't parse is ignored, and the web works the colour out from the cover.
  - Unknown or none is `null`, and an empty list is `[]`, never null. URLs are absolute `https`.
- **Ids.** A book is an edition, the thing that is sold. Its `id` is a positive integer: today, the store's
  product id. Browsers keep these ids in their carts. See "Open questions".

### Pictures

Every picture is an `ImageAsset`:

```json
{ "src": "https://…/cover.png", "width": 1870, "height": 2562, "alt": "…", "sm": "https://…", "lg": "https://…" }
```

- `sm` is a rendition at least 300 px wide and `lg` one at least 768 px wide. Either may be the original.
  `width` and `height` are 0 when unknown.
- Serve pictures from hosts and paths listed in the web's `NEXT_PUBLIC_IMAGE_SOURCES` (`host/path` prefixes,
  comma-separated; today `sanhobooks.com/wp-content/uploads`). The web's image optimizer fetches only from those,
  resizes and re-encodes them.
- Send `Access-Control-Allow-Origin: *` on them. The 3D scene draws pictures into WebGL, and it loads any picture
  outside those prefixes straight from its host, which needs CORS.

## Endpoints

All are `GET`, under the base URL. "Cache" is how the web keeps the answer: its profile, then the tags that
expire it.

| Path | Returns | Order and filters | The web reads it for | Cache |
| --- | --- | --- | --- | --- |
| `/store/books` | list of `BookSummaryDto` | newest first; `filter[ids]`, `filter[slug]` (its slug or old store slug), `filter[shelf]` | every page with books | catalog · `books` |
| `/store/books/offers` | list of `BookOfferDto` | as `/store/books`; `filter[ids]` | prices and stock | offers · `offers` |
| `/store/books/designs` | list of `BookDesignDto` | as `/store/books`; `filter[ids]` | the 3D books | catalog · `designs` |
| `/store/books/{id}/detail` | `BookDetailDto` | | a book's page, as it is read | catalog · `details`, `edition:{id}` |
| `/store/books/{id}` | `BookSummaryDto` | | not called yet | |
| `/store/books/{id}/design` | `BookDesignDto` | | not called yet | |
| `/store/catalog/filters` | `CatalogFiltersDto` | | the "Tìm sách" filters | settings · `filters` |
| `/store/shelves` | list of `ShelfDto` | the reef's order; no filters | the reef, shelf pages, home page, footer | catalog · `shelves` |
| `/store/shelves/{slug}` | `ShelfPageDto` | | a shelf's page, the reef | catalog · `shelves`, `shelf:{slug}` |
| `/store/home/featured` | list of `FeaturedDto` | the tour's order; no filters | the home page's tour | catalog · `featured` |
| `/store/posts` | list of `PostSummaryDto` | newest first; `filter[kind]` | the blog, the home page's reel, sitemap | catalog · `posts` |
| `/store/posts/{slug}` | `PostDetailDto` | | a post's page | catalog · `posts`, `post:{slug}` |
| `/store/pages` | list of `PageSummaryDto` | `filter[group]` (`legal`, `landing`) | footer, policy tabs, sitemap | settings · `pages` |
| `/store/pages/{slug}` | `PageDto` | | policies, the reef's and the blog's landing pages | settings · `pages`, `page:{slug}` |
| `/store/site` | `SiteSettingsDto` | | every page | settings · `site` |
| `/store/checkout/options` | `CheckoutOptionsDto` | | the cart's estimate | settings · `checkout` |

The web reads the three book lists whole and joins them by id on its server. Each is cached on its own, for as
long as suits it: offers for minutes, summaries and designs for an hour. The by-id items, and the filters other
than `filter[group]`, aren't called yet. They are in the contract for other clients and for loading less later,
and have lower priority.

**Cache profiles** (`next.config.ts`; seconds):

| Profile | Browsers reuse a page for | Server refreshes in the background after | Server may serve a stale copy for |
| --- | --- | --- | --- |
| catalog | 300 | 3,600 | 86,400 |
| offers | 60 | 300 | 86,400 |
| settings | 3,600 | 86,400 | 604,800 |

A page that reads several profiles takes the shortest of each value. Every page with books reads offers, so it
is re-rendered (in the background, on a visit) every 5 minutes. Only the offers call reaches the API then: the
rest comes from the cache. The webhook expires any of them at once.

The last column is how long a page may go unvisited and still be served at once. Its next reader gets the copy
the server has, and the server renders a fresh one behind them. After that time the page is rendered while its
reader waits, which takes seconds. So a price the webhook failed to report can show for up to a day on a page
nobody opened, to that page's first reader only. The same column is how long pages keep being served while the
API is down.

## Resources

The full shapes, with a comment on each field, are in `lib/api/contracts.ts`. What isn't obvious from them:

### Books

A book comes in four parts, so each page gets only what it uses. The lists the shelves, search and filters need
stay small, and the large part (the page's copy) is fetched only when the page is read.

- **`BookSummaryDto`**: listings, search, filters, links.
  - `slug` is the book page's address, `/book/{slug}`. `storeSlug` is its old address in the store, which
    redirects to it.
  - `author` and `translator` hold one or more names, comma-separated. The filters split them on commas.
  - `category` (`{ slug, name }`) is the "Thể loại" filter. `shelf` is the slug of the one shelf it wears, or
    null.
  - `cover` is its main picture.
- **`BookOfferDto`**: price and stock.
  - `regularPrice` equals `price` when there's no discount.
  - `upcoming: true` shows the book as coming soon, not for sale.
  - A book with no offer is shown and not sold.
- **`BookDesignDto`**: the printed book that the 3D book is drawn from. Its front cover is the summary's `cover`,
  and any colour may be null: the web then takes it from `coverColors`.
  - `size` is the trim size and spine width in cm. `exact: false` when it was estimated.
  - `back` is `{ kind: "art", image }` for the back cover's print file, drawn as it is, or `{ kind: "photo",
    image }` for a photo of the printed back, trimmed to the board. It is null when there is neither, and then
    `backCopy` is typeset on it.
  - `spine` is the URL of the spine's print file: an upright strip with the letter tops towards the front cover.
    Null sets the spine in `case`'s colours.
  - `case` is the cloth or paper round the boards (`color`) and the spine's lettering (`ink`).
  - `endpaper.coral` is the San Hô coral printed on the free endpapers. `null` means the default, cream or a
    deeper tone on pale paper; `"none"` means plain endpapers; a colour means that colour.
  - `pageEdges` are sprayed edges; null means plain. `theme` is the page colour in the "Màu sách" theme.
    `backdrop` is the picture beside the book on its page; null means a plain panel.
  - `coverColors` is the front cover's own two colours, read off its picture once. `edge` is the colour along its
    spine side: the case takes it when `case` is null. `main` is what fills most of the cover: the endpapers and
    the theme take it when they are null, and a typeset back cover always does. It is null for a cover that hasn't
    been read yet. The web then reads the two in the browser, off the picture as that browser gets it, and a few
    books come out in another colour from one browser to the next (2 covers in 71 as AVIF, 3 at a phone's smaller
    size). See "Open questions".
- **`BookDetailDto`**: the book page's copy, fetched when the page is read.
  - The copy fields (`description`, `audience`, `aboutAuthor`, `highlights`) are arrays of paragraphs.
  - `samplePages` are scans of the first pages, in reading order, for "Đọc thử".
  - `links` holds at most 6 talks, podcasts and articles about the book.
  - `storeUrl` is the page where the book is ordered.

Book 5963's summary and offer, as items of their lists' `data` (the summary abridged):

```json
{ "id": 5963, "slug": "thu-quan-anh-trang", "title": "Thư Quán Ánh Trăng", "author": "Seo DongWon",
  "translator": "Vương Thuý Quỳnh Anh", "category": { "slug": "van-hoc", "name": "Văn học" }, "year": "2026",
  "pages": 318, "isbn": "978-632-635-927-5", "shelf": "van-hoc", "isKids": false,
  "cover": { "src": "https://sanhobooks.com/wp-content/uploads/…_mockup-scaled.png", "width": 1870, "height": 2562, "alt": "…", "sm": "…", "lg": "…" } }

{ "bookId": 5963, "price": 176400, "regularPrice": 196000, "currency": "VND", "stock": "in_stock", "upcoming": false }
```

A design with every part set (illustrative values):

```json
{ "bookId": 1234, "size": { "width": 14.5, "height": 20.5, "spine": 2.07, "exact": true },
  "back": { "kind": "art", "image": { "src": "https://…/back.jpg", "width": 1713, "height": 2421, "alt": "…", "sm": "…", "lg": "…" } },
  "spine": "https://…/spine.jpg", "backCopy": "…",
  "case": { "color": "#1f3a5f", "ink": "#f2ead8" }, "endpaper": { "color": "#c8553d", "coral": "none" },
  "pageEdges": "#c8553d", "theme": "#1f3a5f", "coverColors": { "edge": "#22406a", "main": "#e9dfc9" },
  "backdrop": null }
```

### Filters

`CatalogFiltersDto` holds the options that can't be read off the books: availability (each `match`es a stock
state), price ranges (inclusive VND bounds, null for open-ended) and sorts (`by` and `order`), plus
`defaultSort`. Each `slug` is the word in the page's address (`?tinh-trang=con-hang&gia=duoi-150k&sap-xep=gia-tang`),
so renaming one changes shared links. Categories, authors and translators are read off the books.

### Shelves and the tour

- **`ShelfDto`**: a shelf and its books, `bookIds`, in the shelf's order. `motif` is one of the creatures the web
  can draw: `coral`, `pearl`, `starfish`, `twofish`, `nautilus`, `octopus` or `seahorse`.
- **`ShelfPageDto`** adds the shelf page's copy. `labels` and `arms.topics` are keyed by book id, as strings.
  `en`, `colors`, `plate` and `arms` are null on shelves whose page doesn't have that part.
- **`FeaturedDto`**: the home page's tour, one book for each shelf's section, in order.

### Posts

- **`PostSummaryDto`**: no body. `kind` is one of `review`, `event`, `release`, `promotion` or `news`.
  `minutes` is the reading time, and `url` is where the post was first published.
- **`PostDetailDto`** adds `body` and `bookIds`, the books the post is about (at most 6).
  - `body` is blocks, not HTML; the web never renders HTML from the API. A block is a paragraph, a heading, a
    list, a quote, a figure or an audio recording, and inside them are runs of text: plain, bold, italic,
    links, line breaks.
  - A link to something the API serves carries a `ref` (`{ "type": "book" | "shelf" | "post" | "page", "slug" }`
    or `{ "type": "home" }`), and the web opens its own page for it.
  - Pictures in posts follow "Pictures" above.

### Pages, site, checkout

- **`PageDto`**: `group` is `legal` or `landing`.
  - The landing pages are `tu-sach` (the reef; `fields.coral` is its note on the coral) and `diem-sach` (the
    blog's label, title, intro and description).
  - The policies are `dieu-khoan`, `bao-mat`, `doi-tra` and `van-chuyen`. The web has a route for each of these
    four slugs, so a new policy needs a web release too.
  - `updatedAt` is a date only.
- **`SiteSettingsDto`**: the shop's name and words about itself, and the company that every policy names.
  `storeUrl` is where orders are placed.
- **`CheckoutOptionsDto`**: delivery and payment, for the cart's estimate only.

## Webhook: telling the web something changed

After an edit commits, the API's outbox calls:

```http
POST https://<web>/api/revalidate
Content-Type: application/json
X-Signature: sha256=<hex HMAC-SHA256 of the raw body, keyed with REVALIDATE_SECRET>

{"tags":["edition:5963"]}
```

Everything cached under those tags expires at once, and the next view of a page that used it renders the page
afresh.

**Which tags to send:**

| After an edit to | Send | Also expires |
| --- | --- | --- |
| a book: anything in its summary, offer, design or detail; added, removed, unpublished | `edition:{id}` | `books`, `offers`, `designs`, `shelves`, `featured` |
| prices or stock only, e.g. a sale across many books | `offers` | |
| a shelf: its copy, or the books hand-picked for it | `shelf:{slug}` | `shelves` |
| which books are featured | `featured` | |
| a post (edited, published, deleted) | `post:{slug}` | `posts` |
| a policy or landing page | `page:{slug}` | `pages` |
| site settings, filter options, checkout options | `site`, `filters`, `checkout` | |

A tag also expires the lists that show the item, as in the last column: the lists hold every item, too many for
a tag each. A bare resource tag (`books`, `details`, `posts`, …) expires the whole resource, items included.

**The request.**

- 1 to 100 tags, named as in the table. An item tag is `kind:key`, where the key is the item's id or slug
  (letters, digits and `_.-`, up to 200 characters).
- The body is at most 16 KB.
- The signature covers the exact bytes sent. Sign the serialized body, then send those bytes unchanged.

**The answers.**

| Status | `code` | Meaning | Retry? |
| --- | --- | --- | --- |
| 200 | | `{ "data": { "revalidated": [ … every tag expired … ] } }` | |
| 400 | `BAD_BODY`, `BAD_TAGS` | not JSON, no tags, more than 100, or an unknown tag | no: fix the message |
| 401 | `BAD_SIGNATURE` | missing or wrong `X-Signature` | no: check the secret |
| 413 | `BODY_TOO_LARGE` | over 16 KB | no |
| 503 | `NOT_CONFIGURED` | the web has no `REVALIDATE_SECRET` | yes, and alert |
| 5xx, no answer | | | yes, with backoff, until it succeeds or reaches the dead letters |

Sending the same tags twice does no harm. Replaying a captured request only makes pages render again, so the
signature carries no timestamp. A timestamped scheme is welcome if the API prefers one; see "Open questions".

A 200 means the web server that answered has expired its cache. By default each web server keeps its own cache in
memory. So with more than one, either their cache is shared (Next's `cacheHandlers`, on Redis for example; hosts
such as Vercel share it already), or each server must be called. Today the web runs as one server.

## The web's own routes

- **`GET /api/books/{id}/detail`** is what browsers call for a book's detail.
  - It returns `{ "data": … }`, built from `/store/books/{id}/detail`.
  - Every book's answer is made at build time and kept like a page. It is refreshed with the catalogue, and at
    once when `edition:{id}` or `details` is sent.
  - It answers 404 `BOOK_NOT_FOUND` for an id that isn't a book's, and 400 `BAD_BOOK_ID` for one that isn't a
    positive integer. Neither reaches the API.
- **`POST /api/revalidate`** is the webhook, above.

## Error codes the stand-in uses

These are the problem `code`s the stand-in returns, so the web's logs read the same before and after the switch.
The real API may use its own: the web branches only on `status`.

| Code | Status | When |
| --- | --- | --- |
| `BOOK_NOT_FOUND` | 404 | no book with that id |
| `SHELF_NOT_FOUND` | 404 | no shelf with that slug |
| `POST_NOT_FOUND` | 404 | no post with that slug |
| `PAGE_NOT_FOUND` | 404 | no page with that slug |
| `NO_ROUTE` | 404 | no such path |
| `BAD_REQUEST` | 400 | an unknown filter, a bad `filter[ids]`, `limit` or `cursor` |
| `UPSTREAM_FAILED` | 502 | the store behind the stand-in didn't answer |

## Open questions

These are the places where the web departs from `bookstore-api/docs/guide.md` or has had to guess.

1. **Ids.** The guide gives tables UUIDv7 keys, and the web uses integer ids. If `/store/*` exposes UUIDs, the
   web's change is small: the id type, the detail route's id check, and a one-off migration of carts saved in
   browsers. A public integer or slug id would avoid it.
   **Decided on 2026-12-21:** the integer ids stay public, because browsers' carts hold them, and the tables keep
   UUIDv7 keys inside.
2. **Price and stock.** The guide streams them live and never caches them. The web caches offers for at most 5
   minutes (1 minute in browsers), and expires them at once on `offers` or `edition:{id}`. The 3D shelf, the
   filters and the cart are all built from prices when a page renders, and orders are priced again where they are
   placed. Live prices need either a per-request offers call (with no cache, and the load that brings) or a
   streamed price layer on top of the cached pages. Which do you want?
   **Decided on 2026-12-21:** keep the cache. Orders are still priced again where they are placed.
3. **The signature scheme.** We proposed `X-Signature: sha256=<hex>` over the raw body. If the outbox's
   signer uses another header or a timestamped format (`t=…,v1=…`), send us its spec and the web will match it.
4. **OpenAPI.** Where will the spec be published? Once it is, the web generates its types from it in CI
   (`openapi-typescript`), validates answers against it, and deletes `lib/api/contracts.ts`.
5. **Pagination fields.** Do `meta.nextCursor` and `meta.limit` match the API's pagination interceptor? If they
   don't, the change on the web is two lines in `lib/api/http.ts`.
6. **Works and editions.** The web shows one book per edition. If a work has a paperback and a hardcover, should
   the web show two books or one book with two formats? The second needs a `formats` list on the summary.
   **Decided on 2026-12-21:** one book per edition, so two books.
7. **Pictures.** Which host serves them, and does it resize? With a resizing CDN, the web can use an image loader
   and `sm` and `lg` can go.
8. **Cover colours.** Who fills `coverColors` when a cover is set or replaced? The web has the reading
   (`coverColours` in `components/three/imageTools.ts`: the fullest of a few coarse colour bins, over a 384 px
   picture) and a script that runs it on every cover (`scripts/bake-cover-colours.mjs`), whose table the stand-in
   serves. The API could run the same reading when a cover is uploaded, or store a pair that someone picks. Any
   pair will do as long as it stays the same for a cover: the web uses what it is given.
