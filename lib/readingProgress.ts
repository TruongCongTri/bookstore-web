/**
 * Đọc thử: where each book was last read, so it opens there again — the
 * spread showing when it was left, by book slug, kept in this browser (like
 * a bookmark left in the book).
 */

const KEY = "sanho-doc-thu";

function readAll(): Record<string, number> {
  try {
    const raw = localStorage.getItem(KEY);
    const all: unknown = raw ? JSON.parse(raw) : null;
    return all && typeof all === "object" && !Array.isArray(all) ? (all as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** The spread book `slug` was left open at (1 = its first pages), or null if it hasn't been read here. */
export function savedSpread(slug: string): number | null {
  const n = readAll()[slug];
  return typeof n === "number" && Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
}

/** Remember that book `slug` is open at `spread` (the endpapers count as its first pages). */
export function saveSpread(slug: string, spread: number) {
  try {
    const all = readAll();
    all[slug] = Math.max(1, Math.floor(spread));
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* private mode */
  }
}
