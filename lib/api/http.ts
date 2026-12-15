import "server-only";
import type { ApiItem, ApiList } from "./contracts";
import { API_BASE_URL, usesStandInApi } from "./endpoints";
import { ApiError, backoff, problemOf } from "./errors";

/*
 * The server's client for San Hô's backend: every call to it goes through
 * here. Each call has a timeout and an `X-Request-Id` (in the server log
 * with any failure, to find it in the backend's logs); GETs that fail with
 * no answer, a timeout, 429 or a 5xx are tried again (twice, backing off
 * with jitter, as `Retry-After` asks); the backend's token, if any, goes in
 * `Authorization`. Answers are checked to be the contract's envelopes.
 *
 * Nothing is cached here: callers are `"use cache"` functions (lib/data),
 * which cache what they make of the answers, with tags the backend's webhook
 * can expire (app/api/revalidate).
 */

const TIMEOUT_MS = Number(process.env.SANHO_API_TIMEOUT_MS) || 10_000;
const RETRIES = 2;
/** The most items a page may hold (`?limit=`). */
const LIMIT_MAX = 100;

export type Query = Record<string, string | number | boolean | readonly (string | number)[] | null | undefined>;

function urlOf(path: string, query?: Query): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === null || v === "") continue;
    qs.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  const s = qs.toString();
  return `${API_BASE_URL}${path}${s ? `?${s}` : ""}`;
}

function headersFor(requestId: string): HeadersInit {
  const h: Record<string, string> = { Accept: "application/json", "X-Request-Id": requestId };
  if (process.env.SANHO_API_TOKEN) h.Authorization = `Bearer ${process.env.SANHO_API_TOKEN}`;
  return h;
}

/** The placeholder base URL goes to the stand-in backend in this app; any other is the network. */
async function send(req: Request): Promise<Response> {
  if (!usesStandInApi()) return fetch(req);
  const { mockFetch } = await import("@/lib/mock-api");
  return mockFetch(req);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isTimeout = (e: unknown) => e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError");

async function getJson(path: string, query?: Query): Promise<unknown> {
  const url = urlOf(path, query);
  const endpoint = `GET ${path}`;
  const requestId = crypto.randomUUID();
  for (let attempt = 1; ; attempt++) {
    let failure: ApiError;
    let retryAfter: string | null = null;
    try {
      const res = await send(new Request(url, { headers: headersFor(requestId), signal: AbortSignal.timeout(TIMEOUT_MS) }));
      if (res.ok) return await res.json();
      retryAfter = res.headers.get("retry-after");
      failure = new ApiError(endpoint, { requestId, ...(await problemOf(res)) });
    } catch (cause) {
      if (cause instanceof ApiError) throw cause;
      failure = new ApiError(endpoint, { status: 0, title: isTimeout(cause) ? "Timed out" : "No response", requestId }, { cause });
    }
    if (!failure.retryable || attempt > RETRIES) {
      if (!failure.notFound) console.error(`[api] ${failure.message} (request ${requestId}, attempt ${attempt})`);
      throw failure;
    }
    await sleep(backoff(attempt, retryAfter));
  }
}

function malformed(path: string, what: string): ApiError {
  return new ApiError(`GET ${path}`, { status: 502, title: "Malformed response", detail: `expected ${what}` });
}

/** A single resource (`{ data }`). */
export async function apiItem<T>(path: string, query?: Query): Promise<T> {
  const body = (await getJson(path, query)) as Partial<ApiItem<T>> | null;
  if (!body || typeof body !== "object" || !("data" in body) || body.data == null) throw malformed(path, "{ data }");
  return body.data as T;
}

/** A single resource, or null when there is none (404). */
export async function apiItemOrNull<T>(path: string, query?: Query): Promise<T | null> {
  try {
    return await apiItem<T>(path, query);
  } catch (e) {
    if (e instanceof ApiError && e.notFound) return null;
    throw e;
  }
}

/** One page of a collection (`{ data: [], meta: { nextCursor, limit } }`). */
export async function apiPage<T>(path: string, query?: Query): Promise<ApiList<T>> {
  const body = (await getJson(path, query)) as Partial<ApiList<T>> | null;
  const meta = body?.meta as Partial<ApiList<T>["meta"]> | undefined;
  if (!body || !Array.isArray(body.data) || !meta || (meta.nextCursor !== null && typeof meta.nextCursor !== "string")) {
    throw malformed(path, "{ data: [], meta: { nextCursor } }");
  }
  return body as ApiList<T>;
}

/**
 * A whole collection, page after page (each starts where the one before says,
 * `nextCursor`), the largest pages the backend gives. At most `maxPages`: past
 * that the rest is left out, and the server log says so.
 */
export async function apiAll<T>(path: string, query?: Query, maxPages = 50): Promise<T[]> {
  const all: T[] = [];
  let cursor: string | null = null;
  for (let n = 0; n < maxPages; n++) {
    const page: ApiList<T> = await apiPage<T>(path, { ...query, limit: LIMIT_MAX, cursor });
    all.push(...page.data);
    cursor = page.meta.nextCursor;
    if (!cursor) return all;
  }
  console.error(`[api] GET ${path}: more than ${maxPages} pages of ${LIMIT_MAX}; the rest is left out`);
  return all;
}
