import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { TAG_PATTERN, TAGS } from "@/lib/api/cache";
import { problem } from "@/lib/api/problem";

/*
 * POST /api/revalidate — the backend's webhook after an edit. Its outbox
 * calls it, and calls again until it gets through: a repeated call does no
 * harm.
 *
 *   X-Signature: sha256=<hex HMAC-SHA256 of the raw body, keyed with REVALIDATE_SECRET>
 *   { "tags": ["offers", "edition:5963"] }
 *
 * Each tag's cached answers expire at once: the next request for a page
 * that used them renders it afresh. Tags are listed in lib/api/cache.ts and
 * docs/api.md.
 */

const MAX_TAGS = 100;
/** Bytes: a hundred tags take a few kilobytes. */
const MAX_BODY = 16 * 1024;

/** The body as text; null once it passes `max` bytes (read no further). */
async function bodyText(request: Request, max: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/**
 * The lists each kind of item is shown in. An item's edit changes what they
 * show of it (a book's summary, price or design, its place on a shelf or in
 * the tour; a post's or page's title), and a list holds too many items for a
 * tag each (a cache entry takes at most 128), so they expire with it.
 */
const LISTS_OF = new Map<string, readonly string[]>([
  ["edition", [TAGS.books, TAGS.offers, TAGS.designs, TAGS.shelves, TAGS.featured]],
  ["shelf", [TAGS.shelves]],
  ["post", [TAGS.posts]],
  ["page", [TAGS.pages]],
]);

/** The tags a tag expires: itself and, for an item, the lists it is in. */
const expanded = (tag: string) => [tag, ...(tag.includes(":") ? (LISTS_OF.get(tag.split(":", 1)[0]) ?? []) : [])];

/** The signature a body sent with `secret` carries. */
const signatureOf = (body: string, secret: string) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

/** The two the same, without the time it takes to compare them saying how much of them is (both hashed to one length). */
function same(given: string, expected: string) {
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

export async function POST(request: Request) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) return problem(503, "Service Unavailable", "Revalidation is not set up (REVALIDATE_SECRET)", "NOT_CONFIGURED");

  const raw = await bodyText(request, MAX_BODY);
  if (raw === null) return problem(413, "Content Too Large", `The body may be at most ${MAX_BODY} bytes`, "BODY_TOO_LARGE");
  if (!same(request.headers.get("x-signature") ?? "", signatureOf(raw, secret))) {
    return problem(401, "Unauthorized", "Missing or wrong X-Signature", "BAD_SIGNATURE");
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return problem(400, "Bad Request", 'The body must be JSON: { "tags": [...] }', "BAD_BODY");
  }
  const tags = (body as { tags?: unknown } | null)?.tags;
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > MAX_TAGS) {
    return problem(400, "Bad Request", `"tags" must list 1 to ${MAX_TAGS} tags`, "BAD_TAGS");
  }
  const unknown = tags.filter((t) => typeof t !== "string" || !TAG_PATTERN.test(t));
  if (unknown.length) return problem(400, "Bad Request", `Unknown tags: ${unknown.slice(0, 5).map(String).join(", ")}`, "BAD_TAGS");

  const unique = [...new Set((tags as string[]).flatMap(expanded))];
  for (const tag of unique) revalidateTag(tag, { expire: 0 });
  return Response.json({ data: { revalidated: unique } }, { headers: { "Cache-Control": "no-store" } });
}
