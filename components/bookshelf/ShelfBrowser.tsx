"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLenis } from "@/components/home/SmoothScroll";
import { filterFromSearch, isFiltered, NO_FILTER, sameFilter, searchFromFilter, type ShelfFilter } from "@/lib/catalogFilter";
import type { ShelfBook } from "@/lib/sanho/shelfBook";
import type { ShelfSlug } from "@/lib/sanho/shelves";
import { shelfRow } from "@/lib/shelfScope";
import { BookShelf } from "./BookShelf";
import { ShelfFilters } from "./ShelfFilters";

/**
 * A set of books to browse: the 3D shelf, then "Tìm sách"'s search, filters
 * and sort under it (the shelf shows only what they keep, in their order).
 * As on the home page, the page's URL holds them (`?gia=duoi-150k`), so a
 * filtered shelf can be shared and Back steps through earlier filters; and
 * a book opened from the shelf reads on through what they keep.
 */
export function ShelfBrowser({
  shelf,
  books,
  label,
  backTitle,
}: {
  shelf: ShelfSlug;
  books: ShelfBook[];
  label: string;
  backTitle: string;
}) {
  const lenis = useLenis();
  const [filter, setFilter] = useState<ShelfFilter>(NO_FILTER);
  const filterRef = useRef(filter);
  useLayoutEffect(() => {
    filterRef.current = filter;
  }, [filter]);

  // Read on arrival, and whenever the reader goes back or forward.
  useEffect(() => {
    const read = () => {
      const next = filterFromSearch(window.location.search);
      if (sameFilter(next, filterRef.current)) return;
      filterRef.current = next;
      setFilter(next);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  const order = useMemo(() => (isFiltered(filter) ? shelfRow(books, filter) : undefined), [books, filter]);

  const apply = (patch: Partial<ShelfFilter>, how: "push" | "replace") => {
    const next = { ...filterRef.current, ...patch };
    if (sameFilter(next, filterRef.current)) return;
    filterRef.current = next;
    setFilter(next);
    const url = `${window.location.pathname}${searchFromFilter(next, window.location.search)}${window.location.hash}`;
    if (how === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  };

  // "Xem trên tủ sách ↑": up to the shelf, just under the page's bar.
  const shelfRef = useRef<HTMLDivElement>(null);
  const show = () => {
    const el = shelfRef.current;
    if (!el) return;
    const bar = document.querySelector<HTMLElement>(".shelf-head")?.offsetHeight ?? 0;
    const quick = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (lenis)
      lenis.scrollTo(el, {
        offset: -bar,
        duration: quick ? 0.01 : 1.1,
        force: true,
      });
    else
      window.scrollTo({
        top: el.getBoundingClientRect().top + window.scrollY - bar,
        behavior: quick ? "auto" : "smooth",
      });
  };

  return (
    <>
      <div ref={shelfRef} className="mt-4">
        <BookShelf
          books={books}
          shelf={shelf}
          order={order}
          filter={filter}
          label={label}
          backTitle={backTitle}
          onReset={() => apply(NO_FILTER, "push")}
        />
      </div>
      <div className="shelf-pad">
        <ShelfFilters books={books} filter={filter} matches={order?.length ?? books.length} onChange={apply} onShow={show} />
      </div>
    </>
  );
}
