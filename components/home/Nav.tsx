"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import { useCartInAir } from "@/lib/cartFlight";
import { isFiltered, matchBooks, type ShelfFilter } from "@/lib/catalogFilter";
import gsap from "gsap";
import { useSiteData } from "@/components/providers/SiteData";
import { copy } from "@/lib/copy";
import { HOME_ANCHORS } from "@/lib/homeSections";
import { upper } from "@/lib/format";
import { shelfBySlug } from "@/lib/sanho/shelves";
import type { Book, FeaturedEntry } from "@/lib/sanho/types";
import { BLOG_PATH } from "@/lib/site";
import { PageLink } from "@/components/transitions/PageLink";
import { CoralMark } from "./CoralMark";
import { useHome, useHomeActions, useHomeStore, type Theme } from "./store";

const THEMES: Theme[] = ["morning", "color", "night"];

function ThemeIcon({ theme }: { theme: Theme }) {
  if (theme === "night") {
    return (
      <svg viewBox="0 0 20 20" className="size-[18px]" aria-hidden>
        <path d="M14.5 12.9A6.2 6.2 0 0 1 7.1 5.5 6.2 6.2 0 1 0 14.5 12.9Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  if (theme === "color") {
    return (
      <svg viewBox="0 0 20 20" className="size-[18px]" aria-hidden>
        {/* Half ink, half page: the page follows the book. */}
        <circle cx="10" cy="10" r="5.6" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <path d="M10 4.4a5.6 5.6 0 0 1 0 11.2Z" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" className="size-[18px]" aria-hidden>
      <circle cx="10" cy="10" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.2" />
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return (
          <line
            key={i}
            x1={10 + Math.cos(a) * 5.6}
            y1={10 + Math.sin(a) * 5.6}
            x2={10 + Math.cos(a) * 8.2}
            y2={10 + Math.sin(a) * 8.2}
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
}

function ThemeSwitcher() {
  const store = useHomeStore();
  const theme = useHome((s) => s.theme);

  const apply = (next: Theme) => {
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("sanho-theme", next);
    } catch {
      /* private mode */
    }
    store.set({ theme: next });
  };

  // The active theme sits on the right; the others fan out on hover / focus.
  const others = THEMES.filter((t) => t !== theme);
  return (
    <div role="group" aria-label="Giao diện" className="group/theme flex items-center gap-1">
      {others.map((t, i) => (
        <button
          key={t}
          type="button"
          onClick={() => apply(t)}
          aria-label={`Giao diện ${copy.theme[t]}`}
          className="grid size-7 translate-x-2 place-items-center opacity-0 transition-[opacity,translate] duration-300 group-hover/theme:translate-x-0 group-hover/theme:opacity-100 group-focus-within/theme:translate-x-0 group-focus-within/theme:opacity-100"
          style={{ transitionDelay: `${(others.length - i) * 60}ms` }}
        >
          <ThemeIcon theme={t} />
        </button>
      ))}
      <button
        type="button"
        onClick={() => apply(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length])}
        aria-label={`Giao diện: ${copy.theme[theme]} — đổi giao diện`}
        className="grid size-7 place-items-center"
      >
        <ThemeIcon theme={theme} />
      </button>
    </div>
  );
}

/** How many books a search or filter leaves on the shelf (null: none set; 0: nothing matches). */
function useShelfCount(books: Book[], filter: ShelfFilter) {
  return useMemo(() => (isFiltered(filter) ? matchBooks(books, books.map((_, i) => i), filter).length : null), [books, filter]);
}

export function Nav({ books, featured }: { books: Book[]; featured: FeaturedEntry[] }) {
  const { site } = useSiteData();
  const cartView = useHome((s) => s.cartView);
  const current = useHome((s) => s.current);
  const section = useHome((s) => s.section);
  const stageActive = useHome((s) => s.stageActive);
  const detail = useHome((s) => s.detail);
  const detailReturn = useHome((s) => s.detailReturn);
  // Opened from one of the shelves' pages: Esc goes back there, and says so.
  const shelfTitle = useHome((s) => s.scope?.title ?? null);
  const cartFrom = useHome((s) => s.cartFrom);
  const actions = useHomeActions();
  const count = useHome((s) => s.cart.length);
  // Copies on their way into the cart (lib/cartFlight.ts) are counted as they land.
  const inAir = useCartInAir();
  const shown = Math.max(0, count - inAir);
  const countRef = useRef<HTMLSpanElement>(null);
  const firstCount = useRef(true);

  useEffect(() => {
    if (firstCount.current) {
      firstCount.current = false;
      return;
    }
    gsap.fromTo(countRef.current, { yPercent: -60, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.45, ease: "back.out(2)" });
  }, [shown]);

  const tone = !cartView && section === "reviews" ? "light" : "dark";
  // A searched or filtered shelf says so (and how many books it shows).
  const filter = useHome((s) => s.filter);
  const shelfCount = useShelfCount(books, filter);
  // The tour is a section per shelf, and says whose (the book in front is that section's).
  const tourSlug = !cartView && section === "featured" ? featured[current]?.shelf : undefined;
  const tourShelf = tourSlug ? shelfBySlug(tourSlug) : undefined;
  const label = cartView
    ? copy.cart
    : tourShelf
      ? `${copy.sectionLabels.featured} · ${tourShelf.title}`
      : section === "shelf" && shelfCount !== null
        ? `${copy.catalog.filteredShelf} · ${shelfCount}/${books.length}`
        : copy.sectionLabels[section];
  // While the 3D stage fills the screen the nav is see-through (books can fly
  // past it); once the page scrolls on, content slides under a solid bar —
  // over the footer, the endpaper (`.endpaper` gives it the paper's colours).
  const background = cartView
    ? "bg-surface"
    : stageActive
      ? "bg-transparent"
      : tone === "light"
        ? "bg-night"
        : section === "footer"
          ? "endpaper"
          : "bg-surface";

  return (
    <header
      data-ui
      data-tone={background === "bg-night" ? "night" : undefined}
      className={`fixed inset-x-0 top-0 z-50 px-2 transition-colors duration-300 md:px-4 ${background} ${tone === "light" ? "text-on-night" : "text-ink"}`}
      style={{ height: "var(--nav-h)" }}
    >
      <a
        href={`#${HOME_ANCHORS.reviews}`}
        className="sr-only-focusable t-label absolute left-2 top-2 z-10 rounded bg-surface px-3 py-2 text-ink"
      >
        Bỏ qua tủ sách
      </a>
      <div className="flex h-[calc(var(--nav-h)*0.58)] items-center justify-between border-b border-current">
        {/* The wordmark, with the coral from the books' endpapers before it. */}
        <Link
          href="/"
          aria-label={site.name}
          className="nav-brand flex items-center gap-[0.4em] font-mono text-[17px] uppercase leading-none tracking-[0.03em] md:text-[20px]"
        >
          <CoralMark className="nav-mark" />
          {site.name}
        </Link>
        <div className="relative flex items-center gap-4">
          {/* The shelves' pages, and the blog's. */}
          <PageLink href="/tu-sach" className="t-label hidden px-1 py-0.5 underline-offset-4 hover:underline min-[480px]:inline-block">
            [ {upper(copy.nav.shelves)} ]
          </PageLink>
          <PageLink href={BLOG_PATH} className="t-label hidden px-1 py-0.5 underline-offset-4 hover:underline min-[640px]:inline-block">
            [ {upper(copy.nav.reviews)} ]
          </PageLink>
          {/* The cart page (and back); in coral once there is something in it (coral marks what you act on). */}
          <button
            type="button"
            data-cart-button
            data-cart-target
            aria-label={`${copy.cartPage.open}: ${count}`}
            aria-current={cartView ? "page" : undefined}
            onClick={() => (cartView ? actions.closeCart() : actions.openCart())}
            className={`t-label flex items-center gap-1 px-1 py-0.5 transition-colors duration-300 ${shown > 0 || cartView ? "bg-coral text-on-coral" : ""}`}
          >
            [ {upper(copy.cart)}{" "}
            <span className="inline-block overflow-hidden">
              <span ref={countRef} className="inline-block tabular-nums">
                {shown}
              </span>
            </span>{" "}
            ]
          </button>
        </div>
      </div>
      <div className="relative flex h-[calc(var(--nav-h)*0.42)] items-center justify-between">
        <span className="t-label relative block overflow-hidden">
          <span key={label} className="block animate-[label-in_0.6s_var(--ease-out-expo)_both]">
            {tourShelf ? (
              // On the narrowest phones the shelf goes by its name alone.
              <>
                [ {upper(copy.sectionLabels.featured)} · <span className="max-[419px]:hidden">{upper("Tủ sách")} </span>
                {upper(tourShelf.name)} ]
              </>
            ) : (
              <>[ {upper(label)} ]</>
            )}
          </span>
        </span>
        {/* The cart: back to the page it was opened over (Esc), over its column. */}
        {cartView && (
          <button
            type="button"
            onClick={() => actions.closeCart()}
            className="t-label absolute right-10 overflow-hidden min-[900px]:left-[calc(16px+(100vw-32px)*0.6+0.875rem)] min-[900px]:right-auto"
          >
            <span className="block animate-[label-in_0.6s_var(--ease-out-expo)_0.2s_both]">
              ←{" "}
              <span className="hidden min-[900px]:inline">
                {detail
                  ? copy.cartPage.backDetail
                  : cartFrom
                    ? `${copy.backTo} ${cartFrom}`
                    : detailReturn === "shelf"
                      ? copy.cartPage.backShelf
                      : copy.cartPage.backHome}
              </span>
              <span className="min-[900px]:hidden">{detail ? books[current]?.title ?? "" : (cartFrom ?? "Trang chủ")}</span>
            </span>
          </button>
        )}
        {/* A detail page: back to the tour or the shelf (Esc), over the copy column. */}
        {detail && !cartView && (
          <button
            type="button"
            onClick={actions.closeDetail}
            className="t-label absolute right-10 overflow-hidden min-[900px]:left-[calc(60%+0.875rem)] min-[900px]:right-auto"
          >
            <span className="block animate-[label-in_0.6s_var(--ease-out-expo)_0.2s_both]">
              ←{" "}
              <span className="hidden min-[900px]:inline">
                {shelfTitle ? `${copy.backTo} ${shelfTitle}` : detailReturn === "shelf" ? copy.detail.backShelf : copy.detail.backHome}
              </span>
              <span className="min-[900px]:hidden">{shelfTitle ?? (detailReturn === "shelf" ? "Tủ sách" : "Trang chủ")}</span>
            </span>
          </button>
        )}
        <ThemeSwitcher />
      </div>
    </header>
  );
}
