import type { ApiItem } from "./contracts";
import { SITE_API } from "./endpoints";
import { ApiError, problemOf } from "./errors";
import type { QueryOptions } from "./queryClient";
import type { BookDetail } from "@/lib/sanho/types";

/*
 * The browser's calls to this site's own API routes (never to the backend,
 * whose address and token stay on the server), and the queries made of them.
 */

const TIMEOUT_MS = 10_000;

/** Aborts when any of them does (AbortSignal.any where the browser has it). */
function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === "function") return AbortSignal.any(signals);
  const c = new AbortController();
  for (const s of signals) {
    if (s.aborted) c.abort(s.reason);
    else s.addEventListener("abort", () => c.abort(s.reason), { once: true });
  }
  return c.signal;
}

/** GET a JSON resource of the site's; an error status is thrown as an `ApiError` (its problem document). */
export async function getJson<T>(path: string, { signal }: { signal?: AbortSignal } = {}): Promise<T> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(path, { headers: { Accept: "application/json" }, signal: signal ? anySignal([signal, timeout]) : timeout });
  } catch (cause) {
    throw new ApiError(`GET ${path}`, { status: 0, title: timeout.aborted ? "Timed out" : "No response" }, { cause });
  }
  if (!res.ok) throw new ApiError(`GET ${path}`, await problemOf(res));
  return (await res.json()) as T;
}

/** Query keys: one per resource the browser caches. */
export const queryKeys = {
  bookDetail: (id: number) => ["book", id, "detail"] as const,
};

/** A book's page copy, photos and sample pages. */
export const bookDetailQuery = (id: number): QueryOptions<BookDetail> => ({
  queryKey: queryKeys.bookDetail(id),
  queryFn: ({ signal }) => getJson<ApiItem<BookDetail>>(SITE_API.bookDetail(id), { signal }).then((r) => r.data),
  // It changes when the shop edits the book: fresh for 10 minutes, then refetched in the background when read.
  staleTime: 10 * 60_000,
});
