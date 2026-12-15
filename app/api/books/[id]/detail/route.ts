import { cacheLife, cacheTag } from "next/cache";
import { TAGS } from "@/lib/api/cache";
import { problem } from "@/lib/api/problem";
import { getBookDetail, getBookSummaries } from "@/lib/data/books";
import type { BookDetail } from "@/lib/sanho/types";

/*
 * GET /api/books/{id}/detail: a book's page copy, photos and sample pages,
 * for the browser (lib/api/browser.ts), which asks for them as the page is
 * read. Every book's is made at build time and kept like a page: refreshed
 * with the catalogue, and at once when the backend's webhook says the book
 * changed (tags `details`, `edition:{id}`).
 */

export async function generateStaticParams() {
  const books = await getBookSummaries();
  return books.map((b) => ({ id: String(b.id) }));
}

/** The book's detail; "bad" for an id that isn't one, null for no such book. */
async function detailOf(id: Promise<string>): Promise<BookDetail | "bad" | null> {
  "use cache";
  cacheLife("catalog");
  const n = Number(await id);
  if (!Number.isInteger(n) || n <= 0) return "bad";
  cacheTag(TAGS.details, TAGS.edition(n));
  // Looked up in the (cached) catalogue first: an id that isn't a book's never reaches the backend.
  const books = await getBookSummaries();
  return books.some((b) => b.id === n) ? getBookDetail(n) : null;
}

export async function GET(_request: Request, { params }: RouteContext<"/api/books/[id]/detail">) {
  const detail = await detailOf(params.then((p) => p.id));
  if (detail === "bad") return problem(400, "Bad Request", "The book id must be a positive whole number", "BAD_BOOK_ID");
  if (!detail) return problem(404, "Not Found", "No such book", "BOOK_NOT_FOUND");
  return Response.json(
    { data: detail },
    // Browsers keep it a few minutes; a CDN serves it a day while it refreshes (the webhook expires it at once).
    { headers: { "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}
