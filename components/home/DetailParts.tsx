"use client";

import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { withQty } from "@/lib/cart";
import { copy } from "@/lib/copy";
import { formatPrice } from "@/lib/format";
import type { Book, BookLink, RemoteImage } from "@/lib/sanho/types";
import { hostOf } from "@/lib/site";
import { useSiteData } from "@/components/providers/SiteData";
import { ConfirmRemove } from "./ConfirmRemove";
import { useHome, useHomeStore, type BookFormat } from "./store";
import { Price } from "./Price";
import { QtyMenu } from "./QtyMenu";

/* ------------------------------------------------------------------ */
/* Links under "About the author" (Stripe Press: Podcast ↗, Website ↗)  */
/* ------------------------------------------------------------------ */

const shortDate = (iso: string) => iso.split("-").reverse().join(".");

/**
 * Talks San Hô hosted, podcasts, recordings and articles about the book, as
 * rows in the editions' style: what it is and its title, then when (and
 * where) with an arrow out.
 */
export function BookLinks({ links }: { links: BookLink[] }) {
  if (!links.length) return null;
  return (
    <div className="fmt-table mt-5">
      {links.map((l) => (
        <a key={l.url} className="fmt-row fmt-link" href={l.url} target="_blank" rel="noopener noreferrer">
          <span className="fmt-name">
            <span className="fmt-kind">{copy.detail.linkKinds[l.kind]}</span>
            <span className="fmt-link-title">{l.title}</span>
          </span>
          <span className="fmt-value">
            {[l.date && shortDate(l.date), l.place].filter(Boolean).join(" · ")}
            <span aria-hidden className="ml-2">
              ↗
            </span>
          </span>
        </a>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Editions (Stripe Press's format rows)                               */
/* ------------------------------------------------------------------ */

const EDITIONS: Array<{ key: BookFormat; label: string }> = [
  { key: "hardcover", label: copy.formats.hardcover },
  { key: "paperback", label: copy.formats.paperback },
  { key: "ebook", label: copy.formats.ebook },
  { key: "audiobook", label: copy.formats.audiobook },
];

const TYPED = "data-typed";
let typeObserver: IntersectionObserver | null = null;
let typeNextAt = 0;

/**
 * Each row types its suffix in ("— thêm vào giỏ") once it is 60% in view,
 * rows top to bottom 120 ms apart, and again whenever it comes back into
 * view (Stripe Press's suffix reveal).
 */
function observeTyping(el: HTMLElement | null) {
  if (!el || typeof IntersectionObserver === "undefined") return;
  typeObserver ??= new IntersectionObserver(
    (entries) => {
      const ready: IntersectionObserverEntry[] = [];
      for (const en of entries) {
        const row = en.target as HTMLElement;
        if (!en.isIntersecting) row.removeAttribute(TYPED);
        else if (en.intersectionRatio >= 0.6 && !row.hasAttribute(TYPED)) ready.push(en);
      }
      if (!ready.length) return;
      ready.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      const now = performance.now();
      let at = Math.max(now, typeNextAt);
      for (const en of ready) {
        const row = en.target as HTMLElement;
        row.style.setProperty("--type-delay", `${Math.round(at - now)}ms`);
        row.setAttribute(TYPED, "");
        if (row.querySelector(".fmt-suffix")) at += 120;
      }
      typeNextAt = at;
    },
    { threshold: [0, 0.6] },
  );
  typeObserver.observe(el);
}

/** Pointing at a row types its suffix again from the start. */
function retype(e: ReactPointerEvent<HTMLElement>) {
  if (e.pointerType !== "mouse") return;
  e.currentTarget.querySelectorAll<HTMLElement>(".fmt-suffix").forEach((s) =>
    s.getAnimations().forEach((a) => {
      a.currentTime = Number(a.effect?.getComputedTiming().delay) || 0;
      a.play();
    }),
  );
}

/**
 * The book's editions. San Hô sells the hardcover (adds to the cart; once in
 * the cart the row inverts and holds the quantity); the paperback, e-book and
 * audiobook are listed as not yet published. Pointing at any of them shows
 * that edition on the 3D book: a paperback's thin covers, an e-book's
 * hologram, an audiobook's sound waves. Last, the book's page in the store
 * (`storeUrl`, from its detail; the store itself until the detail is in).
 */
export function EditionRows({ book, storeUrl }: { book: Book; storeUrl: string | null }) {
  const { site } = useSiteData();
  const store = useHomeStore();
  const count = useHome((s) => s.cart.reduce((n, id) => n + (id === book.id ? 1 : 0), 0));
  const canBuy = book.inStock && !book.comingSoon;

  // The book keeps its place in the cart (and in the cart's stack) as its quantity changes.
  const setQty = (q: number) => store.set((s) => ({ cart: withQty(s.cart, book.id, q) }));
  // Taking it out of the cart altogether, more than one copy: asked first (beside the × pressed).
  const [asking, setAsking] = useState<HTMLElement | null>(null);
  const closeAsk = useCallback(() => setAsking(null), []);
  // The row asked from: where the focus goes once the books are out (and the × with them).
  const askedRow = useRef<HTMLElement | null>(null);
  const show = (key: BookFormat | null) => store.set({ formatHover: key });

  useEffect(() => () => store.set({ formatHover: null }), [store]);

  return (
    <div className="fmt-table" onPointerLeave={() => show(null)}>
      {EDITIONS.map(({ key, label }) => {
        const own = key === "hardcover";
        const selected = own && count > 0;
        const actionable = own && canBuy && !selected;
        const status = own ? (canBuy ? null : book.comingSoon ? copy.formats.soon : copy.formats.soldOut) : copy.formats.unpublished;
        const press = () => actionable && setQty(1);
        const onKey = (e: KeyboardEvent) => {
          if (actionable && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            press();
          }
        };
        return (
          <div
            key={key}
            ref={observeTyping}
            className="fmt-row"
            data-selected={selected ? "" : undefined}
            data-off={status && !selected ? "" : undefined}
            role={actionable ? "button" : undefined}
            tabIndex={selected ? undefined : 0}
            aria-label={actionable ? `${label} ${copy.formats.addSuffix}, ${formatPrice(book.price)}` : status ? `${label}: ${status}` : undefined}
            onPointerEnter={(e) => {
              retype(e);
              show(key);
            }}
            onFocus={() => show(key)}
            onBlur={() => show(null)}
            onClick={press}
            onKeyDown={onKey}
          >
            <span className="fmt-name">
              {selected ? (
                <span className="fmt-cart-line">
                  <span className="fmt-suffix-auto">
                    {label} {copy.formats.in} <u className="underline-offset-2">{copy.formats.cart}</u>:{" "}
                  </span>
                  <QtyMenu className="fmt-qty" value={count} max={10} label={`${book.title}: ${copy.formats.quantity}`} onChange={setQty} />
                </span>
              ) : (
                <span>
                  {label} {actionable && <span className="fmt-suffix">{copy.formats.addSuffix}</span>}
                </span>
              )}
            </span>
            {selected && (
              <span
                className="fmt-remove-wrap"
                onClick={(e) => {
                  e.stopPropagation();
                  const x = e.currentTarget.querySelector<HTMLElement>(".fmt-remove");
                  if (count > 1 && x) {
                    askedRow.current = x.closest<HTMLElement>(".fmt-row");
                    setAsking(x);
                  } else setQty(0);
                }}
              >
                <span className="fmt-remove-label">{copy.formats.remove}</span>
                <button type="button" className="fmt-remove" aria-label={`${copy.formats.remove}: ${book.title}`}>
                  ×
                </button>
              </span>
            )}
            <span className="fmt-value">
              {status && !selected ? (
                <span className="opacity-60">
                  <i className="mr-2">{status}</i>
                  {own && book.price > 0 ? formatPrice(book.price) : ""}
                </span>
              ) : (
                <Price value={book.price} regular={book.regularPrice} className="fmt-price" />
              )}
            </span>
          </div>
        );
      })}
      {asking && count > 1 && (
        <ConfirmRemove
          anchor={asking}
          title={book.title}
          qty={count}
          onConfirm={() => {
            setQty(0);
            setAsking(null);
          }}
          onClose={closeAsk}
          fallback={askedRow}
        />
      )}
      <a
        ref={observeTyping}
        className="fmt-row"
        href={storeUrl ?? site.storeUrl}
        target="_blank"
        rel="noopener noreferrer"
        onPointerEnter={(e) => {
          retype(e);
          show(null);
        }}
      >
        <span className="fmt-name">
          <span>
            {copy.formats.store(site.name)} <span className="fmt-suffix">{copy.formats.storeSuffix(hostOf(storeUrl ?? site.storeUrl))}</span>
          </span>
        </span>
      </a>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Photos of the book (Stripe Press's production gallery)              */
/* ------------------------------------------------------------------ */

interface WipeLayer {
  id: number;
  index: number;
  /** +1: stepped forward (the photo comes in from the right), −1: back (from the left). */
  dir: 1 | -1;
}

/** SmoothDamp (Unity), critically damped. */
function damp(v: { x: number; vel: number }, target: number, smoothTime: number, dt: number) {
  const omega = 2 / smoothTime;
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = v.x - target;
  const temp = (v.vel + omega * change) * dt;
  v.vel = (v.vel - omega * temp) * exp;
  v.x = target + (change + temp) * exp;
}

/**
 * The store's photos of the printed book. Swipe or drag across the photo
 * (or scroll sideways, or use ←/→ when it has focus) to step through them:
 * the next photo wipes in from the side it is coming from, settling from
 * 108% to full size, while the one before drifts 4% the other way. The
 * numbered thumbnails below jump straight to a photo.
 */
export function PhotoGallery({ book, gallery }: { book: Book; gallery: RemoteImage[] }) {
  const photos = gallery.slice(0, 10);
  const n = photos.length;
  const [active, setActive] = useState(0);
  const [stack, setStack] = useState<WipeLayer[]>([{ id: 0, index: 0, dir: 1 }]);
  const nextId = useRef(1);
  const frameRef = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<number, { layer: HTMLDivElement | null; content: HTMLDivElement | null }>());
  const anim = useRef(new Map<number, { x: number; vel: number; loaded: boolean }>());
  const raf = useRef(0);
  const reduced = useRef(false);
  // Latest render's values, for the animation loop and the gesture handlers.
  const stackRef = useRef(stack);
  const activeRef = useRef(active);

  const paint = useCallback(() => {
    const layers = stackRef.current;
    layers.forEach((l, i) => {
      const a = anim.current.get(l.id);
      const el = els.current.get(l.id);
      if (!a || !el?.layer || !el.content) return;
      const p = i === 0 ? 1 : a.x;
      const cut = ((1 - p) * 100).toFixed(3);
      el.layer.style.clipPath = p >= 1 ? "none" : l.dir > 0 ? `inset(0 0 0 ${cut}%)` : `inset(0 ${cut}% 0 0)`;
      const above = layers[i + 1];
      const drift = above ? -4 * above.dir * (anim.current.get(above.id)?.x ?? 0) : 0;
      const scale = 1 + 0.08 * (1 - p);
      el.content.style.transform = drift === 0 && scale === 1 ? "none" : `translateX(${drift.toFixed(3)}%) scale(${scale.toFixed(4)})`;
    });
  }, []);

  const run = useCallback(() => {
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let moving = false;
      const layers = stackRef.current;
      for (const l of layers.slice(1)) {
        const a = anim.current.get(l.id);
        if (!a) continue;
        if (!a.loaded) {
          moving = true;
          continue;
        }
        if (reduced.current) a.x = 1;
        else damp(a, 1, 0.14, dt);
        if (1 - a.x < 5e-4 && Math.abs(a.vel) < 0.01) a.x = 1;
        else moving = true;
      }
      paint();
      // Covered layers go once the one on top has fully come in.
      const top = layers[layers.length - 1];
      if (layers.length > 1 && (anim.current.get(top.id)?.x ?? 0) >= 1) setStack([top]);
      raf.current = moving ? requestAnimationFrame(frame) : 0;
    };
    if (!raf.current) raf.current = requestAnimationFrame(frame);
  }, [paint]);

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return () => cancelAnimationFrame(raf.current);
  }, []);

  const go = useCallback(
    (to: number) => {
      const target = Math.max(0, Math.min(n - 1, to));
      if (target === active) return;
      const id = nextId.current++;
      anim.current.set(id, { x: 0, vel: 0, loaded: false });
      setActive(target);
      setStack((s) => [...s.slice(-2), { id, index: target, dir: target > active ? 1 : -1 }]);
      run();
    },
    [active, n, run],
  );
  const goRef = useRef(go);
  useLayoutEffect(() => {
    stackRef.current = stack;
    activeRef.current = active;
    goRef.current = go;
  });

  // Swipes and sideways scrolls on the photo step it, one photo per gesture.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || n < 2) return;
    let press: { id: number; x: number; y: number } | null = null;
    let swiped = false;
    let wheelSum = 0;
    let wheelSpent = false;
    let wheelIdle = 0;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      press = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (!press || press.id !== e.pointerId) return;
      const dx = e.clientX - press.x;
      const dy = e.clientY - press.y;
      press = null;
      if (Math.abs(dx) < 40 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
      swiped = true;
      setTimeout(() => (swiped = false), 0);
      goRef.current(activeRef.current + (dx < 0 ? 1 : -1));
    };
    const onCancel = () => (press = null);
    const onClick = (e: MouseEvent) => {
      if (swiped) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      window.clearTimeout(wheelIdle);
      wheelIdle = window.setTimeout(() => {
        wheelSum = 0;
        wheelSpent = false;
      }, 180);
      if (wheelSpent) return;
      wheelSum += e.deltaX;
      if (Math.abs(wheelSum) >= 36) {
        wheelSpent = true;
        goRef.current(activeRef.current + (wheelSum > 0 ? 1 : -1));
      }
    };
    frame.addEventListener("pointerdown", onDown);
    frame.addEventListener("pointerup", onUp);
    frame.addEventListener("pointercancel", onCancel);
    frame.addEventListener("click", onClick, true);
    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      frame.removeEventListener("pointerdown", onDown);
      frame.removeEventListener("pointerup", onUp);
      frame.removeEventListener("pointercancel", onCancel);
      frame.removeEventListener("click", onClick, true);
      frame.removeEventListener("wheel", onWheel);
      window.clearTimeout(wheelIdle);
    };
  }, [n]);

  if (!n) return null;
  const count = String(n).padStart(2, "0");
  return (
    <figure>
      <div
        ref={frameRef}
        className="pg-frame"
        tabIndex={n > 1 ? 0 : undefined}
        role="group"
        aria-roledescription="carousel"
        aria-label={`${copy.detail.photos}: ${String(active + 1).padStart(2, "0")}/${count}`}
        data-cursor={n > 1 ? "drag" : undefined}
        data-cursor-label={copy.cursor.drag}
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          // The page's own ←/→ (previous/next book) must not fire as well.
          e.preventDefault();
          e.stopPropagation();
          go(active + (e.key === "ArrowRight" ? 1 : -1));
        }}
      >
        {stack.map((l) => (
          <div
            key={l.id}
            className="pg-layer"
            ref={(el) => {
              const cur = els.current.get(l.id) ?? { layer: null, content: null };
              cur.layer = el;
              if (el || cur.content) els.current.set(l.id, cur);
              else els.current.delete(l.id);
            }}
            style={l.id === stack[0].id ? undefined : { clipPath: l.dir > 0 ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)" }}
          >
            <div
              className="pg-content"
              ref={(el) => {
                const cur = els.current.get(l.id) ?? { layer: null, content: null };
                cur.content = el;
                if (el || cur.layer) els.current.set(l.id, cur);
                else els.current.delete(l.id);
              }}
            >
              <Image
                src={photos[l.index].lg}
                alt={l.id === stack[stack.length - 1].id ? photos[l.index].alt || book.title : ""}
                fill
                unoptimized
                draggable={false}
                loading={l.id === 0 ? "lazy" : "eager"}
                className="object-cover"
                onLoad={() => {
                  const a = anim.current.get(l.id);
                  if (a && !a.loaded) {
                    a.loaded = true;
                    run();
                  }
                }}
              />
            </div>
          </div>
        ))}
      </div>
      {n > 1 && (
        <div className="pg-thumbs" role="group" aria-label={copy.detail.photos}>
          {photos.map((p, k) => (
            <button key={p.src} type="button" className="pg-thumb" aria-pressed={k === active} aria-label={`${copy.detail.photo} ${k + 1}`} onClick={() => go(k)}>
              <span className="pg-thumb-img">
                <Image src={p.sm} alt="" fill unoptimized loading="lazy" className="object-cover" />
              </span>
              <span className="pg-thumb-n">{String(k + 1).padStart(2, "0")}</span>
            </button>
          ))}
        </div>
      )}
    </figure>
  );
}
