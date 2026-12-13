import { cacheLife } from "next/cache";

/** This year, for the footer's copyright line: cached for days, so pages can still be prerendered. */
export async function getCopyrightYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}
