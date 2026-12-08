"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { HomeData } from "@/lib/sanho/types";
import { shelfOrder } from "@/lib/shelf";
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

const CART_KEY = "sanho-cart";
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

export default function HomeExperience({ data, year, children }: { data: HomeData; year: number; children?: ReactNode }) {
  const pathname = usePathname();
  const [ctx] = useState(() => {
    const featured = data.featured.length;
    const { seed } = shelfOrder(data.books.length, featured);
    // A book URL opens straight on its detail page (rendered on the server too); the cart's over the home page.
    const book = bookFromPath(pathname, data);
    const cartView = isCartPath(pathname);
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
        filter: NO_FILTER,
        reading: null,
      }),
      motion: createMotion(),
      actions: { current: null as HomeActions | null },
    };
  });

  useFilterFromUrl(ctx.store);

  // Browser-only state: saved theme (already applied pre-paint) and cart.
  useEffect(() => {
    const { store } = ctx;
    let cart: number[] = [];
    try {
      const saved = JSON.parse(localStorage.getItem(CART_KEY) ?? "[]");
      if (Array.isArray(saved)) cart = saved.filter((id) => data.books.some((b) => b.id === id));
    } catch {
      /* ignore corrupt storage */
    }
    const theme = document.documentElement.getAttribute("data-theme");
    store.set({ cart, cartReady: true, theme: isTheme(theme) ? theme : "morning" });

    let last = store.get().cart;
    return store.subscribe(() => {
      const next = store.get().cart;
      if (next === last) return;
      last = next;
      try {
        localStorage.setItem(CART_KEY, JSON.stringify(next));
      } catch {
        /* private mode */
      }
    });
  }, [ctx, data.books]);

  return (
    <HomeContext value={ctx}>
      <SmoothScroll fromTop={!ctx.store.get().detail}>
        <Nav books={data.books} />
        <main>
          <Stage data={data} pathname={pathname} />
          <HomeOnly>
            <Catalog books={data.books} featuredCount={data.featured.length} />
            <Reviews posts={data.posts} />
          </HomeOnly>
        </main>
        <Footer year={year} />
        <BottomBar books={data.books} />
        <LookInside books={data.books} />
        <div className="grain" aria-hidden />
        <ScrollBar />
        <CustomCursor />
        {children}
      </SmoothScroll>
    </HomeContext>
  );
}

/** Sections that belong to the home page only (hidden, not unmounted, while a detail page shows). */
function HomeOnly({ children }: { children: ReactNode }) {
  const detail = useHome((s) => s.detail);
  return <div hidden={detail}>{children}</div>;
}
