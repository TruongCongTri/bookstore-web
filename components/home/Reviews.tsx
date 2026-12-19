"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { copy } from "@/lib/copy";
import { formatDate, upper } from "@/lib/format";
import { HOME_ANCHORS } from "@/lib/homeSections";
import { planTransition, runTransition } from "@/lib/pageTransition";
import type { BlogPage, Post } from "@/lib/sanho/types";
import { BLOG_PATH } from "@/lib/site";
import { useSiteData } from "@/components/providers/SiteData";
import { PageLink } from "@/components/transitions/PageLink";
import { CoralMark } from "./CoralMark";

/** Card glide, neighbour dimming and the details crossfade share this curve. */
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const GLIDE_MS = 560;
/** Cards wipe in from the left when the section first scrolls into view; the next one follows. */
const WIPE_MS = 840;
const WIPE_STAGGER_MS = 480;
const MOBILE_MAX = 899;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
const prefersReducedMotion = () => window.matchMedia(REDUCED_QUERY).matches;
const subscribeReducedMotion = (onChange: () => void) => {
  const query = window.matchMedia(REDUCED_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

/**
 * Book reviews and news from the San Hô blog, laid out like a film reel:
 * the active card stands in the middle (first and last flush to the edges),
 * its neighbours peek in dimmed, and the details below slide across when the
 * card changes. Drag, click a neighbour, or use the arrow keys. The active
 * card (and "Đọc tiếp") opens its post on Điểm sách, the card becoming the
 * post's picture.
 */
export function Reviews({ posts, blog }: { posts: Post[]; blog: BlogPage | null }) {
  const label = blog?.label ?? copy.nav.reviews;
  const count = posts.length;
  const [active, setActive] = useState(0);
  const [outgoing, setOutgoing] = useState<{ index: number; dir: number } | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [width, setWidth] = useState(0);
  const [dragDx, setDragDx] = useState<number | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const drag = useRef({ id: -1, x: 0, y: 0, moved: false, horizontal: false });
  const reduced = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
  const router = useRouter();
  /** The active card and its title, to become the post's picture and headline. */
  const lend = () => ({
    pic: stageRef.current?.querySelector("[aria-current]") ?? null,
    title: sectionRef.current?.querySelector("[data-reel-title]:not([aria-hidden] *)") ?? null,
  });
  const open = (post: Post) => {
    const href = `${BLOG_PATH}/${post.slug}`;
    const plan = planTransition(href, lend());
    if (plan) runTransition(plan, () => router.push(href));
    else router.push(href);
  };

  const mobile = width > 0 && width <= MOBILE_MAX;
  const edge = width > 0 && width < 768 ? 8 : 16;
  const gap = mobile ? 8 : 16;
  const cardW = (mobile ? 0.8 : 0.6) * width;
  const cardH = mobile ? 0.9 * cardW : (9 / 16) * cardW;

  const activeRef = useRef(0);
  const select = useCallback(
    (next: number) => {
      const i = clamp(next, 0, count - 1);
      const cur = activeRef.current;
      if (i === cur) return;
      activeRef.current = i;
      setOutgoing(reduced ? null : { index: cur, dir: i > cur ? 1 : -1 });
      setActive(i);
    },
    [count, reduced],
  );

  /* ------------------------------ measure ----------------------------- */

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => setWidth(stage.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    return () => ro.disconnect();
  }, []);

  /* ------------------------------ reveal ------------------------------ */

  // On first sight: cards wipe in, then the copy rises 10 px into place, item by item.
  useEffect(() => {
    const root = sectionRef.current;
    const stage = stageRef.current;
    if (!root || !stage) return;
    const still = prefersReducedMotion();
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setRevealed(true);
        if (still) return;
        const items = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal-item]"));
        const stagger = items.length > 1 ? Math.min(55, 450 / (items.length - 1)) : 0;
        items.forEach((el, i) =>
          el.animate(
            [
              { opacity: 0, transform: "translateY(10px)" },
              { opacity: 1, transform: "translateY(0)" },
            ],
            { duration: 380, delay: 200 + i * stagger, easing: EASE, fill: "backwards" },
          ),
        );
      },
      { threshold: 0.25 },
    );
    io.observe(stage);
    return () => io.disconnect();
  }, []);

  /* ------------------------------- drag ------------------------------- */

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || count < 2) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, horizontal: false };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.horizontal) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        d.id = -1; // a vertical swipe scrolls the page
        return;
      }
      d.horizontal = true;
      d.moved = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    setDragDx(dx);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d.id !== e.pointerId) return;
    d.id = -1;
    if (!d.horizontal || dragDx === null) {
      setDragDx(null);
      return;
    }
    // One card per gesture, once the pull passes 15% of a card.
    const step = cardW + gap;
    const pulled = -dragDx / step;
    const next = Math.abs(pulled) > 0.15 ? active + (pulled > 0 ? Math.max(1, Math.round(pulled)) : Math.min(-1, Math.round(pulled))) : active;
    setDragDx(null);
    select(next);
  };

  /* ------------------------------ layout ------------------------------ */

  // Fractional position while dragging, with a rubber band past either end.
  let pos = active;
  if (dragDx !== null && cardW > 0) {
    const raw = active - dragDx / (cardW + gap);
    const held = clamp(raw, 0, count - 1);
    pos = held + (raw - held) * 0.2;
  }

  /** Left edge of card `i` when card `a` is the active one (first/last flush, others centred). */
  const xFor = (i: number, a: number) => {
    const ax = a === 0 ? edge : a === count - 1 ? width - edge - cardW : (width - cardW) / 2;
    const d = i - a;
    return ax + d * (cardW + gap);
  };
  const place = (i: number) => {
    const a = Math.max(0, Math.min(count - 2, Math.floor(pos)));
    const b = Math.min(count - 1, a + 1);
    const f = count > 1 ? pos - a : 0;
    const x = xFor(i, a) + (xFor(i, b) - xFor(i, a)) * f;
    const near = (k: number) => (Math.abs(i - k) >= 2 ? 0 : 1);
    return { x, opacity: clamp(near(a) + (near(b) - near(a)) * f, 0, 1) };
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      select(active + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      select(active - 1);
    }
  };

  if (!count) return <section id={HOME_ANCHORS.reviews} />;

  return (
    <section
      ref={sectionRef}
      id={HOME_ANCHORS.reviews}
      aria-labelledby="home-reviews-title"
      data-tone="night"
      className="relative z-20 overflow-hidden bg-night px-2 pb-16 pt-[13px] text-on-night md:px-4"
    >
      {/* Deeper down the reef: a pale coral in the dark water, off the lower left. */}
      <div className="coral-corner coral-corner--reviews" aria-hidden>
        <div>
          <CoralMark grow whole sway />
        </div>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-t border-on-night/35 pt-[9px]">
        <p className="t-label text-[11px]">[ {upper(label)} ]</p>
        <PageLink href={BLOG_PATH} className="t-label text-[11px] underline underline-offset-4 hover:decoration-2">
          {upper(copy.reviews.all)} →
        </PageLink>
      </div>
      <h2
        id="home-reviews-title"
        className="t-display mb-[14px] mt-[18px] text-[clamp(64px,12vw,137.5px)] font-light leading-none tracking-[-0.02em]"
        style={{ fontVariationSettings: '"wdth" 82', fontStretch: "82%" }}
      >
        {blog?.title ?? copy.nav.reviews}
      </h2>
      {blog?.intro[0] && (
        <p
          data-reveal-item
          className="-mt-[10px] text-[15px] leading-[1.25] min-[900px]:max-w-[calc(40vw-50px)] min-[900px]:text-[17px] min-[900px]:leading-[1.5]"
        >
          {blog.intro[0]}
        </p>
      )}

      {/* The reel. Full-bleed: cards are placed against the viewport edges. */}
      <div
        ref={stageRef}
        role="group"
        aria-roledescription="carousel"
        aria-label={label}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        data-cursor="drag"
        data-cursor-label={copy.cursor.drag}
        className={`relative -mx-2 mt-[26px] touch-pan-y select-none outline-none focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-on-night/60 md:-mx-4 min-[900px]:mt-9 ${dragDx !== null ? "cursor-grabbing" : "cursor-grab"}`}
        style={{ height: cardH || undefined, minHeight: cardH ? undefined : "33.75vw" }}
      >
        {cardW > 0 &&
          posts.map((p, i) => {
            const { x, opacity } = place(i);
            const isActive = i === active;
            const lit = isActive || hovered === i;
            const wipe = revealed ? 0 : cardW;
            const style: CSSProperties = {
              width: cardW,
              height: cardH,
              transform: `translate3d(${x.toFixed(2)}px,0,0)`,
              opacity,
              pointerEvents: opacity < 0.5 ? "none" : undefined,
              clipPath: `inset(0px ${wipe}px 0px 0px round 8px)`,
              transition:
                dragDx !== null || reduced
                  ? "none"
                  : `transform ${GLIDE_MS}ms ${EASE}, opacity ${GLIDE_MS}ms ease, clip-path ${WIPE_MS}ms ${EASE}`,
              transitionDelay: revealed && i === active + 1 && !outgoing && dragDx === null ? `0ms, 0ms, ${WIPE_STAGGER_MS}ms` : undefined,
            };
            return (
              <button
                key={p.id}
                type="button"
                aria-label={isActive ? `${copy.reviews.readMore}: ${p.title}` : p.title}
                aria-current={isActive || undefined}
                tabIndex={opacity < 0.5 ? -1 : 0}
                className="absolute left-0 top-0 block overflow-hidden rounded-[8px] bg-night"
                style={style}
                onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(i)}
                onPointerLeave={(e) => e.pointerType === "mouse" && setHovered((h) => (h === i ? null : h))}
                onClick={() => {
                  if (drag.current.moved) {
                    drag.current.moved = false;
                    return;
                  }
                  if (isActive) open(p);
                  else select(i);
                }}
              >
                {p.image && (
                  <Image
                    src={p.image.src}
                    alt=""
                    fill
                    draggable={false}
                    sizes="(max-width: 899px) 80vw, 60vw"
                    className="object-cover"
                    style={{ opacity: lit ? 1 : 0.55, transition: `opacity ${GLIDE_MS}ms ease` }}
                  />
                )}
              </button>
            );
          })}
      </div>

      {/* Details: the new text slides in from the side it came from; the old one slides out the other way. */}
      <div data-reveal-item className="relative mt-[10px] min-h-[120px] overflow-hidden border-t border-on-night/35 pt-2 min-[900px]:mt-4">
        <ReviewDetails key={`in-${active}`} post={posts[active]} mode={outgoing ? "in" : "still"} dir={outgoing?.dir ?? 1} lend={lend} />
        {outgoing && outgoing.index !== active && (
          <ReviewDetails
            key={`out-${outgoing.index}-${active}`}
            post={posts[outgoing.index]}
            mode="out"
            dir={outgoing.dir}
            onDone={() => setOutgoing(null)}
          />
        )}
      </div>
    </section>
  );
}

function ReviewDetails({
  post,
  mode,
  dir,
  onDone,
  lend,
}: {
  post: Post;
  mode: "in" | "out" | "still";
  dir: number;
  onDone?: () => void;
  lend?: () => { pic?: Element | null; title?: Element | null };
}) {
  const { site } = useSiteData();
  return (
    <div
      aria-hidden={mode === "out" || undefined}
      onAnimationEnd={onDone}
      className={`grid grid-cols-1 gap-[22px] min-[900px]:grid-cols-[1fr_minmax(0,562px)_1fr] min-[900px]:items-baseline min-[900px]:gap-16 ${
        mode === "out" ? "pointer-events-none absolute inset-x-0 top-2" : ""
      }`}
      style={{
        ["--slide-dir" as string]: dir,
        animation: mode === "still" ? undefined : `${mode === "in" ? "details-in" : "details-out"} 380ms ${EASE} both`,
      }}
    >
      <div>
        <h3 data-reel-title className="mb-1.5 text-[26px] leading-none min-[900px]:text-[30px] min-[900px]:leading-[1.1]">
          {post.title}
        </h3>
        <p className="text-[16px]">
          <em className="text-[12px] italic">{copy.reviews.by}</em>{" "}
          <span className="font-mono text-[13px] uppercase tracking-[-0.02em]">{site.name}</span>
        </p>
      </div>
      <div>
        <p className="mb-[18px] text-[13px] leading-[1.2] min-[900px]:mb-6 min-[900px]:text-[14px] min-[900px]:leading-[1.5]">
          {post.excerpt}
        </p>
        <p className="flex flex-wrap gap-x-6 gap-y-1.5 font-mono text-[11px] uppercase tracking-[0.02em] min-[900px]:gap-7 min-[900px]:text-[13px]">
          {post.category && (
            <span>
              <b className="font-bold">{copy.reviews.category}</b> [{upper(post.category)}]
            </span>
          )}
          <span>
            <b className="font-bold">{copy.reviews.published}</b> [{formatDate(post.date)}]
          </span>
        </p>
      </div>
      <PageLink
        href={`${BLOG_PATH}/${post.slug}`}
        lend={lend}
        tabIndex={mode === "out" ? -1 : undefined}
        className="mt-4 justify-self-start rounded-full border border-on-night px-[18px] pb-[7px] pt-2 text-[13px] leading-none transition-colors duration-200 hover:bg-on-night hover:text-night min-[900px]:mt-1.5 min-[900px]:justify-self-end min-[900px]:px-[26px] min-[900px]:pb-[10px] min-[900px]:pt-3 min-[900px]:text-[16px]"
      >
        + {copy.reviews.readMore} +
      </PageLink>
    </div>
  );
}
