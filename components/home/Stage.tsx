"use client";

import Image from "next/image";
import { PageLink } from "@/components/transitions/PageLink";
import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import type { VirtualScrollData } from "lenis";
import type { BookScene, CarriedBook, DetailItem, ReadRect, SceneBook, SceneCart, SceneReaderEvent } from "@/components/three/BookScene";
import type { ReaderBook } from "@/components/three/readerPages";
import { dropCarry, peekCarry, type BookCarry } from "@/lib/bookCarry";
import { paperMotion, playClosing, playCoverDown, playFlap, playOpen, playPeel, playShut, warmPaper } from "@/lib/bookSound";
import { savedSpread, saveSpread } from "@/lib/readingProgress";
import { coverColours, freePicture, loadImage, scanCover, sized, type Picture } from "@/components/three/imageTools";
import { cartLines } from "@/lib/cart";
import { flyToCart } from "@/lib/cartFlight";
import { markReturn, peekReturn, clearReturn, returnToBook } from "@/lib/returnTo";
import { scopedBookHref, shelfHref } from "@/lib/shelfScope";
import { NO_FILTER, isFiltered, matchBooks, searchFromFilter } from "@/lib/catalogFilter";
import { hexToRgb } from "@/lib/color";
import { copy } from "@/lib/copy";
import { formatPrice, upper } from "@/lib/format";
import { HOME_ANCHORS, fragmentOf, tourAnchors } from "@/lib/homeSections";
import { afterTransition } from "@/lib/pageTransition";
import { PALETTE_KEYS, bookPalette, mixPalettes } from "@/lib/palette";
import { motifOf, shelfBySlug, shelfPath } from "@/lib/sanho/shelves";
import type { BookDetail, HomeData } from "@/lib/sanho/types";
import { shelfOrder } from "@/lib/shelf";
import { MotifMark } from "@/components/marks/MotifMark";
import { useQueryClient } from "@/components/providers/Query";
import { useSiteData } from "@/components/providers/SiteData";
import { bookDetailQuery } from "@/lib/api/browser";
import { siteData } from "@/lib/siteData";
import { CartView } from "./CartView";
import { ReaderBar } from "./ReaderBar";
import { StageLoader, StageReef } from "./StageCoral";
import { DetailStream, createDetailRefs } from "./DetailStream";
import { bookFromPath, isCartPath } from "./HomeExperience";
import { useLenis, useScrollGuard } from "./SmoothScroll";
import { TitleMarquee, type MarqueeHandle, type MarqueeTitle } from "./TitleMarquee";
import { useHome, useHomeActionsRef, useHomeStore, useMotion, type HomeState } from "./store";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/** Minimum time between two shelf steps (arrow keys, wheel), as on a real shelf you can't flick faster. */
const STEP_INTERVAL_MS = 150;

/** Đọc thử in the URL: which book (home page) and which spread. */
const READ_PARAM = "doc-thu";
const PAGE_PARAM = "trang";

/** The book chosen on the shelf, kept for this tab: scrolled away and back (or the page reloaded), it comes out again. */
const SHELF_KEY = "sanho-shelf";

/**
 * A book carried in from a shelf's page waits for its cover in this page's scene: for the sharp one only this long
 * once the small one is in, and for any at most this long (then it flies as it is).
 */
const CARRY_SHARP_MS = 700;
const CARRY_WAIT_MS = 4000;

/**
 * The 3D scene's code (three.js and the scene, a chunk of its own: 180 kB) is asked for as soon as this file runs,
 * while React is still taking the page over — not when the stage's effect gets round to it afterwards, where a slow
 * connection's wait for it came on top (a second and more). Not during a crossing, though: a page arrived at
 * within the site asks when its crossing has ended, as the effect does (see `afterTransition`).
 */
let sceneCode: Promise<typeof import("@/components/three/BookScene")> | undefined;
const loadSceneCode = () => (sceneCode ??= import("@/components/three/BookScene"));
if (typeof window !== "undefined") void afterTransition().then(() => loadSceneCode().catch(() => (sceneCode = undefined)));

/** Lenis's running scroll (not in its typings): moved along with the page when something above the reader changes height. */
type LenisLike = NonNullable<ReturnType<typeof useLenis>>;
type LenisRun = { animate?: { isRunning: boolean; from: number; to: number; value: number } };

/**
 * Scroll by `dy` without the reader seeing anything move (the content above them grew or shrank by `dy`): a glide
 * or wheel scroll under way carries on from the shifted place instead of being cut short.
 */
function shiftScroll(l: LenisLike | null, dy: number) {
  if (!l) return window.scrollBy(0, dy);
  l.resize();
  const run = (l as unknown as LenisRun).animate;
  if (run?.isRunning) {
    run.from += dy;
    run.to += dy;
    run.value += dy;
    l.animatedScroll += dy;
    l.targetScroll += dy;
    window.scrollTo(0, l.animatedScroll);
  } else l.scrollTo(l.scroll + dy, { immediate: true, force: true });
}

/**
 * The book being read on a detail page: where its page's top was on screen, at what scroll, as of frame `frame`. Not
 * `live` if measured as the page closed, or while the stream was still hidden (the page not laid out yet).
 */
type Anchor = { i: number; top: number; y: number; frame: number; live: boolean };

/**
 * Book `a.i`'s page (`el`) back where it was on screen as of `a`: whatever moved it there besides the scroll (a page
 * above it changed height) the scroll takes. `a` then says where it is now, so the same change is never taken twice.
 */
function holdPage(a: Anchor, el: HTMLElement, l: LenisLike | null) {
  const dy = el.getBoundingClientRect().top - (a.top - (window.scrollY - a.y));
  if (Math.abs(dy) < 0.5) return;
  shiftScroll(l, dy);
  a.top = el.getBoundingClientRect().top;
  a.y = window.scrollY;
}

/** Elements whose clicks belong to the DOM, not the 3D shelf. */
const isUi = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest("a,button,input,textarea,select,label,[role=dialog],[data-ui]");

interface Geometry {
  vw: number;
  vh: number;
  /** Height of the nav + title strip. */
  top: number;
  /** Height of the nav (the sections after the stage land under it). */
  nav: number;
  panelH: number;
  /** Scroll offsets at which each featured panel sits right under the strip. */
  settle: number[];
  step: number;
  /** Scroll offset at which the shelf fills the viewport. */
  shelfSettle: number;
  stageEnd: number;
  catalogTop: number;
  reviewsTop: number;
  footerTop: number;
}

/**
 * A book's detail page (Stripe Press's book page). `phase` runs home →
 * opening → detail → closing → home; the animated values are written by
 * GSAP and read every frame by the tick.
 */
interface DetailState {
  phase: "home" | "opening" | "detail" | "closing";
  /** Where the page was opened from: the tour's book, the shelf's cover-out book, or elsewhere (a link, the URL). */
  from: "tour" | "shelf" | "direct";
  /** The book that was on screen when the page opened (it carries over), or −1. */
  origin: number;
  /** The tour/shelf progress underneath while the page shows. */
  frozenT: number;
  /** 0 = home, 1 = detail page: the opened book blends over, the rest of the home sinks away. */
  mix: number;
  /** Opening: the origin's artwork panel narrows from full width (tour) or opens from a slit (shelf). */
  panelOpen: number;
  /** A book URL: the book rises onto its panel (1 → 0). */
  enter: number;
  /** Closing: the book flies up and away (0 → 1). */
  exit: number;
  /** Back on the tour: the featured book drops in from above (1 → 0). */
  drop: number;
  dropIndex: number;
  tl: gsap.core.Timeline | null;
  /** The URL this component last asked for (to tell its own navigations from the reader's). */
  expectedPath: string;
  /** The detail page has a history entry of its own (so Esc can go back). */
  pushed: boolean;
  /** History entries this page has added since it was arrived at (a book page opened from a shelf goes back past them). */
  own: number;
  /** Leaving for a shelf's page: if going back didn't get there, go there instead. */
  leaveTimer: number;
  pendingEnter: boolean;
  pendingLeave: { kind: "tour"; k: number } | { kind: "shelf"; sel: number } | null;
  /** A glide to another book's page (a title clicked): from which book, to which, between which scroll positions. */
  jump: { from: number; to: number; y0: number; y1: number; at: number } | null;
  /** A book carried in from a shelf's page, until it is on its panel. */
  carry: CarryRun | null;
}

/**
 * A book carried in from a shelf's page (lib/bookCarry.ts). Its shelf is held
 * up over the stage as it was left (the picture with the book) until this
 * page's scene has the book; then the book flies from its seat there onto
 * its panel, as from the home page's shelf, while the picture without it
 * sinks away under the canvas.
 */
interface CarryRun {
  data: BookCarry;
  /** Where the book stood, in the stage's own coordinates (the scene's starting pose). */
  from: CarriedBook;
  /** When the page went up holding it (`performance.now()`); −1 until then. */
  since: number;
  flying: boolean;
}

/**
 * The cart page (Stripe Press's cart), over whichever page it was opened
 * from. `phase` runs closed → opening → open → closing → closed; `mix` is
 * written by GSAP and read by the tick (the page's own books slide away as
 * it rises), `stack` says whether the scene builds the pile or slides it away.
 */
interface CartState {
  phase: "closed" | "opening" | "open" | "closing";
  mix: number;
  stack: boolean;
  tl: gsap.core.Timeline | null;
  /** `/cart` has a history entry of its own (so leaving goes back). */
  pushed: boolean;
}

export function Stage({ data, pathname }: { data: HomeData; pathname: string }) {
  const { books, featured } = data;
  const F = featured.length;
  const store = useHomeStore();
  const motion = useMotion();
  const lenis = useLenis();
  const router = useRouter();
  const actionsRef = useHomeActionsRef();
  const queryClient = useQueryClient();
  const { site } = useSiteData();
  const selected = useHome((s) => s.selected);
  const theme = useHome((s) => s.theme);
  const detail = useHome((s) => s.detail);

  // The detail pages: mounted on the first visit (or straight away for a book URL), then kept.
  const [streamOn, setStreamOn] = useState(() => store.get().detail);
  // A book URL's HTML holds just that book's page (no 61 copies of every other
  // book's text per URL); the full stream mounts in the browser right after.
  const [fullStream, setFullStream] = useState(() => !store.get().detail);
  const [firstBook] = useState(() => store.get().current);
  // A book URL's page is in the server's HTML with its book's detail (BookDetailSeed): its copy waits for that.
  const [seededBook] = useState(() => (store.get().detail ? store.get().current : null));
  // A book opened before the stream was mounted: its page alone at first, the rest once it has opened (rendering
  // 62 pages inside the click froze a slow phone for seconds).
  const [streamOnly, setStreamOnly] = useState<number | null>(null);
  const expandAfterOpening = useRef(false);
  const onlyBook = fullStream ? null : (streamOnly ?? firstBook);
  const [detailRefs] = useState(createDetailRefs);
  const streamRef = useRef<HTMLDivElement>(null);
  // A book carried in from a shelf's page opens as from the home page's shelf (see "carried in" below).
  const [carried] = useState(() => (store.get().detail ? peekCarry(books[store.get().current]?.slug) : null));
  // (And the rest of the stream waits for it to land: mounting every page now would hold up its flight.)
  const [streamHeld, setStreamHeld] = useState(() => !!carried);
  const det = useRef<DetailState>({
    phase: store.get().detail ? (carried ? "opening" : "detail") : "home",
    from: carried ? "shelf" : "direct",
    origin: carried ? store.get().current : -1,
    frozenT: 0,
    mix: store.get().detail && !carried ? 1 : 0,
    panelOpen: carried ? 0 : 1,
    enter: store.get().detail && !carried ? 1 : 0,
    exit: 0,
    drop: 0,
    dropIndex: -1,
    tl: null,
    expectedPath: pathname,
    pushed: false,
    own: 0,
    leaveTimer: 0,
    // A book URL positions itself on its page once mounted.
    pendingEnter: store.get().detail,
    pendingLeave: null,
    jump: null,
    carry: carried ? { data: carried, from: carried.cover, since: -1, flying: false } : null,
  });
  /** Book pages: the page colours are being blended by scroll (the palette effect leaves them alone meanwhile). */
  const paletteScrub = useRef(false);
  /**
   * Book pages: straight to these colours (a blend by scroll), the ground to `surface`; `key`, settled on that book's
   * (see the palette effect).
   */
  const pageColours = useRef<(pal: Record<string, string>, surface: string, key?: string) => void>(() => undefined);
  /** The scrolling content (the tour, or the book pages): the page's colours on a book's page are worn around it. */
  const contentRef = useRef<HTMLDivElement>(null);
  const cartCardRef = useRef<HTMLDivElement>(null);
  const pileCtrlRef = useRef<HTMLDivElement>(null);
  const cartSt = useRef<CartState>({
    phase: store.get().cartView ? "open" : "closed",
    mix: store.get().cartView ? 1 : 0,
    stack: true,
    tl: null,
    pushed: false,
  });
  /** Page transitions, assigned once the stage's machinery exists (see "detail pages" below). */
  const ops = useRef<{
    open: (index: number, viaRouter?: boolean) => void;
    close: (viaRouter?: boolean) => void;
    jump: (index: number) => void;
    openCart: (viaRouter?: boolean) => void;
    closeCart: (toBook?: number, viaRouter?: boolean) => void;
    openBook: (index: number, spread?: number, center?: boolean) => void;
    closeBook: () => void;
    zoomBook: (on: boolean) => void;
  }>({
    open: () => {},
    close: () => {},
    jump: () => {},
    openCart: () => {},
    closeCart: () => {},
    openBook: () => {},
    closeBook: () => {},
    zoomBook: () => {},
  });
  /**
   * Đọc thử in the URL (Stripe Press's /page/N): the spread showing as
   * `?trang=N`, and on the home page which book as `?doc-thu=<slug>` — so a
   * page of a book can be linked to. Gone again once the book shuts.
   */
  const syncReadUrl = useCallback((spread?: number) => {
    const r = store.get().reading;
    const url = new URL(window.location.href);
    if (r) {
      if (r.where === "home") url.searchParams.set(READ_PARAM, books[r.index].slug);
      else url.searchParams.delete(READ_PARAM);
      url.searchParams.set(PAGE_PARAM, String(Math.max(1, spread ?? r.spread)));
    } else {
      url.searchParams.delete(READ_PARAM);
      url.searchParams.delete(PAGE_PARAM);
    }
    const next = `${url.pathname}${url.search}${url.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(null, "", next);
  }, [books, store]);
  /** Đọc thử: the scene's events (sounds, the page counter); set once the stage's machinery exists. */
  const readerEvent = useRef<(e: SceneReaderEvent) => void>(() => undefined);
  const readerBarRef = useRef<HTMLDivElement>(null);
  /** "[ × ] Đóng sách" pinned to the sample's last page while it lies open there. */
  const readerEndRef = useRef<HTMLButtonElement>(null);
  const openPillRef = useRef<HTMLDivElement>(null);
  const indexById = useMemo(() => new Map(books.map((b, i) => [b.id, i])), [books]);
  // Each book's creature, for the reef behind the shelf.
  const reefMotifs = useMemo(() => books.map((b) => motifOf(b)), [books]);

  const stageRef = useRef<HTMLElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const panelRefs = useRef<HTMLElement[]>([]);
  const marqueeRef = useRef<MarqueeHandle>(null);
  const sceneRef = useRef<BookScene | null>(null);
  const lenisRef = useRef(lenis);
  const geo = useRef<Geometry | null>(null);
  const reduced = useRef(false);
  /** The book being read on a detail page, and where its page's top was on screen (see Anchor). */
  const anchor = useRef<Anchor | null>(null);
  const autoplay = useRef<{ cancelled: boolean; running: boolean; call: gsap.core.Tween | null }>({
    cancelled: false,
    running: false,
    call: null,
  });
  /** Queued arrow-key / wheel steps along the shelf (at most three ahead). */
  const steps = useRef({ pending: 0, last: 0 });
  /** "+ Chi tiết +" / "+ Đọc thử +" pills over the cover-out book while the mouse is on it. */
  const pillsRef = useRef<HTMLDivElement>(null);
  const pills = useRef({ visible: false, sel: -1 });
  /** Each book's own colour (sampled from its cover by the scene) for the "Màu sách" theme. */
  const palettes = useRef(new Map<number, { r: number; g: number; b: number }>());
  /** Bumped with every colour set in `palettes` (the sheets on a book's page are repainted when it changes). */
  const paletteRev = useRef(0);
  const applyPalette = useRef<() => void>(() => undefined);

  const showPills = useCallback((on: boolean) => {
    const el = pillsRef.current;
    const p = pills.current;
    if (!el || p.visible === on) return;
    p.visible = on;
    p.sel = store.get().selected;
    // Fade in; cut out at once (they belong to a state that has just ended).
    el.style.transition = on ? "opacity 240ms ease-out" : "none";
    el.style.opacity = on ? "1" : "0";
    el.setAttribute("aria-hidden", on ? "false" : "true");
    // Only the pills themselves take the pointer: a click on the book between
    // or around them still reaches the book (and opens its page).
    el.querySelectorAll<HTMLElement>("a,button").forEach((b) => {
      b.tabIndex = on ? 0 : -1;
      b.style.pointerEvents = on ? "auto" : "none";
    });
  }, [store]);

  const shelf = useMemo(() => shelfOrder(books.length, F), [books.length, F]);
  // The book pages one after another: every book, as the shelf stands; or, for a book opened from one of the
  // shelves' pages, that shelf's books only, as its row stood. Read through a ref by the long-lived handlers.
  const scope = useHome((s) => s.scope);
  const stream = useMemo(() => {
    if (!scope) return shelf;
    const slotOf = new Array<number>(books.length);
    scope.order.forEach((i, k) => (slotOf[i] = k));
    return { order: scope.order, slotOf, seed: scope.order[0] ?? 0 };
  }, [scope, shelf, books.length]);
  const flow = useRef(stream);
  useLayoutEffect(() => {
    flow.current = stream;
  }, [stream]);
  // "Tìm sách": the shelf shows only what the search and filters match, in their order. When nothing matches it
  // says so: the row (left as it was) sinks out of sight and the shelf shows "no results" with a way back.
  const filter = useHome((s) => s.filter);
  const phase = useHome((s) => s.phase);
  const matched = useMemo(() => (isFiltered(filter) ? matchBooks(books, shelf.order, filter) : null), [books, filter, shelf.order]);
  const noMatch = matched !== null && matched.length === 0;
  const rowOrder = matched && matched.length ? matched : shelf.order;
  const rowRef = useRef(rowOrder);
  const noMatchRef = useRef(noMatch);
  useEffect(() => {
    rowRef.current = rowOrder;
    noMatchRef.current = noMatch;
    const scene = sceneRef.current;
    if (!scene) return;
    scene.setEmpty(noMatch);
    if (noMatch) return;
    scene.setRow(rowOrder === shelf.order ? null : rowOrder);
    // A filtered row's spines load first.
    if (rowOrder !== shelf.order) scene.prioritize(rowOrder);
  }, [rowOrder, noMatch, shelf.order]);
  // The title strip and the shelf's list follow the filtered row while the shelf shows.
  const stripOrder = !detail && phase === "shelf" ? rowOrder : stream.order;
  const stripSlotOf = useMemo(() => {
    const m: Record<number, number> = {};
    stripOrder.forEach((i, k) => (m[i] = k));
    return m;
  }, [stripOrder]);
  const stripKey = stripOrder === shelf.order ? "all" : stripOrder.join(",");
  const [marqueeShown, setMarqueeShown] = useState(false);
  const stripSlotRef = useRef(stripSlotOf);
  useEffect(() => {
    stripSlotRef.current = stripSlotOf;
  }, [stripSlotOf]);
  // A highlighted book is tagged with its section's shelf (a Giới book's category is another shelf's).
  const titles = useMemo<MarqueeTitle[]>(
    () =>
      stripOrder.map((i) => ({
        key: books[i].id,
        title: books[i].title,
        tag: (i < featured.length ? shelfBySlug(featured[i].shelf)?.name : undefined) ?? books[i].tag,
      })),
    [books, featured, stripOrder],
  );
  const sceneBooks = useMemo<SceneBook[]>(
    () =>
      books.map((b) => ({
        id: b.id,
        title: b.title,
        author: b.author,
        dims: b.dims,
        coverSm: b.cover.sm,
        coverLg: b.cover.lg,
        backSm: b.back?.sm ?? null,
        blurb: b.blurb,
        isbn: b.isbn,
        // The cover price, as printed on the back of a Vietnamese book.
        price: b.regularPrice > 0 ? formatPrice(b.regularPrice) : null,
        publisher: b.publisher,
        design: b.design,
      })),
    [books],
  );

  /* ---------------------------- geometry ---------------------------- */

  const measure = useCallback(() => {
    const stage = stageRef.current;
    const sticky = stickyRef.current;
    const strip = stripRef.current;
    if (!stage || !sticky || !strip) return;
    const y = window.scrollY;
    const vw = sticky.clientWidth;
    const vh = sticky.clientHeight;
    const top = strip.offsetHeight;
    // A detail page hides the home content: keep the tour's layout, follow the viewport only.
    if (store.get().detail && geo.current) {
      const g = geo.current;
      g.vw = vw;
      g.vh = vh;
      g.top = top;
      sceneRef.current?.resize({ width: vw, height: vh, top, bottom: 64, panelCenter: top + g.panelH / 2, panelHeight: g.panelH, step: g.step });
      return;
    }
    const panels = panelRefs.current.slice(0, F);
    const settle = panels.map((p) => p.getBoundingClientRect().top + y - top);
    const panelH = panels[0]?.offsetHeight || vh - top - 28;
    const step = settle.length > 1 ? settle[1] - settle[0] : panelH + 16;
    const stageEnd = stage.getBoundingClientRect().top + y + stage.offsetHeight;
    const docTop = (id: string) => {
      const el = document.getElementById(id);
      return el ? el.getBoundingClientRect().top + y : Infinity;
    };
    geo.current = {
      vw,
      vh,
      top,
      panelH,
      settle: settle.length ? settle : [0],
      step,
      shelfSettle: stageEnd - vh,
      stageEnd,
      nav: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h")) || 0,
      catalogTop: docTop(HOME_ANCHORS.catalog),
      reviewsTop: docTop(HOME_ANCHORS.reviews),
      footerTop: docTop(HOME_ANCHORS.footer),
    };
    sceneRef.current?.resize({
      width: vw,
      height: vh,
      top,
      bottom: 64,
      panelCenter: top + panelH / 2,
      panelHeight: panelH,
      step,
    });
  }, [F, store]);

  const tFromScroll = useCallback(
    (y: number) => {
      const g = geo.current;
      if (!g || F === 0) return F;
      const last = g.settle[F - 1];
      if (y <= last) return (y - g.settle[0]) / g.step;
      return F - 1 + (y - last) / Math.max(1, g.shelfSettle - last);
    },
    [F],
  );

  /* ---------------------------- selection --------------------------- */

  const neighbours = useCallback((i: number) => {
    const { order, slotOf } = flow.current;
    const slot = slotOf[i];
    return slot === undefined ? [i] : [i, order[slot - 1], order[slot + 1]].filter((x) => x !== undefined);
  }, []);

  /** Select a shelf book: it turns cover-out, the previous one turns back, the row glides over. */
  const selectIndex = useCallback(
    (i: number) => {
      steps.current.last = performance.now();
      sceneRef.current?.select(i);
      store.set({ selected: i });
      sceneRef.current?.focus(neighbours(i));
    },
    [neighbours, store],
  );

  const queueStep = useCallback((dir: number) => {
    const q = steps.current;
    if (q.pending !== 0 && Math.sign(q.pending) !== dir) q.pending = 0;
    q.pending = clamp(q.pending + dir, -3, 3);
  }, []);

  /* ------------------------- scene + intro -------------------------- */

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let disposed = false;
    let scene: BookScene | null = null;
    let intro: gsap.core.Timeline | null = null;

    let marqueeIn: gsap.core.Tween | null = null;
    const revealMarquee = () => {
      const marquee = marqueeRef.current?.root();
      if (!marquee || marqueeIn) return;
      marqueeIn = gsap.fromTo(marquee, { autoAlpha: 0 }, { autoAlpha: 1, duration: reduced.current ? 0.01 : 1.6, ease: "power1.out" });
      setMarqueeShown(true);
    };

    const runIntro = () => {
      const quick = reduced.current;
      revealMarquee();
      // The books' textures still to come wait for the first book's arrival (see BookScene.turn).
      sceneRef.current?.hold(quick ? 0 : 2000);
      intro = gsap.timeline();
      // The first book arrives as if scrolled in from one section below,
      // tumbling upright on the way (the scene turns it from the scroll offset).
      intro.to(motion, { intro: 0, duration: quick ? 0.01 : 2, ease: "power1.inOut" }, 0);
      intro.call(startAutoplay, [], quick ? 0.1 : 4);
    };

    const startAutoplay = () => {
      const g = geo.current;
      const state = autoplay.current;
      const lenis = lenisRef.current;
      if (reduced.current || state.cancelled || !lenis || !g || window.scrollY > 8 || F === 0) return;
      const stops = [...g.settle.slice(1), g.shelfSettle];
      let i = 0;
      state.running = true;
      const next = () => {
        if (state.cancelled || i >= stops.length) {
          state.running = false;
          return;
        }
        const last = i === stops.length - 1;
        lenis.scrollTo(stops[i++], {
          duration: last ? 1.6 : 1.2,
          easing: easeInOutCubic,
          onComplete: () => {
            if (last) state.running = false;
            else state.call = gsap.delayedCall(2, next);
          },
        });
      };
      next();
    };

    (async () => {
      const root = getComputedStyle(document.documentElement);
      const serif = root.getPropertyValue("--font-display").trim() || "serif";
      const mono = root.getPropertyValue("--font-geist-mono").trim() || "monospace";
      const sample = books
        .slice(0, 50)
        .map((b) => `${b.title} ${b.author ?? ""}`)
        .join(" ");
      await Promise.all([
        document.fonts.load(`400 32px ${serif}`, sample),
        document.fonts.load(`500 14px ${mono}`, sample.toLocaleUpperCase("vi")),
      ]).catch(() => undefined);
      if (disposed) return;
      // The titles, over the first artwork (there from the first paint: see `tour-first`); the book follows once the
      // scene is ready.
      marqueeRef.current?.measure();
      revealMarquee();

      // Not while a page transition is running: the scene's first frames would hold it up.
      await afterTransition();
      const { BookScene } = await loadSceneCode();
      if (disposed || !canvasRef.current) return;
      try {
        scene = new BookScene(canvasRef.current, sceneBooks, F, {
          serif,
          mono,
          reducedMotion: reduced.current,
          theme: store.get().theme,
          onPalette: (index, color) => {
            palettes.current.set(index, color);
            paletteRev.current++;
            if (index === store.get().current || store.get().detail) applyPalette.current();
          },
          onReader: (e) => readerEvent.current(e),
          // Carried in from a shelf's page: only that book loads until it has landed (see endCarry).
          carried: det.current.carry ? det.current.origin : undefined,
        });
      } catch (err) {
        console.warn("WebGL unavailable, showing the page without the 3D shelf.", err);
        store.set({ sceneReady: true });
        runIntro();
        return;
      }
      sceneRef.current = scene;
      // The device's tier, for the page around the scene too (globals.css: no blurs or filters on weak devices).
      document.documentElement.dataset.perf = scene.quality.tier;
      if (rowRef.current !== shelf.order) {
        scene.setRow(rowRef.current);
        scene.prioritize(rowRef.current);
      }
      scene.setEmpty(noMatchRef.current);
      measure();
      // A book URL: the home page underneath is that book's place on the tour or the shelf. (One carried in from a
      // shelf's page leaves from a shelf, lit as one; this scene's own shelf stays out of sight meanwhile.)
      const opening = store.get().detail ? store.get().current : -1;
      if (opening >= 0) {
        const onShelf = opening >= F || !!det.current.carry;
        if (onShelf) scene.jumpToShelf(opening, false);
        det.current.frozenT = onShelf ? F : opening;
        scene.focus(neighbours(opening));
      } else {
        // The book last chosen on the shelf in this tab stands out again when the reader gets there.
        let kept = -1;
        try {
          const slug = sessionStorage.getItem(SHELF_KEY);
          kept = slug ? books.findIndex((b) => b.slug === slug) : -1;
        } catch {
          /* storage unavailable */
        }
        if (kept >= 0 && kept !== store.get().selected && rowRef.current.includes(kept)) {
          scene.select(kept);
          store.set({ selected: kept });
        }
        scene.focus(neighbours(store.get().selected));
        // Opened at the shelf or after it (`/#toan-bo-tu-sach`, `/#tim-sach`): the row is there already, as if scrolled
        // to (at the shelf itself, it rises into place).
        const landed = geo.current;
        if (landed && window.scrollY >= landed.shelfSettle - 2) scene.jumpToShelf(store.get().selected, window.scrollY < landed.shelfSettle + 2);
      }
      // The cart's page: its books before the tour's (their spines make the stack, which waits for them).
      if (store.get().cartView) {
        const ids = new Set(store.get().cart);
        scene.prioritize(books.flatMap((b, i) => (ids.has(b.id) ? [i] : [])));
      }
      await Promise.race([scene.ready, new Promise((r) => setTimeout(r, 6000))]);
      if (disposed) return;
      store.set({ sceneReady: true });
      if (store.get().detail) {
        // No home intro: the book rises onto its panel instead.
        gsap.set(motion, { intro: 0 });
        autoplay.current.cancelled = true;
        scene.hold(reduced.current ? 0 : 1800);
        gsap.to(det.current, { enter: 0, duration: reduced.current ? 0.01 : 1.8, ease: "power2.out" });
      } else runIntro();
    })();

    const autoplayState = autoplay.current;
    return () => {
      disposed = true;
      marqueeIn?.kill();
      intro?.kill();
      autoplayState.call?.kill();
      sceneRef.current = null;
      scene?.dispose();
    };
    // The scene is built once per mount; the page's data is static.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    lenisRef.current = lenis;
  }, [lenis]);

  useEffect(() => {
    sceneRef.current?.setTheme(theme);
  }, [theme]);

  // "Màu sách" — and every detail page, as on Stripe Press — dresses the page
  // in the colours of the book it is about. On the home page the palette is
  // written inline on <html>, over the [data-theme] defaults, and the
  // registered custom properties ease from one book to the next. The dark
  // theme keeps detail pages dark, in the book's hue.
  //
  // A book's page is dressed differently: each book's sheet in the stream
  // wears its own book's colours, and the page's (blended from one book to
  // the next as the reader scrolls, or eased over 0.9s as the page opens,
  // closes or changes book) are worn by everything around the stream: the
  // bars, the stage, the grain, the foot, and the page's ground. <html> keeps
  // its own. In Chrome a change to an inherited custom property there
  // restyles every element under it, even under one that sets its own: every
  // sheet on the screen (~200 elements each) on every frame of a blend.
  useEffect(() => {
    const html = document.documentElement;
    const root = html.style;
    let shown = "";
    let painted = "";
    const clear = () => {
      if (!shown) return;
      shown = "";
      PALETTE_KEYS.forEach((k) => root.removeProperty(k));
    };
    const sheet = new WeakMap<HTMLElement, string>();
    // A sheet whose book's colours aren't known yet wears the page's book's meanwhile (as it did when the sheets took
    // the page's colours). Written only when a sheet's colours change.
    const paintArticles = (dark: boolean, current: number) => {
      const key = `${dark}|${paletteRev.current}|${detailRefs.articles.size}|${current}`;
      if (key === painted) return;
      painted = key;
      const stand = palettes.current.get(current);
      for (const [i, el] of detailRefs.articles) {
        const color = palettes.current.get(i) ?? stand;
        if (!color) continue;
        const mine = `${color.r},${color.g},${color.b},${dark}`;
        if (sheet.get(el) === mine) continue;
        sheet.set(el, mine);
        const pal = bookPalette(color, { dark });
        for (const [k, v] of Object.entries(pal)) el.style.setProperty(k, v);
        el.style.setProperty("--article-bg", pal["--surface"]);
      }
    };

    // The page's colours on a book's page: on each element beside the stream's way up to <html> (not the stream's
    // own: its sheets wear their own colours). An element setting some of them itself (the foot, from the endpaper's)
    // keeps those; `data-paint` gives the rest their ink (globals.css).
    const page = {
      on: false,
      key: "",
      shown: null as Record<string, string> | null,
      targets: [] as HTMLElement[],
      fade: null as null | { from: Record<string, string>; to: Record<string, string>; t0: number; dur: number; q: number; done?: () => void },
    };
    const own = new WeakMap<HTMLElement, string[]>();
    const skipTags = new Set(["HEAD", "SCRIPT", "STYLE", "LINK", "META", "TEMPLATE", "NOSCRIPT"]);
    const collect = () => {
      const out: HTMLElement[] = [];
      const take = (el: Element) => {
        if (!(el instanceof HTMLElement) || skipTags.has(el.tagName) || el.hasAttribute("data-no-paint")) return;
        // Holding something that needs none of the colours (data-no-paint): its other children instead.
        if (el.querySelector(":scope > [data-no-paint]")) for (const c of el.children) take(c);
        else out.push(el);
      };
      for (let el: HTMLElement | null = contentRef.current; el?.parentElement; el = el.parentElement) {
        for (const sib of el.parentElement.children) if (sib !== el) take(sib);
      }
      return out;
    };
    // Steps for the colours around the page (each restyles the bars; fewer on a weaker device); the ground follows
    // every frame (it restyles nothing else).
    const steps = (scroll: boolean) => (html.dataset.perf === "low" ? (scroll ? 8 : 4) : scroll ? 32 : 12);
    let ground = "";
    const setGround = (surface: string) => {
      if (surface === ground) return;
      ground = surface;
      html.style.backgroundColor = surface;
      document.body.style.backgroundColor = surface;
    };
    let written = "";
    const ownKeys = (t: HTMLElement) => {
      let keys = own.get(t);
      if (!keys) {
        const mine = getComputedStyle(t);
        const parent = getComputedStyle(t.parentElement ?? html);
        keys = PALETTE_KEYS.filter((k) => !t.style.getPropertyValue(k) && mine.getPropertyValue(k) !== parent.getPropertyValue(k));
        own.set(t, keys);
      }
      return keys;
    };
    const write = (pal: Record<string, string>) => {
      page.shown = pal;
      const key = PALETTE_KEYS.map((k) => pal[k]).join();
      if (key === written) return;
      written = key;
      for (const t of page.targets) {
        const keep = ownKeys(t);
        for (const k of PALETTE_KEYS) if (!keep.includes(k)) t.style.setProperty(k, pal[k]);
        if (!t.hasAttribute("data-paint")) t.setAttribute("data-paint", "");
      }
    };
    const unpaint = () => {
      for (const t of page.targets) {
        for (const k of PALETTE_KEYS) t.style.removeProperty(k);
        t.removeAttribute("data-paint");
      }
      html.style.removeProperty("background-color");
      document.body.style.removeProperty("background-color");
      page.targets = [];
      page.shown = null;
      written = ground = "";
    };
    // <html>'s own colours (inline in "Màu sách", else its theme's), as #rrggbb where they are colours.
    const rootPalette = () => {
      const cs = getComputedStyle(html);
      const out: Record<string, string> = {};
      for (const k of PALETTE_KEYS) {
        const v = (root.getPropertyValue(k) || cs.getPropertyValue(k)).trim();
        const m = v.match(/^rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/);
        out[k] = m ? `#${[m[1], m[2], m[3]].map((c) => (+c).toString(16).padStart(2, "0")).join("")}` : v;
      }
      return out;
    };
    // Eased as <html>'s colours are (globals.css: 0.9s "ease", close to this curve).
    const step = () => {
      const f = page.fade;
      if (!f) return;
      const t = f.dur > 0 ? Math.min(1, (performance.now() - f.t0) / f.dur) : 1;
      const e = 1 - (1 - t) * (1 - t);
      setGround(mixPalettes({ s: f.from["--surface"] }, { s: f.to["--surface"] }, e).s);
      const n = steps(false);
      const q = t >= 1 ? 1 : Math.round(e * n) / n;
      if (q !== f.q) {
        f.q = q;
        write(mixPalettes(f.from, f.to, q));
      }
      if (t >= 1) {
        page.fade = null;
        gsap.ticker.remove(step);
        f.done?.();
      }
    };
    const fadeTo = (to: Record<string, string>, dur: number, done?: () => void) => {
      if (!page.fade) gsap.ticker.add(step);
      page.fade = { from: page.shown ?? rootPalette(), to, t0: performance.now(), dur, q: -1, done };
      step();
    };
    const stopFade = () => {
      if (!page.fade) return;
      page.fade = null;
      gsap.ticker.remove(step);
    };
    pageColours.current = (pal, surface, key) => {
      stopFade();
      if (!page.on) {
        page.on = true;
        page.targets = collect();
      }
      page.key = key ?? "";
      write(pal);
      setGround(surface);
    };

    const apply = () => {
      const s = store.get();
      const dark = s.detail && s.theme === "night";
      if (s.detail) {
        paintArticles(dark, s.current);
        if (paletteScrub.current) return;
        const color = palettes.current.get(s.current);
        if (!color) return;
        const key = `${color.r},${color.g},${color.b},${dark}`;
        if (page.on && key === page.key) return;
        page.on = true;
        page.key = key;
        page.targets = collect();
        // Carried in from a shelf's page: sooner and quicker, while that shelf is still held up (before it flies).
        fadeTo(bookPalette(color, { dark }), reduced.current ? 0 : det.current.carry ? 350 : 900);
        return;
      }
      if (s.theme !== "color") clear();
      else {
        const color = palettes.current.get(s.current);
        const key = color ? `${color.r},${color.g},${color.b},false` : shown;
        if (color && key !== shown) {
          shown = key;
          for (const [k, v] of Object.entries(bookPalette(color))) root.setProperty(k, v);
        }
      }
      // Off a book's page: back to <html>'s colours, then they are its own again.
      if (page.on) {
        page.on = false;
        page.key = "";
        fadeTo(rootPalette(), reduced.current ? 0 : 900, unpaint);
      }
    };
    applyPalette.current = apply;
    apply();
    const unsubscribe = store.subscribe(apply);
    return () => {
      unsubscribe();
      stopFade();
      unpaint();
      applyPalette.current = () => undefined;
      pageColours.current = () => undefined;
      clear();
    };
  }, [store, detailRefs]);

  /* ---------------------------- measuring --------------------------- */

  useEffect(() => {
    measure();
    const ro = new ResizeObserver(() => measure());
    if (stickyRef.current) ro.observe(stickyRef.current);
    ro.observe(document.body);
    return () => ro.disconnect();
  }, [measure]);

  /* ------------------------ scroll glide (snap) ---------------------- */

  // After the reader stops scrolling inside the tour, glide to the nearest
  // book (or the shelf), leaning towards the direction they were going.
  const glide = useRef({ lastInput: 0, dir: 0, active: false });
  useEffect(() => {
    if (!lenis) return;
    return lenis.on("virtual-scroll", ({ deltaY }) => {
      const g = glide.current;
      g.lastInput = performance.now();
      if (deltaY) g.dir = Math.sign(deltaY);
      g.active = false;
    });
  }, [lenis]);

  /* -------------------- leaving the shelf, upwards ------------------- */

  // Up from the shelf, the hand-off runs as it does coming down, the other way round: first, on the shelf's own ground
  // with the page held there, the chosen book turns back in and the row sinks away round the tour's last book; then the
  // page goes on up, that book riding along onto its section of the tour. (Wheel, touch, ↑ and Page Up. The scrollbar,
  // or a touch already panning the page, still takes the row down as the page goes.)
  const climb = useRef({ on: false, pending: false, gliding: false, since: 0 });
  const startClimb = useCallback(() => {
    const c = climb.current;
    c.on = true;
    c.pending = c.gliding = false;
    c.since = performance.now();
    glide.current.active = false;
  }, []);
  const endClimb = useCallback(() => {
    const c = climb.current;
    c.on = c.pending = c.gliding = false;
  }, []);
  /** The row is up (or on its way) and nothing is open over it: it can go down on the shelf's ground first. */
  const canClimb = useCallback(() => {
    const st = store.get();
    const scene = sceneRef.current;
    return (
      !reduced.current &&
      F > 0 &&
      !!scene &&
      scene.handOff > 0 &&
      !st.detail &&
      !st.cartView &&
      !st.reading &&
      st.lookInside === null &&
      !autoplay.current.running
    );
  }, [F, store]);
  const climbGuard = useCallback(
    ({ deltaY, event }: VirtualScrollData) => {
      const c = climb.current;
      const g = geo.current;
      const l = lenisRef.current;
      if (!g || !l) return true;
      if (c.on) {
        // The reader takes over: back down (the row comes up again), or on up through the tour themselves.
        if (c.gliding || deltaY > 0) {
          endClimb();
          return true;
        }
        // Further up while the row comes down: it waits.
        if (deltaY < 0 && event.cancelable) event.preventDefault();
        return deltaY === 0;
      }
      if (deltaY > 0) c.pending = false;
      if (deltaY >= 0 || !canClimb()) return true;
      // Up past the shelf with the row up there: the page stops at the shelf and the climb starts, now or once the page
      // has come up to it (a wheel's; a touch already panning the page is the browser's to finish).
      if (l.targetScroll < g.shelfSettle - 1 || l.targetScroll + deltaY >= g.shelfSettle - 1) return true;
      const there = Math.abs(l.animatedScroll - g.shelfSettle) <= 2;
      if (!there && !event.type.startsWith("wheel")) return true;
      if (event.cancelable) event.preventDefault();
      if (there) startClimb();
      else {
        c.pending = true;
        l.scrollTo(g.shelfSettle, { programmatic: false, lerp: l.options.lerp });
      }
      return false;
    },
    [canClimb, endClimb, startClimb],
  );
  useScrollGuard(climbGuard);

  /* ------------------------ detail page helpers ---------------------- */

  /** Esc from book `i`'s page goes back to the tour (a featured book reached from the tour or a link) or to the shelf. */
  const returnFor = useCallback((i: number): "home" | "shelf" => (i < F && det.current.from !== "shelf" ? "home" : "shelf"), [F]);

  /**
   * The opened book's artwork panel while the page opens (Stripe Press): from
   * the tour it narrows from full width to the artwork column, its right edge
   * sweeping left as the copy comes in beside it; from the shelf it opens
   * out of a horizontal slit behind the book flying over. Only writes: the
   * frame loop measures first (`column`: the artwork column's width, `stage`:
   * the stage's), so the page isn't laid out again in between. Returns the
   * panel's new width when it changed.
   */
  const shapeOpening = useCallback(
    (panel: HTMLElement, wide: boolean, column: number, stage: number): number | null => {
      const D = det.current;
      const e = D.panelOpen;
      if (D.from === "tour") {
        if (!wide) return null;
        const margin = 16;
        const natural = column - margin;
        const full = stage - margin * 2;
        const w = +(full + (natural - full) * e).toFixed(1);
        panel.style.width = `${w}px`;
        return w;
      } else if (D.from === "shelf") {
        const c = ((1 - e) * 50).toFixed(2);
        panel.style.clipPath = `inset(${c}% 0% ${c}% 0% round 10px)`;
      }
      return null;
    },
    [],
  );

  const clearOpening = useCallback(() => {
    const panel = detailRefs.panels.get(det.current.origin);
    if (panel) {
      panel.style.width = "";
      panel.style.clipPath = "";
    }
  }, [detailRefs]);

  /** A book carried in from a shelf's page is on its panel (or the page is going): its shelf's pictures come down. */
  const endCarry = useCallback(() => {
    const c = det.current.carry;
    if (!c) return;
    det.current.carry = null;
    c.data.full.remove();
    c.data.row.remove();
    if (canvasRef.current) canvasRef.current.style.visibility = "";
    dropCarry(c.data);
    // The page's other books and pages, held back while it flew.
    sceneRef.current?.hush(null);
    setStreamHeld(false);
  }, []);

  /**
   * The page opens round book `i` (Stripe Press): the copy slides in beside
   * it, its parts fading in one by one, as the book comes over onto its panel
   * (from the tour, the shelf — here or on a shelf's page — or rising in).
   */
  const beginOpening = useCallback(
    (i: number) => {
      const D = det.current;
      const col = detailRefs.cols.get(i);
      if (col) {
        col.removeAttribute("data-reveal");
        void col.offsetWidth;
        // From the tour the copy comes in as the narrowing artwork uncovers it.
        col.style.setProperty("--reveal-delay", D.from === "shelf" ? "300ms" : "260ms");
        col.setAttribute("data-reveal", "");
      }
      const tl = gsap.timeline({
        onComplete: () => {
          D.phase = "detail";
          clearOpening();
          endCarry();
          // Opened before the stream was there: the other books' pages now, a little at a time.
          if (expandAfterOpening.current) {
            expandAfterOpening.current = false;
            startTransition(() => setFullStream(true));
          }
        },
      });
      if (reduced.current) tl.set(D, { mix: 1, panelOpen: 1, enter: 0 });
      else if (D.from === "tour") tl.to(D, { mix: 1, panelOpen: 1, duration: 0.64, ease: "power1.inOut" }, 0.04);
      else if (D.from === "shelf") {
        tl.to(D, { mix: 1, duration: 0.95, ease: "power2.inOut" }, 0).to(D, { panelOpen: 1, duration: 0.55, ease: "power3.out" }, 0.12);
      } else {
        tl.to(D, { mix: 1, duration: 0.45, ease: "power1.out" }, 0).to(D, { enter: 0, duration: 1.5, ease: "power2.out" }, 0.05);
        sceneRef.current?.hold(1550);
      }
      D.tl = tl;
    },
    [clearOpening, detailRefs, endCarry],
  );

  /** The page to `y` at once (Lenis first told of the page's height, which has just changed). */
  const scrollNow = useCallback((y: number) => {
    const l = lenisRef.current;
    if (l) {
      l.resize();
      l.scrollTo(y, { immediate: true, force: true });
    } else window.scrollTo(0, y);
  }, []);

  /* ------------------- the sections in the address ------------------- */

  /** The tour's sections' fragments (`tu-sach-van-hoc`), in its order: see lib/homeSections.ts. */
  const anchors = useMemo(() => tourAnchors(featured.map((f) => f.shelf)), [featured]);

  /** The fragment of the section on screen (none for a book's page or the cart's). */
  const anchorOf = useCallback(
    (s: HomeState): string | null =>
      s.detail || s.cartView || s.section === "detail" ? null : s.section === "featured" ? (anchors[s.current] ?? null) : HOME_ANCHORS[s.section],
    [anchors],
  );

  /**
   * The page put at section `name` (a fragment) at once, the scene as if the reader had scrolled there: an address
   * naming it, opened or changed to. False for a name that isn't one of the home page's sections.
   */
  const placeAt = useCallback(
    (name: string) => {
      const g = geo.current;
      if (!g || !name) return false;
      const k = anchors.indexOf(name);
      const after = name === HOME_ANCHORS.catalog ? g.catalogTop : name === HOME_ANCHORS.reviews ? g.reviewsTop : name === HOME_ANCHORS.footer ? g.footerTop : NaN;
      const y = k >= 0 && k < g.settle.length ? g.settle[k] : name === HOME_ANCHORS.shelf ? g.shelfSettle : after - g.nav;
      if (!Number.isFinite(y)) return false;
      const a = autoplay.current;
      a.cancelled = true;
      a.running = false;
      a.call?.kill();
      glide.current.active = false;
      endClimb();
      // The intro brings the first section's book in from the one before (`motion.intro`): any other is simply there.
      if (y > 2) {
        gsap.killTweensOf(motion, "intro");
        gsap.set(motion, { intro: 0 });
      }
      // The row up at the shelf and after it (rising into place at the shelf itself), down on the tour.
      const scene = sceneRef.current;
      const onShelf = y >= g.shelfSettle - 2;
      if (scene && onShelf && scene.handOff < 1) scene.jumpToShelf(store.get().selected, y < g.shelfSettle + 2);
      else if (scene && !onShelf && scene.handOff > 0) scene.jumpToTour();
      scrollNow(y);
      return true;
    },
    [anchors, endClimb, motion, scrollNow, store],
  );

  // A section the address named stays put while the page before it is still settling (its text as the fonts come,
  // its pictures, the foot's real height: all after the first placing), until the reader moves the page or it has
  // kept still a while.
  const pinned = useRef({ name: "", until: 0, cap: 0 });
  const pinAt = useCallback(
    (name: string) => {
      const now = performance.now();
      pinned.current = placeAt(name) ? { name, until: now + 2500, cap: now + 10000 } : { name: "", until: 0, cap: 0 };
    },
    [placeAt],
  );
  useEffect(() => {
    const unpin = () => {
      pinned.current.name = "";
    };
    const ro = new ResizeObserver(() => {
      const pin = pinned.current;
      const now = performance.now();
      if (!pin.name) return;
      if (now > pin.until || now > pin.cap) return unpin();
      measure();
      placeAt(pin.name);
      pin.until = now + 2500;
    });
    ro.observe(document.body);
    const input = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    for (const type of input) window.addEventListener(type, unpin, { capture: true, passive: true });
    return () => {
      ro.disconnect();
      for (const type of input) window.removeEventListener(type, unpin, { capture: true });
    };
  }, [measure, placeAt]);

  // Opened at a section (`/#tim-sach`): exactly there (the browser has the page about there already). A book's page or
  // the cart's keeps to its own place.
  useEffect(() => {
    if (!anchorOf(store.get())) return;
    pinAt(fragmentOf(window.location.hash));
  }, [anchorOf, pinAt, store]);

  // The address changed to another section (typed in, or back or forward between the page's own entries): there.
  useEffect(() => {
    const onHash = () => {
      if (window.location.pathname !== "/" || !anchorOf(store.get())) return;
      pinAt(fragmentOf(window.location.hash));
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [anchorOf, pinAt, store]);

  // The section on screen, in the address: replaced as the reader goes (no history entry per section), from their first
  // move on (a page opened plain stays plain till then).
  useEffect(() => {
    let last: string | null = null;
    let timer = 0;
    const write = () => {
      const name = anchorOf(store.get());
      // (Not while a section the address named is kept in place: see `pinned`.)
      if (!name || pinned.current.name || window.location.pathname !== "/" || window.location.hash === `#${name}`) return;
      // Past the router (its state in the entry kept as it is): the router's own update for a history call would cancel
      // a navigation under way, a link followed while the page still eases on through the sections.
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${name}`);
    };
    const unsubscribe = store.subscribe(() => {
      const name = anchorOf(store.get());
      if (name === last) return;
      const moved = last !== null && name !== null;
      last = name;
      if (!moved) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(write, 150);
    });
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, [anchorOf, store]);

  // A book URL: its page stands under the title strip from the first paint, not wherever the page it was opened
  // from had been scrolled to (the rest of the stream comes in a frame later and keeps it there: see "DOM swaps").
  useLayoutEffect(() => {
    if (!det.current.pendingEnter) return;
    const el = detailRefs.articles.get(store.get().current);
    if (el) scrollNow(el.getBoundingClientRect().top + window.scrollY - (stripRef.current?.offsetHeight ?? 0));
  }, [detailRefs, scrollNow, store]);

  // Carried in from a shelf's page: until this page's scene has the book, the shelf is held up as it was left (where
  // it was on the screen) over the stage, whose own canvas stays hidden; the book's panel is shut to a slit and its
  // copy held back. Before the first paint, so the shelf never goes. (The book then flies: see the frame loop.)
  useLayoutEffect(() => {
    const c = det.current.carry;
    const sticky = stickyRef.current;
    const canvas = canvasRef.current;
    if (!c || !sticky || !canvas) return;
    const { rect, cover, full, row } = c.data;
    full.dataset.carry = "full";
    row.dataset.carry = "row";
    for (const shot of [full, row]) {
      shot.setAttribute("aria-hidden", "true");
      Object.assign(shot.style, {
        position: "fixed",
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.w}px`,
        height: `${rect.h}px`,
        pointerEvents: "none",
      });
    }
    // Under the canvas, the shelf without the book (it sinks as the book flies); over it, the shelf as it was.
    row.style.visibility = "hidden";
    canvas.before(row);
    canvas.after(full);
    canvas.style.visibility = "hidden";
    const box = sticky.getBoundingClientRect();
    c.from = { ...cover, cx: cover.cx - box.left, cy: cover.cy - box.top };
    c.since = performance.now();
    const i = store.get().current;
    // The page takes the book's colours meanwhile (the shelf's page had read them off its cover), sooner than usual and
    // quicker (see the palette effect).
    if (c.data.color && !palettes.current.has(i)) {
      palettes.current.set(i, c.data.color);
      paletteRev.current++;
    }
    detailRefs.panels.get(i)?.style.setProperty("clip-path", "inset(50% 0% 50% 0% round 10px)");
    const col = detailRefs.cols.get(i);
    if (col) {
      col.style.setProperty("--reveal-delay", "3600s");
      col.setAttribute("data-reveal", "");
    }
    return () => {
      full.remove();
      row.remove();
      canvas.style.visibility = "";
    };
  }, [detailRefs, store]);

  /**
   * Where a book is read: on a detail page its artwork panel, on the home
   * page the stage below the title strip (between it and the bottom bar).
   */
  const readRectFor = useCallback(
    (where: "detail" | "home", index: number, center = false): ReadRect => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (where === "detail" && !center) {
        const r = detailRefs.panels.get(index)?.getBoundingClientRect();
        if (r && r.width > 1) return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
      }
      const top = geo.current?.top ?? 122;
      const bottom = 64;
      return { cx: vw / 2, cy: (top + vh - bottom) / 2, w: vw - 32, h: Math.max(200, vh - top - bottom) };
    },
    [detailRefs],
  );

  /* --------------------------- frame loop --------------------------- */

  useEffect(() => {
    let lastY = -1;
    /** The cart page for the scene this frame (null while it is shut): its lines and its card. */
    const cartFrame = (): SceneCart | null => {
      const C = cartSt.current;
      if (C.phase === "closed") return null;
      const st = store.get();
      const r = cartCardRef.current?.getBoundingClientRect();
      const card = r && r.width > 1 ? { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height } : { cx: 0, cy: 0, w: 0, h: 0 };
      const lines = cartLines(st.cart).flatMap((l) => {
        const index = indexById.get(l.id);
        return index === undefined ? [] : [{ index, qty: l.qty }];
      });
      // A book asked about (taking it all out) stands out of the stack until it is answered.
      return { mix: C.mix, stack: C.stack, lines, card, hover: st.cartAsk >= 0 ? st.cartAsk : st.cartHover };
    };
    // While the stack is up the canvas is cut to the card (books drop in past its top edge and rise away past it, or
    // slide away behind its left one); the page's own books slide out and back unclipped. A book read up close keeps
    // to its reading area the same way.
    let clipped = "";
    const insetOf = ({ cx, cy, w, h }: ReadRect) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      return `inset(${(cy - h / 2).toFixed(1)}px ${(vw - cx - w / 2).toFixed(1)}px ${(vh - cy - h / 2).toFixed(1)}px ${(cx - w / 2).toFixed(1)}px round 10px)`;
    };
    const clipCanvas = (cart: SceneCart | null, close: ReadRect | null) => {
      const C = cartSt.current;
      const on = !!cart && cart.card.w > 0 && (C.phase === "open" || (C.phase === "closing" && C.mix >= 0.999));
      const clip = on && cart ? insetOf(cart.card) : close ? insetOf(close) : "";
      if (clip !== clipped && canvasRef.current) {
        clipped = clip;
        canvasRef.current.style.clipPath = clip;
      }
    };
    /**
     * Book pages: the two books the scroll is between, and how far (0..1).
     * Around the line where one page gives way to the next the change is
     * spread over a stretch of scroll, half before and half after. During a
     * glide to another book (a title clicked) it goes from where it started
     * to where it is going.
     */
    const bookPair = (cur: number, y: number): { a: number; b: number; p: number } | null => {
      const g = geo.current;
      if (!g) return null;
      const D = det.current;
      if (D.jump) {
        const j = D.jump;
        const p = (y - j.y0) / (j.y1 - j.y0);
        if (p > 0.999 || p < -0.05 || performance.now() - j.at > 2200) D.jump = null;
        else return { a: j.from, b: j.to, p: clamp(p, 0, 1) };
      }
      const probe = g.top + (g.vh - g.top) * 0.45;
      const span = (g.vh - g.top) * 0.36;
      const { order, slotOf } = flow.current;
      const slot = slotOf[cur] ?? 0;
      const curEl = detailRefs.articles.get(cur);
      const prev = order[slot - 1];
      const next = order[slot + 1];
      if (curEl && prev !== undefined) {
        const p = 0.5 + (probe - curEl.getBoundingClientRect().top) / span;
        if (p < 1) return { a: prev, b: cur, p: clamp(p, 0, 1) };
      }
      const nextEl = next !== undefined ? detailRefs.articles.get(next) : undefined;
      if (nextEl) {
        const p = 0.5 + (probe - nextEl.getBoundingClientRect().top) / span;
        if (p > 0) return { a: cur, b: next, p: clamp(p, 0, 1) };
      }
      return { a: cur, b: cur, p: 0 };
    };
    let wanted = -1;
    // The page's colours part way between two books', written straight (no easing behind the scroll).
    const scrubPalette = (a: number, b: number, p: number) => {
      const ca = palettes.current.get(a);
      const cb = palettes.current.get(b);
      if (!ca || !cb) return;
      const dark = store.get().theme === "night";
      const done = p >= 1 && a === b;
      const pa = bookPalette(ca, { dark });
      const pb = bookPalette(cb, { dark });
      // The bars' colours in 32 steps (each well under what the eye tells apart; 8 on a weaker device): every new
      // blend restyles them, and a slow scroll would ask for one on every frame. The ground follows the scroll exactly.
      const n = document.documentElement.dataset.perf === "low" ? 8 : 32;
      const pal = mixPalettes(pa, pb, Math.round(p * n) / n);
      const surface = mixPalettes({ s: pa["--surface"] }, { s: pb["--surface"] }, p).s;
      paletteScrub.current = !done;
      // Settled on one book: its colours, which the palette effect then finds there already.
      pageColours.current(pal, surface, done ? `${cb.r},${cb.g},${cb.b},${dark}` : undefined);
    };
    const tick = (_time: number, deltaMs: number) => {
      const g = geo.current;
      if (!g) return;
      const cart = cartFrame();
      // Reading: the open book keeps to its area; the controls sit at the area's foot.
      const reading = store.get().reading;
      let close: ReadRect | null = null;
      if (reading) {
        const rect = readRectFor(reading.where, reading.index, reading.center);
        sceneRef.current?.setReadRect(rect);
        if ((sceneRef.current?.reading?.zoom ?? 0) > 0.001) close = rect;
        const bar = readerBarRef.current;
        if (bar) bar.style.transform = `translate3d(${rect.cx.toFixed(1)}px, ${(rect.cy + rect.h / 2 - 14).toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
      clipCanvas(cart, close);
      // At the end of the sample, a way to shut the book sits on its last page (gone again once a page turns back).
      const end = readerEndRef.current;
      if (end) {
        const at = reading ? (sceneRef.current?.endPageAnchor() ?? null) : null;
        const box = at ? stickyRef.current?.getBoundingClientRect() : null;
        let on = false;
        if (at && box) {
          const x = box.left + ((at.x + 1) / 2) * box.width;
          const y = box.top + ((1 - at.y) / 2) * box.height;
          const area = reading ? readRectFor(reading.where, reading.index, reading.center) : null;
          on = !area || (Math.abs(x - area.cx) < area.w / 2 - 40 && Math.abs(y - area.cy) < area.h / 2 - 24);
          if (on) end.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
        if ((end.dataset.on === "1") !== on) end.dataset.on = on ? "1" : "0";
      }
      const dt = Math.min(0.1, deltaMs / 1000);
      const y = lenis ? lenis.scroll : window.scrollY;
      if (lastY >= 0 && dt > 0) {
        const speed = Math.abs(y - lastY) / dt / Math.max(1, g.vh);
        motion.speed += (speed - motion.speed) * Math.min(1, dt / 0.08);
      }
      lastY = y;

      /* -------- a detail page: the stream of book pages -------- */
      const D = det.current;
      if (D.phase !== "home") {
        const scene = sceneRef.current;
        const state = store.get();
        const { top, vw, vh } = g;
        const wide = vw >= 900;
        // A page above the one being read that changed height since the last frame (filled in between frames, as its
        // detail came from the API) moved it: the scroll takes that, as sizeRo does within a frame, so the page being
        // read stays where it was and is still the one being read.
        const held = anchor.current;
        if (D.phase !== "closing" && held?.live) {
          const el = detailRefs.articles.get(held.i);
          if (el) holdPage(held, el, lenisRef.current);
        }
        // The book being read: the last page whose top has passed a line a little above the middle.
        let cur = state.current;
        if (D.phase === "detail") {
          const probe = top + (vh - top) * 0.45;
          const { order, slotOf } = flow.current;
          const at = slotOf[cur] ?? 0;
          let best = cur;
          for (let k = Math.max(0, at - 3); k <= Math.min(order.length - 1, at + 3); k++) {
            const el = detailRefs.articles.get(order[k]);
            if (!el) continue;
            if (el.getBoundingClientRect().top <= probe) best = order[k];
            else break;
          }
          if (best !== cur) {
            cur = best;
            const path = `/book/${books[cur].slug}`;
            D.expectedPath = path;
            // Opened from a shelf, the address keeps saying so (and that shelf, once back, chooses this book).
            const sc = state.scope;
            window.history.replaceState(null, "", sc ? scopedBookHref(books[cur].slug, sc.shelf, sc.filter) : path);
            if (sc) returnToBook(books[cur].id);
            // Not a navigation, so the title has to follow by hand (as generateMetadata words it).
            document.title = `${books[cur].title} — ${siteData().site.name}`;
            scene?.focus(neighbours(cur));
            store.set({ current: cur, detailReturn: returnFor(cur) });
          }
        }
        // Artwork panels on screen: the book being read and its neighbours.
        const items: DetailItem[] = [];
        const { order: run, slotOf: runSlot } = flow.current;
        const at = runSlot[cur] ?? 0;
        const curRect = detailRefs.articles.get(cur)?.getBoundingClientRect();
        anchor.current = {
          i: cur,
          top: curRect?.top ?? 0,
          y: window.scrollY,
          frame: gsap.ticker.frame,
          live: D.phase !== "closing" && (curRect?.height ?? 0) > 0,
        };
        // Everything measured first, then the opening panel reshaped: a read after that write would lay the page
        // out again in the middle of the frame.
        const seen: { i: number; panel: HTMLElement; r: DOMRect; rr: DOMRect; column: number }[] = [];
        for (let k = at - 1; k <= at + 1; k++) {
          const i = run[k];
          if (i === undefined) continue;
          const panel = detailRefs.panels.get(i);
          const row = detailRefs.rows.get(i);
          if (!panel || !row) continue;
          const shaping = i === D.origin && D.phase === "opening" && D.from === "tour" && wide;
          const column = shaping ? (panel.parentElement?.getBoundingClientRect().width ?? 0) : 0;
          seen.push({ i, panel, r: panel.getBoundingClientRect(), rr: row.getBoundingClientRect(), column });
        }
        const stageW = wide ? (stickyRef.current?.clientWidth ?? window.innerWidth) : 0;
        for (const { i, panel, r: measured, rr, column } of seen) {
          let r = measured;
          if (i === D.origin && D.phase === "opening") {
            // (Its left edge stays put: the new width is all that changes.)
            const w = shapeOpening(panel, wide, column, stageW);
            if (w !== null) r = new DOMRect(r.left, r.top, w, r.height);
          }
          if (r.height < 1 || r.bottom < -60 || r.top > vh + 60) continue;
          // Docked under the strip: 0; still below: < 0; scrolled away above: > 0.
          let o = 0;
          if (r.top > top + 0.5) o = -(r.top - top) / r.height;
          else if (r.top < top - 0.5) o = (top - r.top) / r.height;
          const read = clamp((top - rr.top) / Math.max(1, rr.height - r.height - 24), 0, 1);
          let cy = r.top + r.height / 2;
          // A book URL: the book rises onto its panel. Closing: it flies up and away.
          o += D.exit * 1.2 - D.enter;
          cy += D.enter * r.height * 0.9 - D.exit * vh * 0.8;
          items.push({ index: i, cx: r.left + r.width / 2, cy, w: r.width, h: r.height, o, read });
        }
        // Carried in from a shelf's page: once this scene has the book's cover (or it has waited long enough), the
        // book flies from where it stood there, the shelf's picture without it sinking away as the rest of the home
        // page's shelf would. This scene's own books stay out of sight.
        const c = D.carry;
        const waited = c && c.since >= 0 ? performance.now() - c.since : -1;
        const cover = c && scene ? scene.coverIn(D.origin) : 0;
        if (c && !c.flying && waited >= 0 && D.phase === "opening" && (cover === 2 || (cover === 1 && waited > CARRY_SHARP_MS) || waited > CARRY_WAIT_MS)) {
          c.flying = true;
          const box = stickyRef.current?.getBoundingClientRect();
          if (box) c.from = { ...c.data.cover, cx: c.data.cover.cx - box.left, cy: c.data.cover.cy - box.top };
          c.data.full.remove();
          c.data.row.style.visibility = "";
          if (canvasRef.current) canvasRef.current.style.visibility = "";
          scene?.invalidate();
          beginOpening(D.origin);
        }
        if (c?.flying) {
          const s = clamp(D.mix * 2.2, 0, 1);
          c.data.row.style.transform = `translate3d(0, ${((c.data.rect.h * 0.9 + c.data.cover.h) * s * s).toFixed(1)}px, 0)`;
          if (s >= 0.999) c.data.row.style.visibility = "hidden";
        }
        // The rest of the home page is gone by the time the opened book is halfway over.
        const sink = c ? 1 : clamp(D.mix * 2.2, 0, 1);
        scene?.render({ t: D.frozenT, speed: 0, dt, detail: { mix: D.mix, origin: D.origin, sink, items, from: c?.from ?? null }, cart });
        const anchorX = wide ? vw * 0.3 : null;
        const pair = D.phase === "detail" ? bookPair(cur, y) : null;
        if (pair && pair.p > 0 && !reduced.current) {
          // Between two books: the title strip and the page's colours follow the scroll from one to the other.
          marqueeRef.current?.setBetween(runSlot[pair.a] ?? 0, runSlot[pair.b] ?? 0, pair.p, { anchorX });
          scrubPalette(pair.a, pair.b, pair.p);
        } else {
          marqueeRef.current?.setActive(runSlot[cur] ?? 0, { anchorX, instant: reduced.current });
          if (paletteScrub.current) scrubPalette(cur, cur, 1);
        }
        // The pages either side of the one being read are filled in first (and the rest outward from it).
        if (cur !== wanted) {
          wanted = cur;
          detailRefs.want?.(cur);
        }
        store.set({ current: cur, section: "detail", stageActive: true });
        return;
      }

      const scrollT = tFromScroll(y);
      motion.t = scrollT;
      const scene = sceneRef.current;
      const state = store.get();

      // Scroll glide between the stops of the tour: shortly after the wheel or
      // finger stops, take over from Lenis and land on the book the scroll was
      // heading for (leaning towards the direction of travel).
      const gl = glide.current;
      const stops = [...g.settle, g.shelfSettle];
      if (
        lenis &&
        F > 0 &&
        !reduced.current &&
        !gl.active &&
        !autoplay.current.running &&
        lenis.isScrolling !== "native" &&
        state.lookInside === null &&
        performance.now() - gl.lastInput > 140 &&
        !document.documentElement.dataset.scrollbarDrag &&
        y > stops[0] + 2 &&
        y < g.shelfSettle - 2
      ) {
        const aim = clamp(lenis.targetScroll, stops[0], g.shelfSettle);
        const i = stops.findIndex((s, k) => k < stops.length - 1 && aim >= s && aim <= stops[k + 1]);
        if (i >= 0) {
          const a = stops[i];
          const b = stops[i + 1];
          const frac = (aim - a) / (b - a);
          // Wheel/touch direction, or the last native scroll's (keyboard, scrollbar).
          const dir = performance.now() - gl.lastInput < 1500 ? gl.dir : lenis.direction;
          const target = dir > 0 ? (frac > 0.18 ? b : a) : dir < 0 ? (frac < 0.82 ? a : b) : frac < 0.5 ? a : b;
          const dist = Math.abs(target - y);
          if (dist > 2) {
            gl.active = true;
            // Already moving: ease out of the current speed. From rest: ease in and out.
            const speed = motion.speed * g.vh;
            const moving = speed > 150 && Math.sign(target - y) === Math.sign(lenis.velocity);
            lenis.scrollTo(target, {
              duration: clamp(moving ? (3 * dist) / speed : (0.6 * dist) / 1000, 0.22, 0.65),
              easing: moving ? easeOutCubic : easeInOutCubic,
              onComplete: () => (gl.active = false),
            });
          }
        }
      }

      // Phase: the scene decides when the row has been called up.
      const isShelf = scene ? scene.isShelf : scrollT >= F - 0.45;
      if (isShelf !== (state.phase === "shelf")) store.set({ phase: isShelf ? "shelf" : "featured" });
      if (scene && scene.selected !== state.selected) {
        store.set({ selected: scene.selected });
        scene.focus(neighbours(scene.selected));
      }

      // Queued steps along the shelf, at most one every STEP_INTERVAL_MS.
      const q = steps.current;
      if (scene && q.pending !== 0 && scene.isEmpty) q.pending = 0;
      if (scene && q.pending !== 0 && scene.isSettled && performance.now() - q.last >= STEP_INTERVAL_MS) {
        const dir = Math.sign(q.pending);
        const next = scene.neighbour(dir);
        q.pending -= dir;
        if (next !== scene.selected) selectIndex(next);
        else q.pending = 0;
      }

      // Title strip: snaps to the active book and glides there. On the shelf that's the book in the middle of the
      // row — the selection, or the tour's last book while the row takes it in or out there.
      const marquee = marqueeRef.current;
      const sel = store.get().selected;
      const shown = isShelf && scene ? scene.centreBook : sel;
      if (marquee) {
        if (isShelf) marquee.setActive(stripSlotRef.current[shown] ?? 0, { anchorX: scene?.selectedAnchorPx() ?? null, instant: reduced.current });
        else marquee.setActive(shelf.slotOf[clamp(Math.round(scrollT), 0, Math.max(0, F - 1))] ?? 0, { instant: reduced.current });
      }

      // Cover pills follow the cover-out book; any change of state takes them away.
      const pl = pills.current;
      if (pl.visible) {
        const rect = scene?.selectedCoverPx();
        const el = pillsRef.current;
        if (!rect || !el || !isShelf || sel !== pl.sel || state.lookInside !== null || state.reading || y > g.shelfSettle + 2) showPills(false);
        else {
          el.style.left = `${rect.x.toFixed(1)}px`;
          el.style.top = `${rect.y.toFixed(1)}px`;
        }
      }

      const current = isShelf ? shown : clamp(Math.round(scrollT), 0, Math.max(0, F - 1));
      // The section whose top has passed under the nav (at the foot of the page, the last one once it is on screen).
      const line = y + g.nav + 1;
      const atFoot = !!lenis && y >= lenis.limit - 2 && g.footerTop < y + g.vh;
      const section =
        line >= g.footerTop || atFoot ? "footer" : line >= g.reviewsTop ? "reviews" : line >= g.catalogTop ? "catalog" : isShelf ? "shelf" : "featured";
      store.set({ current, section, stageActive: y < g.shelfSettle + 2 });

      // Leaving the shelf upwards (see the climb): held at the shelf while the row comes down, then on up to the tour's
      // last section.
      const c = climb.current;
      if (c.on || c.pending) {
        if (!scene || !lenis || state.detail || state.cartView || state.reading || state.lookInside !== null || document.documentElement.dataset.scrollbarDrag) {
          endClimb();
        } else if (c.pending) {
          if (Math.abs(lenis.targetScroll - g.shelfSettle) > 1) c.pending = false;
          else if (Math.abs(y - g.shelfSettle) <= 2) startClimb();
        } else if (!c.gliding) {
          if (scene.handOff <= 0.002 || performance.now() - c.since > 5000) {
            c.gliding = true;
            gl.active = true;
            const to = g.settle[F - 1];
            lenis.scrollTo(to, {
              duration: clamp((0.6 * Math.abs(to - y)) / 1000, 0.3, 0.65),
              easing: easeInOutCubic,
              force: true,
              onComplete: () => {
                endClimb();
                gl.active = false;
              },
            });
          }
        } else if (lenis.isScrolling !== "smooth") {
          // There, or the reader took over (see the guard).
          endClimb();
          gl.active = false;
        }
      }

      // Back from a detail page: the featured book drops in from above.
      const dropIn = D.drop > 0 ? { index: D.dropIndex, amount: D.drop } : null;
      // Where the scroll is heading too: the hand-off to the shelf (and back) sets off as soon as the page does. On the
      // climb, the tour's last section: the page waits at the shelf, then goes there.
      const aim = c.on ? F - 1 : tFromScroll(lenis ? lenis.targetScroll : y) + motion.intro;
      if (scene && (y < g.stageEnd || cart)) scene.render({ t: scrollT + motion.intro, aim, speed: motion.speed, dt, dropIn, cart });
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, [F, beginOpening, books, detailRefs, endClimb, indexById, lenis, motion, neighbours, readRectFor, returnFor, selectIndex, shapeOpening, shelf, showPills, startClimb, store, tFromScroll]);

  /* --------------------------- detail pages -------------------------- */

  // The stream changing under a detail page (it ceases to follow a shelf, or starts to: back or forward between
  // book pages; or the rest of it arrives after a book opened on its own) adds or removes pages above the one being
  // read: keep that page where it was on screen.
  useLayoutEffect(() => {
    const a = anchor.current;
    const el = a?.live ? detailRefs.articles.get(a.i) : undefined;
    if (!a || !el || !store.get().detail) return;
    holdPage(a, el, lenisRef.current);
  }, [stream, fullStream, onlyBook, detailRefs, store]);

  // Pages coming within reach (a screen and a half away) are no longer skipped outright (see .detail-article in
  // globals.css). And a page above the one being read that turns from its placeholder into its real height (or
  // changes height for any other reason) doesn't move the page being read: the scroll takes the difference.
  const farIo = useRef<IntersectionObserver | null>(null);
  const sizeRo = useRef<ResizeObserver | null>(null);
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.removeAttribute("data-far");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "150% 0px" },
    );
    const ro = new ResizeObserver(() => {
      const a = anchor.current;
      const D = det.current;
      // Only against this frame's measure (an older one can be from before the page opened; between frames, the tick
      // takes what changed).
      if (!a?.live || a.frame !== gsap.ticker.frame || !store.get().detail || D.phase === "home" || D.phase === "closing") return;
      const el = detailRefs.articles.get(a.i);
      if (!el) return;
      holdPage(a, el, lenisRef.current);
    });
    farIo.current = io;
    sizeRo.current = ro;
    return () => {
      io.disconnect();
      ro.disconnect();
      farIo.current = null;
      sizeRo.current = null;
    };
  }, [detailRefs, store]);
  // Every page mounted so far, watched (watching one twice is harmless).
  useEffect(() => {
    for (const el of detailRefs.articles.values()) {
      sizeRo.current?.observe(el);
      if (el.hasAttribute("data-far")) farIo.current?.observe(el);
    }
  }, [streamOn, fullStream, onlyBook, stream, detailRefs]);
  // Native scroll anchoring would make its own corrections for those heights (and Lenis would undo them): off while
  // a detail page shows.
  useEffect(() => {
    if (!detail) return;
    const s = document.documentElement.style;
    s.overflowAnchor = "none";
    return () => {
      s.removeProperty("overflow-anchor");
    };
  }, [detail]);

  // Leaving for a shelf's page: nothing left to wait for once this page has gone.
  useEffect(() => {
    const D = det.current;
    return () => window.clearTimeout(D.leaveTimer);
  }, []);

  // Opening, leaving and moving between books' detail pages. The URL follows
  // (pushed when a page opens, replaced while reading on into the next book)
  // and the reader's own back/forward is followed in turn.
  useEffect(() => {
    const D = det.current;
    const stopHome = () => {
      const a = autoplay.current;
      a.cancelled = true;
      a.running = false;
      a.call?.kill();
      glide.current.active = false;
      steps.current.pending = 0;
    };
    const navigate = (path: string, how: "push" | "back") => {
      D.expectedPath = path.split("?")[0];
      D.own = Math.max(0, D.own + (how === "back" ? -1 : 1));
      if (how === "back") router.back();
      else router.push(path, { scroll: false });
    };
    /** A book's address: opened from a shelf (and on it), it says so. */
    const bookUrl = (i: number) => {
      const sc = store.get().scope;
      return sc && sc.order.includes(i) ? scopedBookHref(books[i].slug, sc.shelf, sc.filter) : `/book/${books[i].slug}`;
    };
    /**
     * A page arrived at from one of the shelves' pages (a book from its shelf, or the cart): back there — the
     * browser's Back when that page is the entry before this one, else to it (that book chosen on its row).
     */
    const leaveForShelves = (sc: HomeState["scope"]) => {
      const book = store.get().detail ? books[store.get().current] : undefined;
      const mark = peekReturn();
      const back = !!mark && mark.shelf === (sc?.shelf ?? null) && D.own === 0 && window.history.length > 1;
      const from = window.location.pathname;
      if (back && mark) {
        if (book && sc) markReturn({ ...mark, book: book.id });
        router.back();
      } else if (sc) {
        const href = shelfHref(sc.shelf, sc.filter);
        markReturn({ href, title: sc.title, y: null, shelf: sc.shelf, book: book?.id ?? null });
        router.push(`${href}#shelf-books`);
      } else {
        router.push("/");
      }
      // A Back that didn't leave this page (the entry before wasn't that page after all): go there instead.
      window.clearTimeout(D.leaveTimer);
      if (back && sc) {
        D.leaveTimer = window.setTimeout(() => {
          if (window.location.pathname === from) router.push(`${shelfHref(sc.shelf, sc.filter)}#shelf-books`);
        }, 900);
      }
    };
    /** Glide the stream to another book's page. */
    const jump = (i: number, tries = 0) => {
      const el = detailRefs.articles.get(i);
      // Not in the stream yet (it is changing to take that book in, or the rest of it is still on its way): once it has.
      if (!el) {
        if (expandAfterOpening.current) {
          expandAfterOpening.current = false;
          startTransition(() => setFullStream(true));
        }
        if (tries < 120) requestAnimationFrame(() => jump(i, tries + 1));
        return;
      }
      if (store.get().reading) sceneRef.current?.closeBook();
      // Filled in now, and drawn the moment it comes on screen.
      detailRefs.want?.(i);
      for (const k of neighbours(i)) detailRefs.articles.get(k)?.removeAttribute("data-far");
      const strip = stripRef.current?.offsetHeight ?? 0;
      const y = el.getBoundingClientRect().top + window.scrollY - strip;
      const l = lenisRef.current;
      // The colours and the title strip go straight from this book to that one, not through every book between.
      const from = store.get().current;
      const y0 = l ? l.scroll : window.scrollY;
      if (from !== i && Math.abs(y - y0) > 2) D.jump = { from, to: i, y0, y1: y, at: performance.now() };
      // Pages passed on the way that hadn't been on screen yet held places of about their height: settle on the page
      // itself once there.
      const land = () => {
        const y2 = el.getBoundingClientRect().top + window.scrollY - strip;
        if (l && Math.abs(y2 - l.scroll) > 1) l.scrollTo(y2, { duration: reduced.current ? 0.01 : 0.35, easing: easeOutCubic, force: true });
      };
      if (l) l.scrollTo(y, { duration: reduced.current ? 0.01 : 1.1, easing: easeInOutCubic, force: true, onComplete: land });
      else window.scrollTo({ top: y });
    };
    const open = (i: number, viaRouter = false) => {
      if (i < 0 || i >= books.length || D.phase === "closing") return;
      const st = store.get();
      if (st.detail || D.phase !== "home") return jump(i);
      stopHome();
      showPills(false);
      sceneRef.current?.setHovered(-1);
      // The book on screen carries over; any other book (a link, the URL) rises in on its own.
      D.from = st.phase === "shelf" ? (i === st.selected ? "shelf" : "direct") : i === st.current && motion.intro === 0 ? "tour" : "direct";
      D.origin = D.from === "direct" ? -1 : i;
      D.frozenT = motion.t + motion.intro;
      D.mix = D.exit = D.drop = 0;
      D.panelOpen = D.from === "direct" ? 1 : 0;
      D.enter = D.from === "direct" ? 1 : 0;
      D.phase = "opening";
      D.pendingEnter = true;
      D.tl?.kill();
      sceneRef.current?.focus(neighbours(i));
      if (detailRefs.articles.size === 0) {
        // The stream isn't in yet (it mounts once the home page is idle): this book's page alone for now, the rest
        // once it has opened.
        expandAfterOpening.current = true;
        setStreamOnly(i);
        setFullStream(false);
      } else {
        // Its page and the pages either side are filled in and drawn in the very frame the stream shows (see
        // DetailStream, .detail-article).
        detailRefs.want?.(i);
        for (const k of neighbours(i)) detailRefs.articles.get(k)?.removeAttribute("data-far");
      }
      setStreamOn(true);
      store.set({ detail: true, current: i, section: "detail", detailReturn: returnFor(i), hovered: -1, lookInside: null });
      if (!viaRouter) {
        navigate(`/book/${books[i].slug}`, "push");
        D.pushed = true;
      }
    };
    const close = (viaRouter = false) => {
      const st = store.get();
      if (!st.detail || D.phase === "closing") return;
      if (st.reading) sceneRef.current?.closeBook();
      D.tl?.kill();
      D.phase = "closing";
      // Shut before it had finished opening (the rest of the stream was waiting for that): the rest now.
      if (expandAfterOpening.current) {
        expandAfterOpening.current = false;
        startTransition(() => setFullStream(true));
      }
      if (st.scope && !viaRouter) {
        // Opened from a shelf: back to it, the book flying up and away as the page goes. (Carried in from there and
        // not yet on its panel, it leaves as it stands: its shelf's pictures go with the page, so this stage's own
        // shelf never shows.)
        if (D.carry) dropCarry(D.carry.data);
        else clearOpening();
        streamRef.current?.setAttribute("data-leaving", "");
        D.tl = gsap.timeline().to(D, { exit: 1, duration: reduced.current ? 0.01 : 0.36, ease: "power2.in" }, 0);
        leaveForShelves(st.scope);
        return;
      }
      clearOpening();
      endCarry();
      const i = st.current;
      const toTour = st.detailReturn === "home" && i < F;
      // The page's copy fades at once while the book flies up and away;
      // then the home page is back underneath (see the layout effect below).
      streamRef.current?.setAttribute("data-leaving", "");
      const quick = reduced.current;
      D.tl = gsap
        .timeline()
        .to(D, { exit: 1, duration: quick ? 0.01 : 0.36, ease: "power2.in" }, 0)
        .call(
          () => {
            D.pendingLeave = toTour ? { kind: "tour", k: i } : { kind: "shelf", sel: i };
            store.set({
              detail: false,
              current: i,
              section: toTour ? "featured" : "shelf",
              phase: toTour ? "featured" : "shelf",
              // Back on the tour the shelf keeps its own selection, for when the reader comes down to it.
              selected: toTour ? store.get().selected : i,
            });
          },
          [],
          quick ? 0.01 : 0.34,
        );
      // Back home with the shelf's search and filters still in the URL.
      if (!viaRouter) navigate(`/${searchFromFilter(store.get().filter, "")}`, D.pushed ? "back" : "push");
      D.pushed = false;
    };
    /*
     * The cart page (Stripe Press). Opening: the page turns (the cart's
     * column and card fade in over it) as the books on screen slide away to
     * the left; once it has turned, the stack builds on the card (see
     * BookScene). Leaving: the stack slides away to the left, the page turns
     * back and its own books slide back in.
     */
    const openCart = (viaRouter = false) => {
      const C = cartSt.current;
      if (C.phase === "open" || C.phase === "opening") return;
      if (store.get().reading) sceneRef.current?.closeBook();
      C.tl?.kill();
      stopHome();
      showPills(false);
      sceneRef.current?.setHovered(-1);
      store.set({ cartView: true, cartHover: -1, cartPick: -1, cartAsk: -1, hovered: -1, lookInside: null, formatHover: null });
      stickyRef.current?.setAttribute("data-cart", "");
      stickyRef.current?.setAttribute("data-cart-open", "");
      lenisRef.current?.stop();
      // The chosen books' spines come first.
      const ids = new Set(store.get().cart);
      sceneRef.current?.prioritize(books.flatMap((b, i) => (ids.has(b.id) ? [i] : [])));
      C.phase = "opening";
      C.stack = true;
      const quick = reduced.current;
      C.tl = gsap
        .timeline({ onComplete: () => void (C.phase = "open") })
        // Linear: the scene eases the slide itself (away: gathering speed; back: slowing to a stop).
        .to(C, { mix: 1, duration: quick ? 0.01 : 0.55, ease: "none" }, quick ? 0 : 0.1);
      if (!viaRouter) {
        navigate("/cart", "push");
        C.pushed = true;
      } else D.own++;
    };
    const closeCart = (toBook?: number, viaRouter = false) => {
      const C = cartSt.current;
      if (C.phase === "closed" || C.phase === "closing") return;
      C.tl?.kill();
      C.phase = "closing";
      C.stack = false;
      store.set({ cartView: false, cartHover: -1, cartPick: -1, cartAsk: -1 });
      stickyRef.current?.removeAttribute("data-cart-open");
      const quick = reduced.current;
      const done = () => {
        C.phase = "closed";
        C.mix = 0;
        stickyRef.current?.removeAttribute("data-cart");
        lenisRef.current?.start();
        if (toBook === undefined) return;
        // On to that book's page.
        if (store.get().detail) jump(toBook);
        else open(toBook, true);
      };
      C.tl = gsap.timeline({ onComplete: done }).to(C, { mix: 0, duration: quick ? 0.01 : 0.6, ease: "none" }, quick ? 0 : 0.42);
      const st = store.get();
      if (toBook !== undefined) {
        // The cart's history entry becomes the book's: on through the shelf a book page was opened from, if the book
        // is on it; otherwise through every book (and a cart opened from a shelves' page is left behind).
        if (st.scope && !st.scope.order.includes(toBook)) store.set({ scope: null });
        if (st.cartFrom) {
          store.set({ cartFrom: null });
          clearReturn();
        }
        const url = bookUrl(toBook);
        D.expectedPath = url.split("?")[0];
        router.replace(url, { scroll: false });
      } else if (!viaRouter) {
        if (st.cartFrom && !st.detail) leaveForShelves(null);
        else {
          const under = st.detail ? bookUrl(st.current) : `/${searchFromFilter(st.filter, "")}`;
          if (C.pushed) navigate(under, "back");
          else {
            D.expectedPath = under.split("?")[0];
            router.replace(under, { scroll: false });
          }
        }
      } else D.own = Math.max(0, D.own - 1);
      C.pushed = false;
    };
    /*
     * Đọc thử (Stripe Press's look-inside): the book comes to the reader where
     * it is — on its panel on a detail page, or in front of the shelf (which
     * sinks away meanwhile) on the home page — opens, and its first pages
     * turn in. Without the 3D scene, the store's photos open in a sheet.
     */
    /** Its pages are set from its detail (its copy, and San Hô's scans where there are some); without it, from the rest. */
    const readerBook = (i: number, d: BookDetail | null): ReaderBook => {
      const b = books[i];
      return {
        title: b.title,
        subtitle: b.subtitle,
        author: b.author,
        translator: b.translator,
        publisher: b.publisher,
        year: b.year,
        isbn: b.isbn,
        pages: b.pages,
        description: d?.description ?? [],
        aboutAuthor: d?.aboutAuthor ?? [],
        quotes: d?.quotes ?? [],
        scans: d?.samplePages.map((p) => p.src) ?? [],
      };
    };
    const openBook = (i: number, at?: number, center = false, fetched = false) => {
      const scene = sceneRef.current;
      const st = store.get();
      if (i < 0 || i >= books.length || st.cartView || st.reading) return;
      if (!scene) {
        store.set({ lookInside: i });
        return;
      }
      // Its detail first, if it isn't here yet (it usually is: fetched as its page filled, or as it came to the front);
      // opened anyway if it can't be had.
      const query = bookDetailQuery(books[i].id);
      if (!fetched && queryClient.getState(query.queryKey).status !== "success") {
        void queryClient
          .ensure(query)
          .catch(() => null)
          .then(() => openBook(i, at, center, true));
        return;
      }
      const where = st.detail ? "detail" : "home";
      center = center && where === "detail";
      // A link's page, else where this book was left last time, else its first pages.
      const spread = at ?? savedSpread(books[i].slug) ?? 1;
      stopHome();
      showPills(false);
      scene.setHovered(-1);
      // On the shelf the row sinks away while the book is read; on the tour the other books are off screen and stay there.
      scene.openBook(i, readerBook(i, queryClient.getData<BookDetail>(query.queryKey) ?? null), readRectFor(where, i, center), { spread, sinkOthers: where === "home" && st.phase === "shelf" });
      // In the middle of the screen, over the page: the stage comes up over the copy, on a backdrop.
      if (center) stickyRef.current?.setAttribute("data-read-center", "");
      store.set({
        reading: { index: i, spread: scene.reading?.spread ?? 0, max: scene.reading?.max ?? 1, where, zoom: false, center },
        hovered: -1,
        lookInside: null,
        formatHover: null,
      });
      lenisRef.current?.stop();
      syncReadUrl(spread);
    };
    const closeBook = () => sceneRef.current?.closeBook();
    // Up close: the open pages grow until their print can be read; the pointer moves the view over them.
    const zoomBook = (on: boolean) => {
      const r = store.get().reading;
      const scene = sceneRef.current;
      if (!r || !scene || r.zoom === on) return;
      scene.setZoom(on);
      store.set({ reading: { ...r, zoom: on } });
    };
    /** Whether book `i` can be opened where it is: its introduction not yet read past (halfway), its panel on screen. */
    const readPlace = (i: number): "here" | "away" => {
      const g = geo.current;
      const article = detailRefs.articles.get(i);
      const panel = detailRefs.panels.get(i);
      if (!g || !article || !panel) return "here";
      const intro = article.querySelectorAll<HTMLElement>("[data-detail-intro]");
      const pr = panel.getBoundingClientRect();
      const shown = Math.max(0, Math.min(pr.bottom, g.vh) - Math.max(pr.top, g.top)) / Math.max(1, pr.height);
      if (shown < 0.6) return "away";
      if (!intro.length) return "here";
      const top = intro[0].getBoundingClientRect().top;
      const bottom = intro[intro.length - 1].getBoundingClientRect().bottom;
      return (top + bottom) / 2 < g.top ? "away" : "here";
    };
    /** Back up to book `i`'s page top (its introduction beside the book), then open it there. */
    const openAtIntro = (i: number) => {
      const el = detailRefs.articles.get(i);
      if (!el) return;
      const y = el.getBoundingClientRect().top + window.scrollY - (stripRef.current?.offsetHeight ?? 0);
      const l = lenisRef.current;
      const go = () => window.setTimeout(() => openBook(i), 120);
      if (l) l.scrollTo(y, { duration: reduced.current ? 0.01 : 0.9, easing: easeInOutCubic, force: true, onComplete: go });
      else {
        window.scrollTo({ top: y });
        go();
      }
    };
    ops.current = { open, close, jump, openCart, closeCart, openBook, closeBook, zoomBook };
    actionsRef.current = {
      openDetail: (i) => open(i),
      closeDetail: () => close(),
      openCart: () => openCart(),
      closeCart: (toBook) => closeCart(toBook),
      openBook: (i, opts) => openBook(i, undefined, !!opts?.center),
      readPlace: (i) => readPlace(i),
      openAtIntro: (i) => openAtIntro(i),
      closeBook: () => closeBook(),
      turnPage: (dir) => void sceneRef.current?.turnPage(dir),
      zoomBook: (on) => zoomBook(on),
      showShelf: () => {
        const g = geo.current;
        if (!g) return;
        const l = lenisRef.current;
        if (l) l.scrollTo(g.shelfSettle, { duration: reduced.current ? 0.01 : 1.2, easing: easeInOutCubic, force: true });
        else window.scrollTo({ top: g.shelfSettle, behavior: reduced.current ? "auto" : "smooth" });
      },
    };
    return () => {
      actionsRef.current = null;
    };
  }, [F, actionsRef, books, clearOpening, detailRefs, endCarry, motion, neighbours, queryClient, readRectFor, returnFor, router, shelf, showPills, store, syncReadUrl]);

  // The DOM swaps (home content ↔ detail stream) happen on render; position
  // the page and start the animations before the browser paints.
  useLayoutEffect(() => {
    const D = det.current;
    const stripH = stripRef.current?.offsetHeight ?? 0;

    // (The book's page is there: the rest of the stream may still be on its way, see `streamOnly`.)
    if (detail && streamOn && (fullStream || (!streamHeld && onlyBook === store.get().current)) && D.pendingEnter) {
      D.pendingEnter = false;
      const i = store.get().current;
      const el = detailRefs.articles.get(i);
      if (el) scrollNow(el.getBoundingClientRect().top + window.scrollY - stripH);
      streamRef.current?.removeAttribute("data-leaving");
      applyPalette.current();
      // (Carried in from a shelf's page, it opens once this page's scene has the book: see the frame loop.)
      if (D.phase === "opening" && !D.carry) beginOpening(i);
    }

    if (!detail && D.pendingLeave) {
      const target = D.pendingLeave;
      D.pendingLeave = null;
      streamRef.current?.removeAttribute("data-leaving");
      clearOpening();
      measure();
      const g = geo.current;
      const scene = sceneRef.current;
      D.mix = D.exit = D.enter = 0;
      D.origin = -1;
      D.phase = "home";
      // Hidden again, the pages go back to being skipped outright: the next book opened draws only its own page and
      // its neighbours' when the stream shows (the rest as the reader comes near them).
      for (const el of detailRefs.articles.values()) {
        if (el.hasAttribute("data-far")) continue;
        el.setAttribute("data-far", "");
        farIo.current?.observe(el);
      }
      const quick = reduced.current;
      if (target.kind === "tour") {
        // Back on the tour (Stripe Press): the artwork opens out of a slit and the book drops in from above.
        scene?.jumpToTour();
        scrollNow(g?.settle[target.k] ?? 0);
        D.dropIndex = target.k;
        D.drop = 1;
        gsap.to(D, { drop: 0, duration: quick ? 0.01 : 0.95, ease: "power2.out" });
        const panel = panelRefs.current[target.k];
        if (panel) {
          gsap.fromTo(
            panel,
            { clipPath: "inset(50% 0% 50% 0% round 10px)", autoAlpha: 1 },
            { clipPath: "inset(0% 0% 0% 0% round 10px)", duration: quick ? 0.01 : 0.55, ease: "power3.out", delay: 0.05, clearProps: "clipPath" },
          );
        }
      } else {
        // Back on the shelf: the row rises into place with the book cover-out.
        scene?.jumpToShelf(target.sel, true);
        scrollNow(g?.shelfSettle ?? 0);
      }
      applyPalette.current();
    }
  }, [detail, streamOn, fullStream, onlyBook, streamHeld, beginOpening, clearOpening, detailRefs, measure, scrollNow, store]);

  // The cart's URL loaded directly: the page underneath stays put and the canvas covers the viewport.
  useEffect(() => {
    if (cartSt.current.phase !== "open") return;
    stickyRef.current?.setAttribute("data-cart", "");
    stickyRef.current?.setAttribute("data-cart-open", "");
    lenis?.stop();
  }, [lenis]);

  // The stack: what can be done to the book pointed at (CartView) sits by its right end, following it as the pile
  // moves (from the frame before: the scene works out where the book lies as it draws).
  useEffect(() => {
    const place = () => {
      const el = pileCtrlRef.current;
      if (!el) return;
      const r = store.get().cartView ? (sceneRef.current?.cartLineRect(Number(el.dataset.index)) ?? null) : null;
      const box = r ? canvasRef.current?.getBoundingClientRect() : null;
      if (!r || !box) {
        if (el.style.visibility !== "hidden") el.style.visibility = "hidden";
        return;
      }
      // As tall as the line (so the pointer can come across to it from any of its copies), its buttons in the middle.
      el.style.transform = `translate3d(${(box.left + r.x + r.w).toFixed(1)}px, ${(box.top + r.y).toFixed(1)}px, 0)`;
      el.style.height = `${Math.max(r.h, 44).toFixed(1)}px`;
      el.style.visibility = "";
    };
    gsap.ticker.add(place);
    return () => gsap.ticker.remove(place);
  }, [store]);

  // The cart's books load first while the cart shows (their spines make the stack).
  useEffect(() => {
    let last = "";
    const apply = () => {
      const s = store.get();
      if (!s.cartView || !s.sceneReady || !sceneRef.current) return;
      const key = s.cart.join(",");
      if (key === last) return;
      last = key;
      const ids = new Set(s.cart);
      sceneRef.current.prioritize(books.flatMap((b, i) => (ids.has(b.id) ? [i] : [])));
    };
    apply();
    return store.subscribe(apply);
  }, [books, store]);

  // Into the cart: the book on screen turns once round as a copy goes in (and the copy flies off it into the cart's
  // button, lib/cartFlight.ts), once back as one comes out.
  useEffect(() => {
    let lastCart: number[] | null = null;
    let before = new Map<number, number>();
    const counts = (cart: number[]) => {
      const m = new Map<number, number>();
      for (const id of cart) m.set(id, (m.get(id) ?? 0) + 1);
      return m;
    };
    const spin = (id: number, dir: 1 | -1, copies: number) => {
      const i = indexById.get(id);
      const s = store.get();
      const scene = sceneRef.current;
      if (i === undefined || s.cartView || !scene) return;
      const onScreen = s.detail ? i === s.current : s.phase === "shelf" ? i === s.selected : i === s.current;
      if (!onScreen) return;
      scene.cartSpin(i, dir);
      const r = dir > 0 ? scene.bookRect(i) : null;
      const box = r ? canvasRef.current?.getBoundingClientRect() : null;
      if (!r || !box) return;
      const b = books[i];
      flyToCart({
        from: { x: box.left + r.x, y: box.top + r.y, w: r.w, h: r.h },
        picture: scene.coverPicture(i),
        src: b.cover.sm,
        aspect: b.dims.w / b.dims.h,
        copies,
      });
    };
    const apply = () => {
      const s = store.get();
      if (!s.cartReady || s.cart === lastCart) return;
      const now = counts(s.cart);
      // The saved cart arriving isn't anything being put in.
      if (lastCart !== null) {
        for (const [id, n] of now) {
          const was = before.get(id) ?? 0;
          if (n !== was) spin(id, n > was ? 1 : -1, Math.abs(n - was));
        }
        for (const [id, n] of before) if (!now.has(id)) spin(id, -1, n);
      }
      lastCart = s.cart;
      before = now;
    };
    apply();
    return store.subscribe(apply);
  }, [books, indexById, store]);

  // The rest of the stream: straight after hydration on a book URL (carried
  // in from a shelf's page, once the book has landed), and while the home
  // page is idle otherwise (so opening a book doesn't stall on rendering every
  // page at the click). Rendered as a transition: React works through the 62
  // pages in slices between frames instead of in one long task. (A book
  // opened on its own first gets the rest once it has opened: see beginOpening.)
  useEffect(() => {
    if (!fullStream && !streamHeld && !expandAfterOpening.current) {
      const id = requestAnimationFrame(() => startTransition(() => setFullStream(true)));
      return () => cancelAnimationFrame(id);
    }
  }, [fullStream, streamHeld]);
  const sceneReady = useHome((s) => s.sceneReady);
  useEffect(() => {
    if (streamOn || !sceneReady) return;
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const t = window.setTimeout(() => {
      handle = idle(() => startTransition(() => setStreamOn(true)));
    }, 4000);
    let handle = 0;
    return () => {
      window.clearTimeout(t);
      cancel(handle);
    };
  }, [streamOn, sceneReady]);

  // On a book's page: sample the colours of the book being read and of the
  // books either side from their covers straight away, as the scene would,
  // instead of waiting for the scene to get to them. The page takes its
  // colours within moments of loading rather than seconds, and the sheets
  // either side wear their own (a sheet without is restyled by every change of
  // the page's colours). The neighbours' are worked out between frames.
  useEffect(() => {
    const abort = new AbortController();
    const asked = new Set<number>();
    const idle = (cb: () => void) => (window.requestIdleCallback ? window.requestIdleCallback(cb, { timeout: 600 }) : window.setTimeout(cb, 1));
    const sample = () => {
      const s = store.get();
      if (!s.detail) return;
      const { order, slotOf } = flow.current;
      const at = slotOf[s.current] ?? 0;
      for (const [k, i] of [order[at], order[at + 1], order[at - 1], order[at + 2]].entries()) {
        if (i === undefined || palettes.current.has(i) || asked.has(i)) continue;
        asked.add(i);
        const book = books[i];
        const set = (color: { r: number; g: number; b: number }) => {
          if (palettes.current.has(i) || abort.signal.aborted) return;
          palettes.current.set(i, color);
          paletteRev.current++;
          applyPalette.current();
        };
        // The design's, else the cover's own as the API read it off its picture: nothing to download.
        const known = book.design.theme ?? book.design.coverColors?.main;
        if (known) {
          set(hexToRgb(known));
          continue;
        }
        // A cover the API has no colours for yet. (The scene's own picture of the cover, at its size once it has one,
        // read the same way: the same colour, and one download.)
        const read = (img: Picture) => {
          try {
            set(coverColours(scanCover(img)).main);
          } finally {
            freePicture(img);
          }
        };
        loadImage(sized(book.cover.sm, sceneRef.current?.quality.coverSmall ?? 360), abort.signal)
          .then((img) => (k === 0 ? read(img) : idle(() => read(img))))
          .catch(() => asked.delete(i));
      }
    };
    sample();
    const unsubscribe = store.subscribe(sample);
    return () => {
      unsubscribe();
      abort.abort();
    };
  }, [store, books]);

  // Editions: the row under the pointer on a book page shows on its 3D book
  // (a paperback's thin covers, an e-book's hologram, an audiobook's sound
  // waves); while it is an e-book the canvas thins a little.
  useEffect(() => {
    let last = "";
    const apply = () => {
      const s = store.get();
      const kind = s.detail ? s.formatHover : null;
      const key = `${kind}|${s.current}`;
      if (key === last) return;
      last = key;
      sceneRef.current?.setFormatHover(kind, s.current);
      const canvas = canvasRef.current;
      if (canvas) {
        if (kind === "ebook") canvas.setAttribute("data-holo", "");
        else canvas.removeAttribute("data-holo");
      }
    };
    apply();
    return store.subscribe(apply);
  }, [store]);

  // The shelf's selection, kept for this tab (once the scene is up, so the first one is the shelf's own).
  useEffect(() => {
    let last = -1;
    return store.subscribe(() => {
      const s = store.get();
      if (!s.sceneReady || s.selected === last) return;
      last = s.selected;
      try {
        sessionStorage.setItem(SHELF_KEY, books[s.selected]?.slug ?? "");
      } catch {
        /* storage unavailable */
      }
    });
  }, [books, store]);

  // Đọc thử: the scene's events — the sounds of the book and its pages, the page counter, and the page back to normal
  // once it shuts.
  useEffect(() => {
    readerEvent.current = (e) => {
      switch (e.type) {
        case "opening":
          playOpen();
          // The pages' sounds are made while the cover comes over, ready for the first turn.
          warmPaper();
          break;
        case "opened":
          playCoverDown();
          break;
        case "closing":
          playClosing();
          break;
        case "lift":
          playPeel(e.corner);
          break;
        case "paper":
          paperMotion(e.speed);
          break;
        case "land":
          playFlap(e.speed);
          break;
        case "shut":
          playShut();
          break;
        case "spread": {
          const r = store.get().reading;
          if (r) {
            store.set({ reading: { ...r, spread: e.spread, max: sceneRef.current?.reading?.max ?? r.max } });
            // Left open here, it opens here again.
            saveSpread(books[r.index].slug, e.spread);
          }
          syncReadUrl();
          break;
        }
        case "closed":
          stickyRef.current?.removeAttribute("data-read-center");
          store.set({ reading: null });
          syncReadUrl();
          if (!store.get().cartView) lenisRef.current?.start();
          document.documentElement.style.cursor = "";
          document.documentElement.dataset.cursor = "";
          document.documentElement.dataset.cursorLabel = "";
          break;
      }
    };
  }, [books, store, syncReadUrl]);

  // A link to a page of a book (`?trang=N`, with `?doc-thu=<slug>` on the home page) opens it there once the scene is up.
  useEffect(() => {
    if (!sceneReady) return;
    const params = new URLSearchParams(window.location.search);
    const page = Number(params.get(PAGE_PARAM));
    if (!page) return;
    const slug = params.get(READ_PARAM);
    const st = store.get();
    const index = st.detail ? st.current : slug ? books.findIndex((b) => b.slug === slug) : -1;
    if (index < 0) return;
    const t = window.setTimeout(() => ops.current.openBook(index, Math.max(1, Math.floor(page))), st.detail ? 1400 : 600);
    return () => window.clearTimeout(t);
    // Once, when the scene first comes up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneReady]);

  // The reader's own navigation (back/forward, a typed URL) between home, book pages and the cart.
  useEffect(() => {
    const D = det.current;
    if (pathname === D.expectedPath) return;
    D.expectedPath = pathname;
    if (isCartPath(pathname)) {
      ops.current.openCart(true);
      return;
    }
    if (store.get().cartView) ops.current.closeCart(undefined, true);
    const target = bookFromPath(pathname, data);
    const st = store.get();
    if (target === null) {
      if (st.detail) ops.current.close(true);
    } else if (!st.detail) ops.current.open(target, true);
    else if (target !== st.current) ops.current.jump(target);
  }, [pathname, data, store]);

  /* ------------------------ pointer & keyboard ---------------------- */

  useEffect(() => {
    // One pointer gesture at a time: pulling the shelf row, or turning the featured book in the hand.
    const drag = {
      active: false,
      dragging: false,
      mode: "row" as "row" | "spin" | "page",
      /** Reading: the page pressed (a press that doesn't travel turns it; one that does, takes it in hand). */
      side: null as "left" | "right" | null,
      downNdc: { x: 0, y: 0 },
      index: -1,
      touch: false,
      x: 0,
      y: 0,
      lastX: 0,
      lastY: 0,
      justDragged: false,
      samples: [] as Array<{ x: number; y: number; t: number }>,
      /** Where the last press went down, drag or not: a press that travels isn't a click. */
      press: { x: 0, y: 0 },
    };
    let hovered = -1;
    let wheelAcc = 0;

    // Books show a grab hand: shelf spines (the row can be pulled) and the featured book (it can be turned).
    const updateCursor = () => {
      const root = document.documentElement;
      root.style.cursor = drag.dragging ? "grabbing" : hovered >= 0 ? "grab" : "";
      root.style.userSelect = drag.dragging ? "none" : "";
      // For the custom cursor: what a press would do here.
      const grab = drag.dragging || hovered >= 0;
      root.dataset.cursor = drag.dragging ? "grabbing" : hovered >= 0 ? "grab" : "";
      const st = store.get();
      const turning = st.detail || st.phase !== "shelf";
      // On a detail page "+ Mở sách +" rides by the pointer instead (a drag still turns the book).
      root.dataset.cursorLabel = grab && !(st.detail && !drag.dragging) ? (turning ? copy.cursor.turn : copy.cursor.drag) : "";
    };

    /** The pointer in the canvas's normalised device coordinates. */
    const ndcOf = (e: PointerEvent | MouseEvent) => {
      const r = stickyRef.current?.getBoundingClientRect();
      if (!r) return { x: 0, y: 0 };
      return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -(((e.clientY - r.top) / r.height) * 2 - 1) };
    };

    /** Reading: a grab hand over a page that can be turned. */
    const readerCursor = (side: "left" | "right" | null) => {
      const root = document.documentElement;
      root.style.cursor = drag.dragging ? "grabbing" : side ? "grab" : "";
      root.style.userSelect = drag.dragging ? "none" : "";
      root.dataset.cursor = drag.dragging ? "grabbing" : side ? "grab" : "";
      root.dataset.cursorLabel = side && !drag.dragging ? copy.reader.turn : "";
    };

    /** "+ Mở sách +" by the pointer while it is on the book on a detail page (Stripe Press). */
    const openPill = (on: boolean, e?: PointerEvent) => {
      const pill = openPillRef.current;
      if (!pill) return;
      if (on && e) pill.style.transform = `translate3d(${e.clientX + 18}px, ${e.clientY + 20}px, 0)`;
      if ((pill.dataset.on === "1") === on) return;
      pill.dataset.on = on ? "1" : "0";
      pill.style.opacity = on ? "1" : "0";
    };

    /** Release speed (px/s) from the last few moves; a pause before letting go means no flick. */
    const releaseSpeed = () => {
      const first = drag.samples[0];
      const last = drag.samples[drag.samples.length - 1];
      const span = first && last ? (last.t - first.t) / 1000 : 0;
      if (span <= 0.01 || performance.now() - last.t > 80) return { vx: 0, vy: 0 };
      return { vx: (last.x - first.x) / span, vy: (last.y - first.y) / span };
    };

    const cancelAutoplay = () => {
      autoplay.current.cancelled = true;
      autoplay.current.running = false;
      autoplay.current.call?.kill();
    };

    const setHovered = (i: number) => {
      if (i === hovered) return;
      hovered = i;
      sceneRef.current?.setHovered(i);
      store.set({ hovered: i });
      updateCursor();
    };

    const pickAt = (e: PointerEvent | MouseEvent) => {
      const sticky = stickyRef.current;
      const scene = sceneRef.current;
      if (!sticky || !scene || store.get().lookInside !== null || isUi(e.target)) return -1;
      const r = sticky.getBoundingClientRect();
      if (e.clientY < Math.max(r.top, 0) || e.clientY > r.bottom) return -1;
      return scene.pick(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    };

    // The pile: leaving a book, what can be done to it stays a moment (the pointer may be on its way over to it).
    let unpick = 0;
    const onMove = (e: PointerEvent) => {
      const scene = sceneRef.current;
      const sticky = stickyRef.current;
      if (scene && sticky && e.pointerType === "mouse") {
        const r = sticky.getBoundingClientRect();
        scene.setPointer(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
      }
      // Reading: a page held follows the hand; otherwise a grab hand over a page that turns. Up close the
      // pointer moves the view over the spread instead (a press that travels pans; one that doesn't turns).
      const reading = store.get().reading;
      if (reading && scene) {
        openPill(false);
        if (!isUi(e.target)) scene.setReadPan(e.clientX, e.clientY);
        if (drag.active && drag.mode === "page") {
          if (!drag.dragging && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) {
            drag.dragging = !reading.zoom && scene.readerGrab(drag.downNdc.x, drag.downNdc.y);
            if (!drag.dragging) drag.active = false;
          }
          if (drag.dragging) {
            drag.samples.push({ x: e.clientX, y: e.clientY, t: performance.now() });
            if (drag.samples.length > 6) drag.samples.shift();
            const n = ndcOf(e);
            scene.readerDrag(n.x, n.y);
            readerCursor("right");
            return;
          }
        }
        if (e.pointerType === "mouse") {
          const n = ndcOf(e);
          const ui = isUi(e.target);
          readerCursor(ui ? null : scene.readerSide(n.x, n.y));
          // The page's edge lifts under the pointer: a corner, or the middle (further while pressed).
          scene.readerHover(ui ? null : n, drag.active && drag.mode === "page");
        }
        return;
      }
      if (drag.active && scene) {
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (!drag.dragging) {
          const sideways = Math.abs(dx) > Math.abs(dy) * 1.2;
          const go =
            drag.mode === "row"
              ? Math.abs(dx) > 8 && sideways && scene.isSettled && !scene.isEmpty
              : Math.hypot(dx, dy) > 5 && (!drag.touch || sideways);
          if (go) {
            drag.dragging = true;
            drag.lastX = drag.x;
            drag.lastY = drag.y;
            if (drag.mode === "row") scene.dragStart();
            else scene.spinStart(drag.index);
            setHovered(-1);
            showPills(false);
            updateCursor();
          }
        }
        if (drag.dragging) {
          drag.samples.push({ x: e.clientX, y: e.clientY, t: performance.now() });
          if (drag.samples.length > 6) drag.samples.shift();
          if (drag.mode === "row") {
            const idx = scene.dragMove(e.clientX - drag.lastX);
            if (idx !== store.get().selected) store.set({ selected: idx });
          } else scene.spinMove(e.clientX - drag.lastX, e.clientY - drag.lastY, drag.touch);
          drag.lastX = e.clientX;
          drag.lastY = e.clientY;
          return;
        }
      }
      if (e.pointerType !== "mouse") return;
      const hit = pickAt(e);
      const state = store.get();
      if (state.cartView) {
        // The cart: a book in the pile points at its line (and opens its page on a click), and what can be done to it
        // shows by it (CartView) — kept while the pointer is on that. Asked about one, the pile holds still.
        if (state.cartAsk >= 0) return;
        const onCtrl = e.target instanceof Element && !!e.target.closest("[data-pile-ctrl]");
        const moved = !onCtrl && (hit !== state.cartHover || hit !== state.cartPick) && (hit >= 0 || !isUi(e.target));
        if (moved && hit < 0 && state.cartPick >= 0) {
          if (!unpick) {
            unpick = window.setTimeout(() => {
              unpick = 0;
              if (store.get().cartAsk < 0) store.set({ cartHover: -1, cartPick: -1 });
            }, 260);
          }
        } else {
          window.clearTimeout(unpick);
          unpick = 0;
          if (moved) store.set({ cartHover: hit, cartPick: hit });
        }
        const card = cartCardRef.current;
        if (card) card.dataset.cursor = hit >= 0 ? "pointer" : "";
        document.documentElement.style.cursor = hit >= 0 ? "pointer" : "";
        return;
      }
      // On a detail page only the book being read can be taken in hand; "+ Mở sách +" rides by the pointer on it.
      setHovered(state.detail && hit !== state.current ? -1 : hit);
      openPill(state.detail && hit >= 0 && hit === state.current, e);
      // Pills: on while the mouse is on the cover-out book, kept while it is near them.
      if (!state.detail && state.phase === "shelf" && scene?.isSettled && hit >= 0 && hit === state.selected) showPills(true);
      else if (pills.current.visible) {
        const r = pillsRef.current?.getBoundingClientRect();
        const near = !!r && e.clientX >= r.left - 50 && e.clientX <= r.right + 50 && e.clientY >= r.top - 50 && e.clientY <= r.bottom + 50;
        if (!near) showPills(false);
      }
    };

    const onDown = (e: PointerEvent) => {
      cancelAutoplay();
      drag.press = { x: e.clientX, y: e.clientY };
      if (e.button !== 0 || isUi(e.target) || store.get().cartView) return;
      const reading = store.get().reading;
      if (reading) {
        const scene = sceneRef.current;
        const n = ndcOf(e);
        const side = scene?.readerSide(n.x, n.y) ?? null;
        if (!side) return;
        drag.mode = "page";
        drag.side = side;
        drag.downNdc = n;
        drag.active = true;
        drag.dragging = false;
        drag.touch = e.pointerType !== "mouse";
        drag.x = e.clientX;
        drag.y = e.clientY;
        drag.samples = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
        // Pressed (by a finger too), the page lifts there, ready to be turned from that corner or the middle.
        scene?.readerHover(n, true);
        return;
      }
      const sticky = stickyRef.current?.getBoundingClientRect();
      if (!sticky || e.clientY < sticky.top || e.clientY > sticky.bottom) return;
      const state = store.get();
      if (state.detail) {
        // A detail page: the book on its panel can be turned in the hand.
        const hit = pickAt(e);
        if (hit < 0 || hit !== state.current) return;
        drag.mode = "spin";
        drag.index = hit;
      } else if (state.phase === "shelf") {
        drag.mode = "row";
      } else {
        // On the tour, a press on the book in front can turn it.
        const hit = pickAt(e);
        if (hit < 0 || hit !== state.current) return;
        drag.mode = "spin";
        drag.index = hit;
      }
      drag.active = true;
      drag.dragging = false;
      drag.touch = e.pointerType !== "mouse";
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.samples = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
      if (e.pointerType !== "mouse") setHovered(pickAt(e));
    };

    const onUp = (e: PointerEvent) => {
      const scene = sceneRef.current;
      if (drag.active && drag.mode === "page") {
        // Let go of a held page, or (a press that stayed put) turn the page pressed, from where it was pressed.
        if (scene) {
          const cancelled = e.type === "pointercancel";
          if (drag.dragging) scene.readerRelease(releaseSpeed().vx);
          else if (drag.side && !cancelled) scene.turnPage(drag.side === "right" ? 1 : -1, drag.downNdc);
          // A mouse still over the pages lifts the next one there once this has turned; a finger has gone.
          scene.readerHover(e.pointerType === "mouse" && !cancelled ? ndcOf(e) : null);
        }
        drag.justDragged = true;
        drag.active = false;
        drag.dragging = false;
        drag.side = null;
        readerCursor(null);
        return;
      }
      if (drag.dragging && scene) {
        drag.justDragged = true;
        const { vx, vy } = releaseSpeed();
        if (drag.mode === "row") selectIndex(scene.dragEnd(vx));
        else scene.spinEnd(vx, vy, drag.touch);
      }
      drag.active = false;
      drag.dragging = false;
      updateCursor();
      if (e.pointerType !== "mouse") setHovered(-1);
    };

    const onClick = (e: MouseEvent) => {
      if (drag.justDragged) {
        drag.justDragged = false;
        return;
      }
      if (isUi(e.target) || store.get().lookInside !== null || store.get().reading) return;
      if (Math.hypot(e.clientX - drag.press.x, e.clientY - drag.press.y) > 8) return;
      const hit = pickAt(e);
      if (hit < 0) return;
      const state = store.get();
      if (state.cartView) {
        ops.current.closeCart(hit);
        return;
      }
      // A detail page: a click on the book opens it to read (a drag turns it in the hand).
      if (state.detail) {
        if (hit === state.current) {
          openPill(false);
          ops.current.openBook(hit);
        }
        return;
      }
      // A spine on the shelf turns out; the book in front (tour or shelf) opens its page.
      if (state.phase === "shelf" && hit !== state.selected) {
        steps.current.pending = 0;
        selectIndex(hit);
      } else ops.current.open(hit);
    };

    const onKey = (e: KeyboardEvent) => {
      cancelAutoplay();
      const el = e.target as HTMLElement | null;
      if (store.get().lookInside !== null || el?.closest("input,textarea,select,[contenteditable=true]")) return;
      const st = store.get();
      if (st.reading) {
        // Reading: ←/→ turn the pages, Z (or +/−) brings them up close and back, Esc steps back out, then shuts the book.
        if (e.key === "Escape") {
          e.preventDefault();
          if (st.reading.zoom) ops.current.zoomBook(false);
          else ops.current.closeBook();
        } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          sceneRef.current?.turnPage(e.key === "ArrowRight" ? 1 : -1);
        } else if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "z" || e.key === "Z" || e.key === "+" || e.key === "=" || e.key === "-")) {
          e.preventDefault();
          ops.current.zoomBook(e.key === "-" ? false : e.key === "+" || e.key === "=" ? true : !st.reading.zoom);
        }
        return;
      }
      if (st.cartView) {
        if (e.key === "Escape") {
          e.preventDefault();
          ops.current.closeCart();
        }
        return;
      }
      if (st.detail) {
        if (e.key === "Escape") {
          e.preventDefault();
          ops.current.close();
        } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          // The previous / next book along the shelf.
          e.preventDefault();
          const { order, slotOf } = flow.current;
          const next = order[(slotOf[st.current] ?? 0) + (e.key === "ArrowRight" ? 1 : -1)];
          if (next !== undefined) ops.current.jump(next);
        }
        return;
      }
      // The row coming down on the shelf (see the climb): further up waits for it; down again brings it back up.
      const c = climb.current;
      if (c.on && !c.gliding) {
        if (e.key === "ArrowUp" || e.key === "PageUp") {
          e.preventDefault();
          return;
        }
        if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === "End" || (e.key === " " && !e.shiftKey)) endClimb();
      }
      if (st.phase !== "shelf") return;
      // Up from the page at the shelf: as a wheel's step up does (see the climb).
      if ((e.key === "ArrowUp" || e.key === "PageUp") && !e.altKey && !e.ctrlKey && !e.metaKey && canClimb()) {
        const g = geo.current;
        if (g && Math.abs(window.scrollY - g.shelfSettle) <= 2) {
          e.preventDefault();
          startClimb();
          return;
        }
      }
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const dir = e.key === "ArrowRight" ? 1 : -1;
        // Held keys repeat; don't let the repeats pile up a long queue.
        if (e.repeat && steps.current.pending !== 0) return;
        queueStep(dir);
      } else if (e.key === "Enter" && el === listboxRef.current) {
        ops.current.open(store.get().selected);
      }
    };

    const onWheel = (e: WheelEvent) => {
      cancelAutoplay();
      if (store.get().detail || store.get().cartView || store.get().reading || store.get().phase !== "shelf" || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      wheelAcc += e.deltaX;
      if (Math.abs(wheelAcc) > 70) {
        queueStep(Math.sign(wheelAcc));
        wheelAcc = 0;
      }
    };

    // The pointer gone from the window: a page lifted under it lies back down.
    const onLeave = () => sceneRef.current?.readerHover(null);

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("pointercancel", onUp, { passive: true });
    window.addEventListener("click", onClick);
    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", cancelAutoplay, { passive: true });
    window.addEventListener("blur", onLeave);
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.clearTimeout(unpick);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", cancelAutoplay);
      window.removeEventListener("blur", onLeave);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.documentElement.style.cursor = "";
      document.documentElement.style.userSelect = "";
    };
  }, [canClimb, endClimb, queueStep, selectIndex, shelf, showPills, startClimb, store]);

  /* ----------------------------- render ----------------------------- */

  return (
    <section
      ref={stageRef}
      id="home-books"
      aria-label={detail ? copy.sectionLabels.detail : copy.sectionLabels.featured}
      className="relative touch-pan-y"
    >
      {/* The page's heading for search engines and screen readers (the visible titles are the strip's and the books'). */}
      {!detail && <h1 className="sr-only">{copy.siteHeading(site.title)}</h1>}
      {/* Sticky layer: title strip + WebGL canvas. Purely visual, so it ignores the pointer. */}
      <div ref={stickyRef} className="stage-sticky pointer-events-none sticky top-0 z-10 h-svh overflow-hidden">
        {/* The coral behind the shelf (under the canvas, over the page). */}
        <StageReef motifs={reefMotifs} />
        <div
          ref={stripRef}
          className="stage-strip absolute inset-x-0 top-0 bg-surface"
          data-detail={detail ? "" : undefined}
          data-empty={noMatch && phase === "shelf" && !detail ? "" : undefined}
          style={{ height: "var(--stage-top)" }}
        >
          <div className="absolute inset-x-0 bottom-0" style={{ top: "var(--nav-h)" }}>
            {/* Measured on mount: a filtered shelf (another list of titles) gets a fresh strip. */}
            <TitleMarquee key={stripKey} ref={marqueeRef} titles={titles} revealed={marqueeShown} />
          </div>
        </div>
        <div className="detail-topfade" aria-hidden />
        <canvas ref={canvasRef} className="stage-canvas absolute inset-0 h-full w-full" />
        <StageLoader />
        {noMatch && phase === "shelf" && !detail && (
          // Nothing matches the search or filters: the shelf says so, with the way back to every book.
          <div data-ui className="shelf-empty" role="status">
            <p className="t-label text-[11px]">[ {upper(copy.catalog.empty)} ]</p>
            <p className="shelf-empty-title t-display">{copy.catalog.empty}</p>
            <p className="shelf-empty-hint">{copy.catalog.emptyHint}</p>
            <button
              type="button"
              className="cat-chip pointer-events-auto"
              onClick={() => {
                store.set({ filter: NO_FILTER });
                window.history.pushState(null, "", `${window.location.pathname}${searchFromFilter(NO_FILTER, window.location.search)}${window.location.hash}`);
              }}
            >
              {upper(copy.catalog.reset)}
            </button>
          </div>
        )}
        {/* (Read out, never seen: a book's page doesn't dress it in its colours, see the palette effect.) */}
        <div
          ref={listboxRef}
          data-no-paint
          role="listbox"
          tabIndex={0}
          aria-label={copy.shelfHint}
          aria-activedescendant={`shelf-option-${selected}`}
          className="absolute inset-x-4 bottom-12 rounded-xl outline-none focus-visible:outline-1 focus-visible:outline-coral"
          style={{ top: "var(--stage-top)" }}
        >
          {stripOrder.map((i, slot) => {
            const b = books[i];
            return (
              <span key={b.id} id={`shelf-option-${i}`} role="option" aria-selected={i === selected} className="sr-only">
                {b.title}
                {b.author ? `, ${b.author}` : ""}, {slot + 1}/{stripOrder.length}
              </span>
            );
          })}
        </div>
      </div>

      {/* Pills over the cover-out book, shown while the mouse is on it. */}
      <div
        ref={pillsRef}
        data-ui
        aria-hidden="true"
        className="fixed left-0 top-0 z-30 flex -translate-x-1/2 -translate-y-1/2 items-center gap-3"
        style={{ opacity: 0, pointerEvents: "none" }}
      >
        <button
          type="button"
          className="cover-pill"
          tabIndex={-1}
          onClick={() => {
            showPills(false);
            ops.current.open(store.get().selected);
          }}
        >
          + {copy.reader.viewDetail} +
        </button>
        <button
          type="button"
          className="cover-pill"
          tabIndex={-1}
          onClick={() => {
            showPills(false);
            ops.current.openBook(store.get().selected);
          }}
        >
          + {copy.reader.open} +
        </button>
      </div>

      {/* The cart page: its column, and the card the stage's canvas stacks the books on. */}
      <CartView books={books} cardRef={cartCardRef} pileRef={pileCtrlRef} />

      {/* Đọc thử: the reader's controls (at the foot of the open book), and "+ Mở sách +" by the pointer on a detail page's book. */}
      <ReaderBar books={books} barRef={readerBarRef} endRef={readerEndRef} />
      <div ref={openPillRef} aria-hidden className="open-pill" style={{ opacity: 0 }}>
        + {copy.reader.open} +
      </div>

      {/* Scrolling content: one artwork panel per featured book, then room for the shelf
          (or, on a detail page, every book's page). */}
      <div ref={contentRef} className="stage-content relative" style={{ marginTop: "-100svh", paddingTop: "var(--stage-top)" }}>
        <div hidden={detail}>
        {featured.map((f, j) => {
          const book = books[f.index];
          // Each panel is its shelf's section of the tour.
          const onShelf = shelfBySlug(f.shelf);
          return (
            <figure
              key={book.id}
              ref={(el) => {
                if (el) panelRefs.current[j] = el;
              }}
              // The first artwork is the page's first picture: it fades in with the first paint, not with the scene
              // (whose book lands on it later). Only then: shown again after a book's page, it is simply there.
              id={anchors[j]}
              className={"relative mx-2 mb-3 overflow-hidden rounded-[10px] bg-ink/5 md:mx-4 md:mb-4" + (j === 0 && !sceneReady ? " tour-first" : "")}
              style={{ height: "calc(100svh - var(--stage-top) - 30px)", scrollMarginTop: "var(--stage-top)" }}
            >
              <Image
                src={f.backdrop.src}
                alt=""
                fill
                sizes="100vw"
                loading={j < 2 ? "eager" : "lazy"}
                fetchPriority={j === 0 ? "high" : "auto"}
                className="backdrop-img object-cover"
                style={{ filter: "saturate(0.86) contrast(0.92) brightness(1.04)" }}
              />
              <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_45%,transparent_40%,rgb(0_0_0/0.22))]" />
              {/* Top left, as a book page's caption is (the bottom bar runs along the bottom edge). */}
              <figcaption className="art-label t-label absolute left-3 top-3 text-[11px] md:left-4 md:top-4">
                [ {copy.backdropCaption} · {book.title} ]
              </figcaption>
              {/* The shelf the book is from, with its creature: to the shelf's page. */}
              {onShelf && (
                <PageLink href={shelfPath(onShelf.slug)} className="tour-shelf art-label t-label">
                  <MotifMark motif={onShelf.motif} />
                  {upper(onShelf.title)}
                </PageLink>
              )}
            </figure>
          );
        })}
        <div id={HOME_ANCHORS.shelf} aria-hidden style={{ height: "calc(100svh - var(--stage-top))", scrollMarginTop: "var(--stage-top)" }} />
        </div>
        {streamOn && (
          <div ref={streamRef} hidden={!detail}>
            <DetailStream books={books} order={stream.order} refs={detailRefs} only={onlyBook} lead={firstBook} seeded={seededBook} />
          </div>
        )}
      </div>
    </section>
  );
}
