"use client";

import { useMemo } from "react";
import { PageLink } from "@/components/transitions/PageLink";
import { matchBooks, sameFilter, searchFromFilter, type ShelfFilter } from "@/lib/catalogFilter";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import { HOME_ANCHORS } from "@/lib/homeSections";
import { booksOn, SHELVES_PATH } from "@/lib/sanho/shelves";
import type { Book } from "@/lib/sanho/types";
import { shelfOrder } from "@/lib/shelf";
import { ShelfFilters } from "@/components/bookshelf/ShelfFilters";
import { useSiteData } from "@/components/providers/SiteData";
import { ReefRow } from "@/components/shelves/ReefRow";
import { CoralMark } from "./CoralMark";
import { useHome, useHomeActions, useHomeStore } from "./store";

/**
 * "Tìm sách": search, filter and sort the shelf. The matching books are what
 * the 3D shelf above shows (the others sink out of the row); this section
 * only holds the controls and the count. Every change goes into the URL, so
 * Back steps through earlier filters (typing replaces the entry instead of
 * adding one per letter).
 */
export function Catalog({ books, featuredCount }: { books: Book[]; featuredCount: number }) {
  const store = useHomeStore();
  const actions = useHomeActions();
  const filter = useHome((s) => s.filter);
  const order = useMemo(() => shelfOrder(books.length, featuredCount).order, [books.length, featuredCount]);
  const matches = useMemo(() => matchBooks(books, order, filter), [books, order, filter]);
  const { site, shelves } = useSiteData();
  const shelfCounts = useMemo(() => Object.fromEntries(shelves.map((s) => [s.slug, booksOn(s, books).length])), [shelves, books]);

  const apply = (patch: Partial<ShelfFilter>, how: "push" | "replace") => {
    const next = { ...store.get().filter, ...patch };
    if (sameFilter(next, store.get().filter)) return;
    store.set({ filter: next });
    const url = `${window.location.pathname}${searchFromFilter(next, window.location.search)}${window.location.hash}`;
    if (how === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  };

  return (
    <section id={HOME_ANCHORS.catalog} aria-labelledby="home-catalog-title" className="relative z-[25] bg-surface px-2 pb-20 pt-[13px] md:px-4">
      <div className="coral-corner coral-corner--catalog" aria-hidden>
        <div>
          <CoralMark grow whole sway />
        </div>
      </div>
      <div className="border-t border-ink/35 pt-[9px]">
        <p className="t-label text-[11px]">[ {upper(copy.catalog.label)} ]</p>
      </div>
      <h2
        id="home-catalog-title"
        className="t-display mb-[14px] mt-[18px] text-[clamp(64px,12vw,137.5px)] font-light leading-none tracking-[-0.02em]"
        style={{ fontVariationSettings: '"wdth" 82', fontStretch: "82%" }}
      >
        {copy.catalog.title}
      </h2>
      <p className="-mt-[10px] text-[15px] leading-[1.25] min-[900px]:max-w-[calc(40vw-50px)] min-[900px]:text-[17px] min-[900px]:leading-[1.5]">
        {copy.catalog.intro}
      </p>

      <ShelfFilters books={books} filter={filter} matches={matches.length} onChange={apply} onShow={actions.showShelf} />

      {/* Or browse by shelf: each with its creature, to its own page. */}
      <nav aria-labelledby="home-shelves-title" className="mt-20 md:mt-24">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-t border-ink/35 pt-[9px]">
          <h3 id="home-shelves-title" className="t-label text-[11px]">
            [ {upper(copy.catalog.shelves(site.name))} ]
          </h3>
          <PageLink href={SHELVES_PATH} className="t-label text-[11px] underline underline-offset-4 hover:decoration-2">
            {upper(copy.catalog.allShelves)} →
          </PageLink>
        </div>
        <ReefRow shelves={shelves} counts={shelfCounts} bookColours />
      </nav>
    </section>
  );
}

