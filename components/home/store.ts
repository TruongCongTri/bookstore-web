"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import type { ShelfFilter } from "@/lib/catalogFilter";
import type { ShelfSlug } from "@/lib/sanho/shelves";

export type Phase = "featured" | "shelf";
export type Section = "featured" | "shelf" | "detail" | "catalog" | "reviews" | "footer";
export type Theme = "morning" | "color" | "night";
/** The editions a book page lists (San Hô sells the hardcover; the others are shown as not yet published). */
export type BookFormat = "hardcover" | "paperback" | "ebook" | "audiobook";

export interface HomeState {
  /** Book shown face-out on the shelf (index into books). */
  selected: number;
  /** Book the UI is currently "about" (featured tour or shelf selection). */
  current: number;
  phase: Phase;
  section: Section;
  /** Ids of books in the (local) cart: one entry per copy, lines in the order they were first added. */
  cart: number[];
  /** The saved cart has been read from this browser (until then an empty cart means "not known yet"). */
  cartReady: boolean;
  /** Book index whose sample pages are open, if any. */
  lookInside: number | null;
  /** Hovered shelf book (index) or -1. */
  hovered: number;
  /** First textures are in and the intro may start. */
  sceneReady: boolean;
  theme: Theme;
  /** The featured tour / shelf fills the viewport (it hasn't started scrolling away). */
  stageActive: boolean;
  /** A book's detail page is showing (`current` is that book). */
  detail: boolean;
  /** Where Esc from the detail page leads: the featured tour or the shelf. */
  detailReturn: "home" | "shelf";
  /** The edition row under the pointer on a detail page: the 3D book shows it (paperback, e-book, audiobook). */
  formatHover: BookFormat | null;
  /** The cart page (`/cart`) is showing, over whichever page it was opened from. */
  cartView: boolean;
  /** Book (index) whose line in the cart the pointer is on: its copies stand out of the 3D stack. −1 for none. */
  cartHover: number;
  /** Book (index) pointed at in the 3D stack itself (not its line in the summary): what can be done to it shows by it. −1 for none. */
  cartPick: number;
  /** Book (index) whose copies are about to be taken out of the cart, all of them, asked first: it stands out of the stack meanwhile. −1 for none. */
  cartAsk: number;
  /** "Tìm sách": the search, filters and sort the shelf shows (mirrors the home page's URL). */
  filter: ShelfFilter;
  /**
   * Đọc thử: the book open in the reader (on its detail page, or where it
   * stands on the home page), the spread showing and the last one, and
   * whether the page is up close (zoomed in to read).
   */
  reading: { index: number; spread: number; max: number; where: "detail" | "home"; zoom: boolean; center?: boolean } | null;
  /**
   * A book page opened from a shelf (`?tu-sach=<shelf>`, lib/shelfScope.ts):
   * it reads on through that shelf's books only — `order`, indices into
   * books, top to bottom, as the shelf's row stood (as it was filtered) —
   * and Esc goes back to the shelf ("[Esc] về Tủ sách Giới").
   */
  scope: { shelf: ShelfSlug; title: string; filter: ShelfFilter; order: number[] } | null;
  /** The cart, opened from one of the shelves' pages: what that page is called (Esc goes back there). */
  cartFrom: string | null;
}

/** Page-level moves the stage animates; registered by <Stage> once it has mounted. */
export interface HomeActions {
  /** Open book `index`'s detail page (from the tour, the shelf, or a link). */
  openDetail(index: number): void;
  /** Leave the detail page for the tour or the shelf. */
  closeDetail(): void;
  /** Open the cart page over the current page. */
  openCart(): void;
  /** Go back from the cart page to the page it was opened over (or on to book `toBook`'s page). */
  closeCart(toBook?: number): void;
  /** Scroll up to the shelf (to see what a search or filter left on it). */
  showShelf(): void;
  /** Open book `index` to read its first pages, where it is (`center`: in the middle of the screen, over the page). */
  openBook(index: number, opts?: { center?: boolean }): void;
  /**
   * A book page: whether its book can be opened where it is — the reader is
   * still at its introduction, the book on its panel beside it — or has read
   * past it ("away").
   */
  readPlace(index: number): "here" | "away";
  /** Go back up to book `index`'s introduction, then open it there. */
  openAtIntro(index: number): void;
  /** Close the book being read. */
  closeBook(): void;
  /** Turn a page of the book being read (1 forward, −1 back). */
  turnPage(dir: 1 | -1): void;
  /** Bring the open book's pages up close to read them (true), or back (false). */
  zoomBook(on: boolean): void;
}

type Listener = () => void;

export function createHomeStore(initial: HomeState) {
  let state = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => state,
    set(patch: Partial<HomeState> | ((s: HomeState) => Partial<HomeState>)) {
      const next = typeof patch === "function" ? patch(state) : patch;
      let changed = false;
      for (const key in next) {
        if (!Object.is(next[key as keyof HomeState], state[key as keyof HomeState])) {
          changed = true;
          break;
        }
      }
      if (!changed) return;
      state = { ...state, ...next };
      listeners.forEach((l) => l());
    },
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type HomeStore = ReturnType<typeof createHomeStore>;

/**
 * Per-frame values written by the scroll/animation loop and read by the
 * WebGL scene and the title marquee. Deliberately not React state.
 */
export interface Motion {
  /** Featured tour progress in book units; reaches `featuredCount` at the shelf. */
  t: number;
  /** Intro offset added to `t`: the first book arrives as if scrolled in from one section below. */
  intro: number;
  /** Scroll speed in viewport heights per second. */
  speed: number;
}

export function createMotion(): Motion {
  return { t: 0, intro: -1, speed: 0 };
}

export const HomeContext = createContext<{ store: HomeStore; motion: Motion; actions: { current: HomeActions | null } } | null>(
  null,
);

function useHomeContext() {
  const ctx = useContext(HomeContext);
  if (!ctx) throw new Error("useHome must be used inside <HomeExperience>");
  return ctx;
}

/** Subscribe to a slice of home state. Selectors must return primitives or stable references. */
export function useHome<T>(selector: (s: HomeState) => T): T {
  const { store } = useHomeContext();
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.get()),
    () => selector(store.get()),
  );
}

export function useHomeStore() {
  return useHomeContext().store;
}

export function useMotion() {
  return useHomeContext().motion;
}

/** Calls into the stage's page transitions (no-ops until the stage has mounted). */
export function useHomeActions(): HomeActions {
  const { actions } = useHomeContext();
  return {
    openDetail: (index) => actions.current?.openDetail(index),
    closeDetail: () => actions.current?.closeDetail(),
    openCart: () => actions.current?.openCart(),
    closeCart: (toBook) => actions.current?.closeCart(toBook),
    showShelf: () => actions.current?.showShelf(),
    openBook: (index, opts) => actions.current?.openBook(index, opts),
    readPlace: (index) => actions.current?.readPlace(index) ?? "here",
    openAtIntro: (index) => actions.current?.openAtIntro(index),
    closeBook: () => actions.current?.closeBook(),
    turnPage: (dir) => actions.current?.turnPage(dir),
    zoomBook: (on) => actions.current?.zoomBook(on),
  };
}

export function useHomeActionsRef() {
  return useHomeContext().actions;
}
