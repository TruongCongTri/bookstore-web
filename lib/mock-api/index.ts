import "server-only";
import type { ApiItem, ApiList, ApiProblem } from "@/lib/api/contracts";
import { API_BASE_URL } from "@/lib/api/endpoints";
import * as to from "./handlers";
import { CATALOG_FILTERS } from "./seeds/filters";
import { PAGES } from "./seeds/pages";
import { booksOn, SHELVES } from "./seeds/shelves";
import { CHECKOUT_OPTIONS, SITE_SETTINGS } from "./seeds/site";
import { loadBlog, loadProducts } from "./source";

/*
 * The stand-in backend: answers the API's REST contract (docs/api.md) inside
 * this app while `API_BASE_URL` is the `mock://` placeholder, so the site
 * runs, and builds, before the real backend exists. It takes and gives real
 * `Request`s and `Response`s (status codes, problem documents, the request
 * id), as the network would.
 */

class BadRequest extends Error {}

type Ctx = { params: string[]; query: URLSearchParams };
type Handler = (ctx: Ctx) => Promise<Response> | Response;

const JSON_TYPE = { "Content-Type": "application/json; charset=utf-8" };

const item = <T>(data: T) => Response.json({ data } satisfies ApiItem<T>, { headers: JSON_TYPE });

function problem(status: number, title: string, detail?: string, code?: string): Response {
  const body: ApiProblem = { type: "about:blank", title, status, ...(detail ? { detail } : {}), ...(code ? { code } : {}) };
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/problem+json" } });
}

const notFound = (what: string, code: string) => problem(404, "Not Found", `No ${what}`, code);

/**
 * The `filter[…]` a list was asked for, by name. A list takes only the ones
 * it names: any other is a 400 (so a misspelt filter can't quietly match
 * everything).
 */
function filtersOf(query: URLSearchParams, allowed: readonly string[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of query) {
    const name = key.match(/^filter\[([^\]]+)\]$/)?.[1];
    if (name === undefined) continue;
    if (!allowed.includes(name)) {
      const takes = allowed.length ? `; this list takes ${allowed.map((a) => `filter[${a}]`).join(", ")}` : "; this list takes none";
      throw new BadRequest(`Unknown filter "${name}"${takes}`);
    }
    out[name] = value;
  }
  return out;
}

/** `filter[ids]=1,2,3`: at most 100 positive whole numbers; null when not given. */
function idsOf(raw: string | undefined): number[] | null {
  if (raw === undefined) return null;
  const ids = raw.split(",").filter(Boolean).map(Number);
  if (!ids.length || ids.length > 100 || ids.some((n) => !Number.isInteger(n) || n <= 0)) {
    throw new BadRequest("filter[ids] must be 1 to 100 comma-separated positive integers");
  }
  return ids;
}

/** The stand-in's cursors: where the next page starts, encoded (opaque to callers, as a real backend's are). */
const cursorOf = (offset: number) => Buffer.from(`o:${offset}`).toString("base64url");

function offsetOf(cursor: string | null): number {
  if (cursor === null) return 0;
  const offset = Buffer.from(cursor, "base64url")
    .toString()
    .match(/^o:(\d{1,9})$/)?.[1];
  if (offset === undefined) throw new BadRequest("cursor is not one this API gave");
  return Number(offset);
}

/** A page of a collection: `?limit` items (1 to 100; 24 when not given) from `?cursor` (where the page before left off). */
function list<T>(all: readonly T[], query: URLSearchParams): Response {
  const limit = Number(query.get("limit") ?? 24);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new BadRequest("limit must be a whole number from 1 to 100");
  const offset = offsetOf(query.get("cursor"));
  const body: ApiList<T> = {
    data: all.slice(offset, offset + limit),
    meta: { nextCursor: offset + limit < all.length ? cursorOf(offset + limit) : null, limit },
  };
  return Response.json(body, { headers: JSON_TYPE });
}

/** The records asked for by `filter[ids]` (in that order), or all of them. */
function pick<T extends { id: number }>(all: readonly T[], ids: number[] | null): T[] {
  if (!ids) return [...all];
  const byId = new Map(all.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is T => !!r);
}

async function bookById(id: string) {
  const books = await loadProducts();
  return books.find((b) => b.id === Number(id));
}

const ROUTES: [RegExp, Handler][] = [
  [
    /^\/store\/books$/,
    async ({ query }) => {
      const f = filtersOf(query, ["ids", "slug", "shelf"]);
      let books = pick(await loadProducts(), idsOf(f.ids));
      if (f.slug) books = books.filter((b) => b.slug === f.slug || b.storeSlug === f.slug);
      if (f.shelf) {
        const s = SHELVES.find((x) => x.slug === f.shelf);
        books = s ? booksOn(s, books) : [];
      }
      return list(books.map(to.summaryOf), query);
    },
  ],
  [
    /^\/store\/books\/offers$/,
    async ({ query }) => list(pick(await loadProducts(), idsOf(filtersOf(query, ["ids"]).ids)).map(to.offerOf), query),
  ],
  [
    /^\/store\/books\/designs$/,
    async ({ query }) => list(pick(await loadProducts(), idsOf(filtersOf(query, ["ids"]).ids)).map(to.designOf), query),
  ],
  [
    /^\/store\/books\/(\d+)$/,
    async ({ params: [id] }) => {
      const b = await bookById(id);
      return b ? item(to.summaryOf(b)) : notFound(`book ${id}`, "BOOK_NOT_FOUND");
    },
  ],
  [
    /^\/store\/books\/(\d+)\/design$/,
    async ({ params: [id] }) => {
      const b = await bookById(id);
      return b ? item(to.designOf(b)) : notFound(`book ${id}`, "BOOK_NOT_FOUND");
    },
  ],
  [
    /^\/store\/books\/(\d+)\/detail$/,
    async ({ params: [id] }) => {
      const b = await bookById(id);
      return b ? item(to.detailOf(b)) : notFound(`book ${id}`, "BOOK_NOT_FOUND");
    },
  ],
  [/^\/store\/catalog\/filters$/, () => item(CATALOG_FILTERS)],
  [
    /^\/store\/shelves$/,
    async ({ query }) => {
      filtersOf(query);
      return list(to.allShelves(await loadProducts()), query);
    },
  ],
  [
    /^\/store\/shelves\/([^/]+)$/,
    async ({ params: [slug] }) => {
      const s = SHELVES.find((x) => x.slug === slug);
      return s ? item(to.shelfPageOf(s, await loadProducts())) : notFound(`shelf "${slug}"`, "SHELF_NOT_FOUND");
    },
  ],
  [
    /^\/store\/home\/featured$/,
    async ({ query }) => {
      filtersOf(query);
      return list(to.featuredOf(await loadProducts()), query);
    },
  ],
  [
    /^\/store\/posts$/,
    async ({ query }) => {
      const { kind } = filtersOf(query, ["kind"]);
      const posts = (await loadBlog()).filter((p) => !kind || p.kind === kind);
      return list(posts.map(to.postSummaryOf), query);
    },
  ],
  [
    /^\/store\/posts\/([^/]+)$/,
    async ({ params: [slug] }) => {
      const posts = await loadBlog();
      const post = posts.find((p) => p.slug === slug);
      if (!post) return notFound(`post "${slug}"`, "POST_NOT_FOUND");
      // The books are a nice-to-have here: without them the post still reads.
      const books = await loadProducts().catch(() => []);
      return item(to.postDetailOf(post, books, posts));
    },
  ],
  [
    /^\/store\/pages$/,
    ({ query }) => {
      const { group } = filtersOf(query, ["group"]);
      const pages = PAGES.filter((p) => !group || p.group === group).map(({ slug, group, label, title }) => ({
        slug,
        group,
        label,
        title,
      }));
      return list(pages, query);
    },
  ],
  [
    /^\/store\/pages\/([^/]+)$/,
    ({ params: [slug] }) => {
      const page = PAGES.find((p) => p.slug === slug);
      return page ? item(page) : notFound(`page "${slug}"`, "PAGE_NOT_FOUND");
    },
  ],
  [/^\/store\/site$/, () => item(SITE_SETTINGS)],
  [/^\/store\/checkout\/options$/, () => item(CHECKOUT_OPTIONS)],
];

const BASE_PATH = new URL(API_BASE_URL).pathname.replace(/\/+$/, "");

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    throw new BadRequest("malformed path");
  }
};

export async function mockFetch(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.startsWith(BASE_PATH) ? url.pathname.slice(BASE_PATH.length) || "/" : url.pathname;
  let res: Response;
  if (req.method !== "GET") {
    res = problem(405, "Method Not Allowed", `${req.method} is not supported`);
  } else {
    const route = ROUTES.find(([re]) => re.test(path));
    if (!route) {
      res = problem(404, "Not Found", `No resource at ${path}`, "NO_ROUTE");
    } else {
      try {
        const params = path.match(route[0])!.slice(1).map(decode);
        res = await route[1]({ params, query: url.searchParams });
      } catch (e) {
        if (e instanceof BadRequest) {
          res = problem(400, "Bad Request", e.message, "BAD_REQUEST");
        } else {
          // The store behind it failed (sanhobooks.com down or slow): a gateway error, which callers retry.
          console.error(`[mock-api] GET ${path} failed:`, e);
          res = problem(502, "Bad Gateway", "The store did not answer", "UPSTREAM_FAILED");
        }
      }
    }
  }
  const requestId = req.headers.get("x-request-id");
  if (requestId) res.headers.set("X-Request-Id", requestId);
  return res;
}
