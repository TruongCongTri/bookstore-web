"use client";

import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@/components/providers/Query";
import { bookDetailQuery } from "@/lib/api/browser";
import { readCart, writeCart } from "@/lib/cartStorage";
import { clearReturn, peekReturn } from "@/lib/returnTo";
import type { Book, HomeData } from "@/lib/sanho/types";
import { shelfOrder } from "@/lib/shelf";
import { scopeFromSearch, scopedStream } from "@/lib/shelfScope";
import { BottomBar } from "./BottomBar";
import { Catalog } from "./Catalog";
import { CustomCursor } from "./CustomCursor";
import { Footer } from "./Footer";
import { LookInside } from "./LookInside";
import { Nav } from "./Nav";
import { Reviews } from "./Reviews";
import { ScrollBar } from "./ScrollBar";
import { SmoothScroll } from "./SmoothScroll";
import { Stage } from "./Stage";
import { HomeContext, createHomeStore, createMotion, useHome, type HomeActions, type HomeStore, type Theme } from "./store";
import { NO_FILTER, filterFromSearch, sameFilter } from "@/lib/catalogFilter";

const isTheme = (t: string | null): t is Theme => t === "morning" || t === "color" || t === "night";

/** `/cart`: the cart page (drawn over the home page). */
export function isCartPath(pathname: string | null) {
  return !!pathname && /^\/cart\/?$/.test(pathname);
}

/** `/book/<slug>` → that book's index, anything else → null (the home page). */
export function bookFromPath(pathname: string | null, data: HomeData): number | null {
  const m = pathname?.match(/^\/book\/([^/]+)\/?$/);
  if (!m) return null;
  const slug = decodeURIComponent(m[1]);
  const i = data.books.findIndex((b) => b.slug === slug);
  return i >= 0 ? i : null;
}

/**
 * The home page's URL holds the shelf's search and filters (`/?the-loai=van-hoc`):
 * read on arrival and whenever the reader goes back or forward.
 */
function useFilterFromUrl(store: HomeStore) {
  useEffect(() => {
    const read = () => {
      if (window.location.pathname !== "/") return;
      const next = filterFromSearch(window.location.search);
      if (!sameFilter(next, store.get().filter)) store.set({ filter: next });
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [store]);
}

/**
 * A book page opened from a shelf (`?tu-sach=gioi`) reads on through that
 * shelf only: the scope is read from the URL on arrival and whenever the
 * page moves to another book's or back home (before the stage acts on the
 * move, so its stream is already the shelf's). The browser's own query
 * string is read, not useSearchParams, which would keep the home page from
 * being rendered on the server.
 */
function useShelfScope(store: HomeStore, data: HomeData, pathname: string) {
  useLayoutEffect(() => {
    const st = store.get();
    if (isCartPath(pathname)) return; // the cart: over whatever was showing, which keeps its scope
    const book = bookFromPath(pathname, data);
    const found = book === null ? null : scopeFromSearch(window.location.search);
    const order = found && book !== null ? scopedStream(data.books, found.shelf, found.filter, book) : null;
    if (!found || !order) {
      if (st.scope) store.set({ scope: null });
      // Home again: whatever shelf a book was opened from is left behind.
      if (pathname === "/") clearReturn();
      return;
    }
    const was = st.scope;
    if (was && was.shelf === found.shelf.slug && sameFilter(was.filter, found.filter) && book !== null && was.order.includes(book)) return;
    store.set({ scope: { shelf: found.shelf.slug, title: found.shelf.title, filter: found.filter, order } });
  }, [pathname, data, store]);
}

export default function HomeExperience({ data, year, children }: { data: HomeData; year: number; children?: ReactNode }) {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const [ctx] = useState(() => {
    const featured = data.featured.length;
    const { seed } = shelfOrder(data.books.length, featured);
    // A book URL opens straight on its detail page (rendered on the server too); the cart's over the home page.
    const book = bookFromPath(pathname, data);
    const cartView = isCartPath(pathname);
    // That page's detail is in the server's HTML and comes with the page (BookDetailSeed): not to be fetched meanwhile.
    if (book !== null) queryClient.expect(bookDetailQuery(data.books[book].id).queryKey);
    return {
      store: createHomeStore({
        selected: book !== null && book >= featured ? book : seed,
        current: book ?? 0,
        phase: featured > 0 && (book === null || book < featured) ? "featured" : "shelf",
        section: book !== null ? "detail" : featured > 0 ? "featured" : "shelf",
        cart: [],
        lookInside: null,
        hovered: -1,
        sceneReady: false,
        theme: "morning",
        stageActive: true,
        detail: book !== null,
        detailReturn: book !== null && book >= featured ? "shelf" : "home",
        formatHover: null,
        cartReady: false,
        cartView,
        cartHover: -1,
        cartPick: -1,
        cartAsk: -1,
        filter: NO_FILTER,
        reading: null,
        scope: null,
        cartFrom: null,
      }),
      motion: createMotion(),
      actions: { current: null as HomeActions | null },
    };
  });

  useFilterFromUrl(ctx.store);
  useShelfScope(ctx.store, data, pathname);

  // The cart opened from one of the shelves' pages: Esc goes back there.
  useLayoutEffect(() => {
    const { store } = ctx;
    const mark = store.get().cartView ? peekReturn() : null;
    if (mark && mark.shelf === null) store.set({ cartFrom: mark.title });
  }, [ctx]);

  // Browser-only state: saved theme (already applied pre-paint) and cart.
  useEffect(() => {
    const { store } = ctx;
    const ids = new Set(data.books.map((b) => b.id));
    const cart = readCart().filter((id) => ids.has(id));
    const theme = document.documentElement.getAttribute("data-theme");
    store.set({ cart, cartReady: true, theme: isTheme(theme) ? theme : "morning" });

    let last = store.get().cart;
    return store.subscribe(() => {
      const next = store.get().cart;
      if (next === last) return;
      last = next;
      writeCart(next);
    });
  }, [ctx, data.books]);

  return (
    <HomeContext value={ctx}>
      <SmoothScroll fromTop={!ctx.store.get().detail} anchors={false}>
        <Nav books={data.books} featured={data.featured} />
        <main>
          <Stage data={data} pathname={pathname} />
          <HomeOnly>
            <Catalog books={data.books} featuredCount={data.featured.length} />
            <Reviews posts={data.posts} blog={data.blog} />
          </HomeOnly>
        </main>
        <Footer year={year} />
        <DetailPrefetch books={data.books} />
        <BottomBar books={data.books} />
        <LookInside books={data.books} />
        <div className="grain" aria-hidden />
        <HomeScrollBar />
        <CustomCursor />
        {children}
      </SmoothScroll>
    </HomeContext>
  );
}

/** The scrollbar, light over the dark reviews section. */
function HomeScrollBar() {
  const night = useHome((s) => s.section === "reviews");
  return <ScrollBar tone={night ? "night" : undefined} />;
}

/** Sections that belong to the home page only (hidden, not unmounted, while a detail page shows). */
function HomeOnly({ children }: { children: ReactNode }) {
  const detail = useHome((s) => s.detail);
  return <div hidden={detail}>{children}</div>;
}

/**
 * The book in front (and the one pointed at), its detail fetched ahead once it has stayed there a moment: opened, its
 * page and its pages are there at once.
 */
function DetailPrefetch({ books }: { books: Book[] }) {
  const client = useQueryClient();
  const current = useHome((s) => s.current);
  const hovered = useHome((s) => s.hovered);
  useEffect(() => {
    const ids = [current, hovered].filter((i) => i >= 0 && i < books.length).map((i) => books[i].id);
    if (!ids.length) return;
    const t = window.setTimeout(() => ids.forEach((id) => client.prefetch(bookDetailQuery(id))), 300);
    return () => window.clearTimeout(t);
  }, [client, books, current, hovered]);
  return null;
}
