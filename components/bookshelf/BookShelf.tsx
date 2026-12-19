"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import type { BookScene, SceneBook } from "@/components/three/BookScene";
import { BuyControl } from "@/components/home/BuyControl";
import { Reef } from "@/components/home/StageCoral";
import { TitleMarquee, type MarqueeHandle, type MarqueeTitle } from "@/components/home/TitleMarquee";
import { MotifMark } from "@/components/marks/MotifMark";
import { ShelfBooks } from "@/components/shelves/ShelfBooks";
import { carryBook } from "@/lib/bookCarry";
import { flyToCart } from "@/lib/cartFlight";
import { addToCart } from "@/lib/cartStorage";
import { NO_FILTER, type ShelfFilter } from "@/lib/catalogFilter";
import { copy } from "@/lib/copy";
import { formatPrice, upper } from "@/lib/format";
import { afterTransition } from "@/lib/pageTransition";
import { savedSpread } from "@/lib/readingProgress";
import { markReturn, peekReturn } from "@/lib/returnTo";
import type { ShelfBook } from "@/lib/sanho/shelfBook";
import { shelfBySlug, type ShelfSlug } from "@/lib/sanho/shelves";
import { shelfOrder } from "@/lib/shelf";
import { scopedBookHref } from "@/lib/shelfScope";

/** At most one step along the row this often (arrow keys, a sideways wheel). */
const STEP_INTERVAL_MS = 150;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const isUi = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest("a,button,input,textarea,select,label,[role=dialog],[data-ui]");
const themeNow = () => {
  const t = document.documentElement.dataset.theme;
  return t === "color" || t === "night" ? t : "morning";
};

/**
 * A set of books on a 3D shelf, as the home page's "Toàn bộ tủ sách": the
 * books stand spine-out in a row, one cover-out, their titles running in a
 * strip above with the chosen one upright over its book; the row can be
 * pulled (or stepped with ←/→, a sideways wheel), a spine clicked to turn it
 * out, the book in front clicked to open its page. A bar below buys the
 * chosen book or opens it ("Đọc thử", "Chi tiết").
 *
 * Any set of books can stand on it — a shelf, a search's results — in any
 * order (`order`, as filtered; empty: nothing matches, and it says so). A
 * book opened from it flies from its seat here onto its page
 * (lib/bookCarry.ts), reads on through these books only (lib/shelfScope.ts),
 * and Esc comes back here with that book chosen (lib/returnTo.ts).
 *
 * The 3D scene is made as the shelf comes near the screen, drawn only while
 * it is on screen, and let go once it is far away (a page can hold several).
 * Without WebGL (or JavaScript) the books are listed instead.
 */
export function BookShelf({
  books,
  shelf,
  order,
  filter = NO_FILTER,
  label,
  backTitle,
  onReset,
  compact = false,
}: {
  books: ShelfBook[];
  /** The shelf the books are from: a book opened here reads on through it. */
  shelf: ShelfSlug;
  /** The row, left to right (indices into `books`): what a search or the filters keep; every book if not given. */
  order?: number[];
  /** The search and filters `order` is for (a book opened here reads on through what they keep). */
  filter?: ShelfFilter;
  /** For screen readers: what this shelf is ("Tủ sách Giới"). */
  label: string;
  /** What the page it stands on is called, for a book opened here ("[Esc] về Tủ sách Giới"). */
  backTitle: string;
  /** Nothing matches: the way back to every book. */
  onReset?: () => void;
  /** A shorter shelf (a page with several). */
  compact?: boolean;
}) {
  const router = useRouter();
  const uid = useId();
  const full = useMemo(() => shelfOrder(books.length, 0).order, [books.length]);
  const empty = !!order && order.length === 0;
  // Nothing matching leaves the row as it was (it sinks out of sight).
  const row = order && order.length ? order : full;
  const motif = shelfBySlug(shelf)?.motif ?? "coral";

  // The book in front: the row's first (in its middle), or a filtered row's middle.
  const [selected, setSelected] = useState(() => (row.includes(0) ? 0 : (row[Math.floor(row.length / 2)] ?? 0)));
  const [want, setWant] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [stripShown, setStripShown] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLDivElement>(null);
  const pillsRef = useRef<HTMLDivElement>(null);
  const marqueeRef = useRef<MarqueeHandle>(null);
  const sceneRef = useRef<BookScene | null>(null);
  /** Each book's own colour (by id), as the scene reads it off the cover: a book's page eases into it (handOver). */
  const colors = useRef(new Map<number, { r: number; g: number; b: number }>());
  /** What the long-lived handlers read: the row, the choice, whether the scene is up and on screen. */
  const live = useRef({
    row,
    empty,
    selected,
    ready: false,
    visible: false,
    reduced: false,
    kept: false,
  });
  const steps = useRef({ pending: 0, last: 0 });
  const pills = useRef({ visible: false, sel: -1 });
  useLayoutEffect(() => {
    live.current.row = row;
    live.current.empty = empty;
    live.current.selected = selected;
    live.current.ready = ready;
  });

  // The title strip: the row's titles, each with what the book is to the shelf.
  const slotOf = useMemo(() => {
    const m: Record<number, number> = {};
    row.forEach((i, k) => (m[i] = k));
    return m;
  }, [row]);
  const slotRef = useRef(slotOf);
  useLayoutEffect(() => {
    slotRef.current = slotOf;
  }, [slotOf]);
  const stripKey = row === full ? "all" : row.join(",");
  const titles = useMemo<MarqueeTitle[]>(
    () =>
      row.map((i) => ({
        key: books[i].id,
        title: books[i].title,
        tag: books[i].label,
      })),
    [books, row],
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
        backSm: b.backSm,
        blurb: b.blurb,
        isbn: b.isbn,
        // The cover price, as printed on the back of a Vietnamese book.
        price: b.regularPrice > 0 ? formatPrice(b.regularPrice) : null,
        publisher: b.publisher,
        design: b.design,
      })),
    [books],
  );

  /** The chosen book and its neighbours along the row: their sharp covers load first. */
  const neighbours = useCallback((i: number) => {
    const r = live.current.row;
    const k = r.indexOf(i);
    return k < 0 ? [i] : [i, r[k - 1], r[k + 1]].filter((x) => x !== undefined);
  }, []);

  const choose = useCallback(
    (i: number) => {
      steps.current.last = performance.now();
      live.current.selected = i;
      setSelected(i);
      const scene = sceneRef.current;
      if (!scene) return;
      scene.select(i);
      scene.focus(neighbours(i));
    },
    [neighbours],
  );

  const queueStep = useCallback(
    (dir: number) => {
      // No scene (yet): step through the list straight away.
      if (!sceneRef.current) {
        const r = live.current.row;
        const k = r.indexOf(live.current.selected);
        const next = r[clamp(k + dir, 0, r.length - 1)];
        if (next !== undefined) choose(next);
        return;
      }
      const q = steps.current;
      if (q.pending !== 0 && Math.sign(q.pending) !== dir) q.pending = 0;
      q.pending = clamp(q.pending + dir, -3, 3);
    },
    [choose],
  );

  /** "+ Xem chi tiết +" / "+ Mở sách +" over the book in front, while the mouse is on it. */
  const showPills = useCallback((on: boolean) => {
    const el = pillsRef.current;
    const p = pills.current;
    if (!el || p.visible === on) return;
    p.visible = on;
    p.sel = live.current.selected;
    el.style.transition = on ? "opacity 240ms ease-out" : "none";
    el.style.opacity = on ? "1" : "0";
    el.setAttribute("aria-hidden", on ? "false" : "true");
    el.querySelectorAll<HTMLElement>("a,button").forEach((b) => {
      b.tabIndex = on ? 0 : -1;
      b.style.pointerEvents = on ? "auto" : "none";
    });
  }, []);

  /* -------------------------- leaving for a book -------------------------- */

  const hrefFor = useCallback(
    (i: number, read = false) => {
      const b = books[i];
      // Đọc thử: where this book was left last time, else its first pages.
      return scopedBookHref(b.slug, shelf, filter, read ? { trang: String(savedSpread(b.slug) ?? 1) } : {});
    },
    [books, shelf, filter],
  );
  /** This page, to come back to from book `i`'s (scrolled where it is, that book chosen). */
  const markHere = useCallback(
    (i: number) =>
      markReturn({
        href: `${window.location.pathname}${window.location.search}`,
        title: backTitle,
        y: window.scrollY,
        shelf,
        book: books[i].id,
      }),
    [backTitle, books, shelf],
  );
  /**
   * Book `i`'s page opens as from the home page's shelf: the book flies there from its seat here. The scene hands it
   * over (where it stands, and pictures of the shelf with it and without) for that page to carry on with
   * (lib/bookCarry.ts) — when it stands cover-out on screen, and motion is welcome.
   */
  const handOver = useCallback(
    (i: number) => {
      const scene = sceneRef.current;
      const gl = glRef.current;
      const L = live.current;
      if (!scene || !gl || !books[i] || !L.ready || !L.visible || L.reduced || L.empty || scene.selected !== i || !scene.isSettled) return;
      const out = scene.handOver();
      if (!out) return;
      const r = gl.getBoundingClientRect();
      carryBook({
        slug: books[i].slug,
        at: performance.now(),
        cover: { ...out.cover, cx: r.left + out.cover.cx, cy: r.top + out.cover.cy },
        rect: { x: r.left, y: r.top, w: r.width, h: r.height },
        color: colors.current.get(books[i].id),
        full: out.full,
        row: out.row,
      });
    },
    [books],
  );
  /**
   * Leaving for book `i`'s page (or to read it): this page is kept to come back to, and the book goes along. (That
   * page puts itself where it should stand, so the way there leaves the scroll alone: `scroll: false`.)
   */
  const leaveFor = useCallback(
    (i: number, read = false) => {
      markHere(i);
      if (!read) handOver(i);
    },
    [handOver, markHere],
  );
  const go = useCallback(
    (i: number, read = false) => {
      if (!books[i]) return;
      leaveFor(i, read);
      router.push(hrefFor(i, read), { scroll: false });
    },
    [books, hrefFor, leaveFor, router],
  );

  /* ------------------------------ the scene ------------------------------ */

  const measure = useCallback(() => {
    const el = rootRef.current;
    const strip = stripRef.current;
    const scene = sceneRef.current;
    if (!el || !strip || !scene) return;
    const width = el.clientWidth;
    const height = el.clientHeight;
    const top = strip.offsetHeight;
    const panel = Math.max(200, height - top - 64);
    scene.resize({
      width,
      height,
      top,
      bottom: 64,
      panelCenter: top + panel / 2,
      panelHeight: panel,
      step: panel,
    });
  }, []);

  // Back from a book opened here: that book (or the one read on to) is chosen again — read before the page takes
  // its mark off (<ReturnHere>, after the page's content) and puts the page back where it was.
  useLayoutEffect(() => {
    const mark = peekReturn();
    if (!mark || mark.shelf !== shelf || mark.book === null || mark.href !== `${window.location.pathname}${window.location.search}`) return;
    const i = books.findIndex((b) => b.id === mark.book);
    if (i < 0 || !live.current.row.includes(i)) return;
    live.current.kept = true;
    live.current.selected = i;
    setSelected(i);
  }, [books, shelf]);

  // Coming near the screen, the scene is made; far away, it is let go (a page of shelves keeps three or four).
  useEffect(() => {
    live.current.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const el = rootRef.current;
    if (!el) return;
    const near = new IntersectionObserver(([e]) => e.isIntersecting && setWant(true), { rootMargin: "60% 0px" });
    const far = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) setWant(false);
      },
      { rootMargin: "150% 0px" },
    );
    const seen = new IntersectionObserver(([e]) => (live.current.visible = e.isIntersecting));
    near.observe(el);
    far.observe(el);
    seen.observe(el);
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => {
      near.disconnect();
      far.disconnect();
      seen.disconnect();
      ro.disconnect();
    };
  }, [measure]);

  // The strip's titles, once the fonts are in.
  useEffect(() => {
    let alive = true;
    const root = getComputedStyle(document.documentElement);
    const serif = root.getPropertyValue("--font-display").trim() || "serif";
    const sample = books.map((b) => b.title).join(" ");
    document.fonts
      .load(`400 32px ${serif}`, sample)
      .catch(() => undefined)
      .then(() => {
        if (!alive) return;
        marqueeRef.current?.measure();
        marqueeRef.current?.setActive(slotRef.current[live.current.selected] ?? 0, { instant: true });
        setStripShown(true);
      });
    return () => {
      alive = false;
    };
  }, [books]);

  useEffect(() => {
    if (!want || failed) return;
    let disposed = false;
    let scene: BookScene | null = null;
    // A canvas of its own, dropped with the scene: the page's shelves share one GPU context, and each shows its
    // frames on a canvas like this one (see sharedGl.ts). The page outlives the scene: it scrolls away and back,
    // and the router keeps it hidden (DOM and all) while another route shows, then shows it again on Back.
    const canvas = document.createElement("canvas");
    canvas.className = "bookshelf-canvas";
    (async () => {
      const root = getComputedStyle(document.documentElement);
      const serif = root.getPropertyValue("--font-display").trim() || "serif";
      const mono = root.getPropertyValue("--font-geist-mono").trim() || "monospace";
      const sample = books.map((b) => `${b.title} ${b.author ?? ""}`).join(" ");
      await Promise.all([
        document.fonts.load(`400 32px ${serif}`, sample),
        document.fonts.load(`500 14px ${mono}`, sample.toLocaleUpperCase("vi")),
      ]).catch(() => undefined);
      // Not while a page transition is running: a scene's first frames would hold it up.
      await afterTransition();
      const { BookScene } = await import("@/components/three/BookScene");
      if (disposed || !glRef.current) return;
      glRef.current.append(canvas);
      try {
        scene = new BookScene(canvas, sceneBooks, 0, {
          serif,
          mono,
          reducedMotion: live.current.reduced,
          theme: themeNow(),
          onPalette: (index, color) => {
            const b = sceneBooks[index];
            if (b) colors.current.set(b.id, color);
          },
          shared: true,
        });
      } catch (err) {
        console.warn("WebGL unavailable: the shelf's books are listed instead.", err);
        canvas.remove();
        setFailed(true);
        return;
      }
      sceneRef.current = scene;
      // The device's tier, for the page around the scene too (globals.css: no blurs or filters on weak devices).
      document.documentElement.dataset.perf = scene.quality.tier;
      const { row: r, empty: none } = live.current;
      if (r !== full) {
        scene.setRow(r);
        scene.prioritize(r);
      }
      scene.setEmpty(none);
      measure();
      scene.focus(neighbours(live.current.selected));
      await Promise.race([scene.ready, new Promise((done) => setTimeout(done, 6000))]);
      if (disposed) return;
      // The row rises into place round the book in front (a book chosen before is simply there again).
      scene.jumpToShelf(live.current.selected, !live.current.reduced && !live.current.kept);
      live.current.kept = true;
      setReady(true);
    })();
    return () => {
      disposed = true;
      sceneRef.current = null;
      scene?.dispose({ release: true });
      canvas.remove();
      setReady(false);
    };
  }, [want, failed, books, sceneBooks, full, measure, neighbours]);

  // A search or the filters changed the row: the others sink out, the matches close up.
  useEffect(() => {
    const scene = sceneRef.current;
    showPills(false);
    if (!scene) return;
    scene.setEmpty(empty);
    if (empty) return;
    scene.setRow(row === full ? null : row);
    if (row !== full) scene.prioritize(row);
  }, [row, empty, full, showPills]);

  // Each frame while on screen: queued steps, the choice, the strip, the pills, the scene.
  useEffect(() => {
    const tick = (_time: number, deltaMs: number) => {
      const scene = sceneRef.current;
      const L = live.current;
      if (!scene || !L.ready || !L.visible) return;
      const q = steps.current;
      if (q.pending !== 0 && scene.isEmpty) q.pending = 0;
      if (q.pending !== 0 && scene.isSettled && performance.now() - q.last >= STEP_INTERVAL_MS) {
        const dir = Math.sign(q.pending);
        const next = scene.neighbour(dir);
        q.pending -= dir;
        if (next !== scene.selected) choose(next);
        else q.pending = 0;
      }
      if (scene.selected !== L.selected) {
        L.selected = scene.selected;
        setSelected(scene.selected);
        scene.focus(neighbours(scene.selected));
      }
      marqueeRef.current?.setActive(slotRef.current[scene.centreBook] ?? 0, {
        anchorX: scene.selectedAnchorPx(),
        instant: L.reduced,
      });
      if (pills.current.visible) {
        const rect = scene.selectedCoverPx();
        const el = pillsRef.current;
        if (!rect || !el || L.selected !== pills.current.sel) showPills(false);
        else {
          el.style.left = `${rect.x.toFixed(1)}px`;
          el.style.top = `${rect.y.toFixed(1)}px`;
        }
      }
      scene.render({ t: 0, speed: 0, dt: deltaMs / 1000 });
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, [choose, neighbours, showPills]);

  /* ---------------------------- pointer & keys ---------------------------- */

  const drag = useRef({
    active: false,
    dragging: false,
    id: -1,
    x: 0,
    y: 0,
    lastX: 0,
    justDragged: false,
    hovered: -1,
    wheel: 0,
    press: { x: 0, y: 0 },
    samples: [] as Array<{ x: number; t: number }>,
  });

  /** Books show a grab hand: the row can be pulled (and the custom cursor says "Kéo"). */
  const updateCursor = useCallback(() => {
    const d = drag.current;
    const root = document.documentElement;
    const grab = d.dragging || d.hovered >= 0;
    root.style.cursor = d.dragging ? "grabbing" : d.hovered >= 0 ? "grab" : "";
    root.style.userSelect = d.dragging ? "none" : "";
    root.dataset.cursor = d.dragging ? "grabbing" : grab ? "grab" : "";
    root.dataset.cursorLabel = grab ? copy.cursor.drag : "";
  }, []);
  useEffect(
    () => () => {
      const root = document.documentElement;
      root.style.cursor = root.style.userSelect = "";
      root.dataset.cursor = root.dataset.cursorLabel = "";
    },
    [],
  );

  const hover = useCallback(
    (i: number) => {
      const d = drag.current;
      if (i === d.hovered) return;
      d.hovered = i;
      sceneRef.current?.setHovered(i);
      updateCursor();
    },
    [updateCursor],
  );

  /** The pointer over the shelf, in the canvas's normalised device coordinates. */
  const ndc = (e: { clientX: number; clientY: number }) => {
    const r = rootRef.current?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0 };
    return {
      x: ((e.clientX - r.left) / r.width) * 2 - 1,
      y: -(((e.clientY - r.top) / r.height) * 2 - 1),
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const d = drag.current;
    d.press = { x: e.clientX, y: e.clientY };
    if (e.button !== 0 || isUi(e.target) || !sceneRef.current || !live.current.ready) return;
    d.active = true;
    d.dragging = false;
    d.id = e.pointerId;
    d.x = d.lastX = e.clientX;
    d.y = e.clientY;
    d.samples = [{ x: e.clientX, t: performance.now() }];
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const scene = sceneRef.current;
    if (!scene || !live.current.ready) return;
    const n = ndc(e);
    if (e.pointerType === "mouse") scene.setPointer(n.x, n.y);
    const d = drag.current;
    if (d.active && e.pointerId === d.id) {
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.dragging && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2 && scene.isSettled && !scene.isEmpty) {
        d.dragging = true;
        d.lastX = d.x;
        scene.dragStart();
        rootRef.current?.setPointerCapture(e.pointerId);
        hover(-1);
        showPills(false);
        updateCursor();
      }
      if (d.dragging) {
        d.samples.push({ x: e.clientX, t: performance.now() });
        if (d.samples.length > 6) d.samples.shift();
        const i = scene.dragMove(e.clientX - d.lastX);
        d.lastX = e.clientX;
        if (i !== live.current.selected) {
          live.current.selected = i;
          setSelected(i);
        }
        return;
      }
    }
    if (e.pointerType !== "mouse") return;
    const hit = isUi(e.target) ? -1 : scene.pick(n.x, n.y);
    hover(hit);
    // Pills: on while the mouse is on the book in front, kept while it is near them.
    if (scene.isSettled && hit >= 0 && hit === live.current.selected) showPills(true);
    else if (pills.current.visible) {
      const r = pillsRef.current?.getBoundingClientRect();
      const close = !!r && e.clientX >= r.left - 50 && e.clientX <= r.right + 50 && e.clientY >= r.top - 50 && e.clientY <= r.bottom + 50;
      if (!close) showPills(false);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    const scene = sceneRef.current;
    if (d.dragging && scene && e.pointerId === d.id) {
      d.justDragged = true;
      // Release speed from the last few moves; a pause before letting go means no flick.
      const first = d.samples[0];
      const last = d.samples[d.samples.length - 1];
      const span = first && last ? (last.t - first.t) / 1000 : 0;
      const vx = span > 0.01 && performance.now() - last.t <= 80 ? (last.x - first.x) / span : 0;
      choose(scene.dragEnd(vx));
    }
    d.active = false;
    d.dragging = false;
    updateCursor();
  };

  const onClick = (e: React.MouseEvent) => {
    const d = drag.current;
    if (d.justDragged) {
      d.justDragged = false;
      return;
    }
    const scene = sceneRef.current;
    if (!scene || !live.current.ready || isUi(e.target) || Math.hypot(e.clientX - d.press.x, e.clientY - d.press.y) > 8) return;
    const n = ndc(e);
    const hit = scene.pick(n.x, n.y);
    if (hit < 0) return;
    // A spine turns out; the book in front opens its page.
    if (hit !== live.current.selected) {
      steps.current.pending = 0;
      choose(hit);
    } else go(hit);
  };

  const onPointerLeave = () => {
    hover(-1);
    showPills(false);
    sceneRef.current?.setPointer(0, 0);
  };

  // A sideways wheel (a trackpad) steps along the row.
  const onWheel = (e: React.WheelEvent) => {
    if (!live.current.ready || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    const d = drag.current;
    d.wheel += e.deltaX;
    if (Math.abs(d.wheel) > 70) {
      queueStep(Math.sign(d.wheel));
      d.wheel = 0;
    }
  };

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      // Held keys repeat; don't let the repeats pile up a long queue.
      if (e.repeat && steps.current.pending !== 0) return;
      queueStep(e.key === "ArrowRight" ? 1 : -1);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const r = live.current.row;
      choose(r[e.key === "Home" ? 0 : r.length - 1]);
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(live.current.selected);
    }
  };

  /**
   * Book `i` into the cart, `n` copies: it turns once round where it stands, and the copies fly off it into the cart's
   * button (lib/cartFlight.ts) — sent before the cart changes, so the button counts them as they land.
   */
  const buy = (i: number, n: number) => {
    const scene = sceneRef.current;
    const gl = glRef.current;
    const b = books[i];
    if (!b) return;
    const r = scene && gl ? scene.bookRect(i) : null;
    if (scene && gl && r) {
      scene.cartSpin(i, 1);
      const box = gl.getBoundingClientRect();
      flyToCart({
        from: { x: box.left + r.x, y: box.top + r.y, w: r.w, h: r.h },
        picture: scene.coverPicture(i),
        src: b.cover.sm,
        aspect: b.dims.w / b.dims.h,
        copies: n,
      });
    }
    addToCart(b.id, n);
  };

  /* -------------------------------- render -------------------------------- */

  const book = books[selected] ?? books[row[0]];
  if (!book) return null;
  const barOn = ready && !empty;
  const creature = shelfBySlug(book.also ?? shelf)?.motif ?? motif;

  if (failed) {
    return (
      <div className="bookshelf-list-fallback shelf-pad">
        <ShelfBooks shelf={shelf} books={row.map((i) => books[i])} hrefOf={(b) => scopedBookHref(b.slug, shelf, filter)} />
      </div>
    );
  }

  return (
    <>
      <div
        ref={rootRef}
        className="bookshelf"
        data-ready={ready ? "" : undefined}
        data-empty={empty ? "" : undefined}
        data-compact={compact ? "" : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerLeave}
        onClick={onClick}
        onWheel={onWheel}
      >
        {/* The creature behind the row's right end: the shelf's (a book wearing another shelf's, that one's). */}
        <Reef on={ready && !empty} want={creature} />
        <div ref={stripRef} className="bookshelf-strip" aria-hidden>
          <TitleMarquee key={stripKey} ref={marqueeRef} titles={titles} revealed={stripShown} />
        </div>
        <div ref={glRef} className="bookshelf-gl" />
        <div className="stage-loader" data-done={ready ? "" : undefined} aria-hidden>
          <MotifMark motif={motif} grow="now" />
          <p className="t-label text-[11px]">[ {upper(copy.stageLoading)} ]</p>
        </div>
        {empty && (
          // Nothing matches the search or filters: the shelf says so, with the way back to every book.
          <div data-ui className="shelf-empty" role="status">
            <p className="t-label text-[11px]">[ {upper(copy.catalog.empty)} ]</p>
            <p className="shelf-empty-title t-display">{copy.catalog.empty}</p>
            <p className="shelf-empty-hint">{copy.catalog.emptyHint}</p>
            {onReset && (
              <button type="button" className="cat-chip" onClick={onReset}>
                {upper(copy.catalog.reset)}
              </button>
            )}
          </div>
        )}
        <div
          role="listbox"
          tabIndex={0}
          aria-label={`${label}. ${copy.shelfHint}`}
          aria-activedescendant={`${uid}-${selected}`}
          className="bookshelf-listbox"
          onKeyDown={onListKey}
        >
          {row.map((i, slot) => {
            const b = books[i];
            return (
              <span key={b.id} id={`${uid}-${i}`} role="option" aria-selected={i === selected} className="sr-only">
                {b.title}
                {b.author ? `, ${b.author}` : ""}, {slot + 1}/{row.length}
              </span>
            );
          })}
        </div>

        {/* Pills over the book in front, shown while the mouse is on it. */}
        <div
          ref={pillsRef}
          data-ui
          aria-hidden="true"
          className="absolute left-0 top-0 z-30 flex -translate-x-1/2 -translate-y-1/2 items-center gap-3"
          style={{ opacity: 0, pointerEvents: "none" }}
        >
          <Link href={hrefFor(selected)} className="cover-pill" tabIndex={-1} scroll={false} onNavigate={() => leaveFor(selected)}>
            + {copy.reader.viewDetail} +
          </Link>
          <button type="button" className="cover-pill" tabIndex={-1} onClick={() => go(selected, true)}>
            + {copy.reader.open} +
          </button>
        </div>

        {/* The bar: buy the book in front, or open it. */}
        <div data-ui className="bookshelf-bar" aria-hidden={!barOn} inert={!barOn}>
          <BuyControl key={book.id} book={book} onAdd={(n) => buy(books.indexOf(book), n)} />
          <div className="art-label flex shrink-0 items-center gap-3">
            <button type="button" className="t-label" onClick={() => go(selected, true)}>
              {upper(copy.lookInside)} [+]
            </button>
            <span aria-hidden className="h-3 w-px bg-current opacity-30" />
            <Link href={hrefFor(selected)} className="t-label" scroll={false} onNavigate={() => leaveFor(selected)}>
              {upper(copy.details)} [+]
            </Link>
          </div>
        </div>
      </div>
      {/* Without JavaScript: the books, listed. */}
      <noscript>
        <div className="shelf-pad">
          <ShelfBooks shelf={shelf} books={row.map((i) => books[i])} hrefOf={(b) => scopedBookHref(b.slug, shelf, filter)} />
        </div>
      </noscript>
    </>
  );
}
