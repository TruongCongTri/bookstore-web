"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from "react";
import gsap from "gsap";
import { afterTransition } from "@/lib/pageTransition";

export interface MarqueeTitle {
  key: number;
  title: string;
  tag: string;
}

export interface MarqueeHandle {
  /**
   * Make the title in row slot `slot` the active one. The strip glides so that
   * title's centre lands on `anchorX` (px, default: the middle of the screen).
   */
  setActive(slot: number, opts?: { anchorX?: number | null; instant?: boolean }): void;
  /**
   * Part way from slot `a` to slot `b` (`p` 0..1), scrubbed by the caller
   * (the book pages, by scroll): the strip and the titles' upright cut move
   * with it, so a change of book can be followed, held or turned back.
   */
  setBetween(a: number, b: number, p: number, opts?: { anchorX?: number | null }): void;
  measure(): void;
  root(): HTMLDivElement | null;
}

/** Strip glide and the neighbours' make-room shift (ms, easeInOutQuad). */
const GLIDE_S = 0.5;
const EDGE_PAD = 20;
const MOBILE_MAX_W = 899;

interface Metric {
  italic: number;
  upright: number;
  sup: number;
}

/**
 * The row of titles under the nav. It does not scrub with the scroll: it
 * snaps to the active book and glides there. The active title swaps its
 * italic for an upright cut (a short skewed crossfade, see `.mq-*` in
 * globals.css) and its neighbours shift to make room for the wider face.
 */
export function TitleMarquee({
  titles,
  ref,
  revealed = false,
}: {
  titles: MarqueeTitle[];
  ref?: Ref<MarqueeHandle>;
  /** The home intro has already shown the strip (a strip remounted for a filtered shelf starts visible). */
  revealed?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const itemEls = useRef<HTMLElement[]>([]);
  const metrics = useRef<Metric[]>([]);
  /** Per item: 0 = italic (resting), 1 = upright (active). Animated. */
  const upright = useRef<number[]>([]);
  const shown = useRef<boolean[]>([]);
  const state = useRef({
    active: -1,
    anchorX: null as number | null,
    pos: 0,
    gap: 72,
    mobile: false,
    dirty: true,
    tween: null as gsap.core.Tween | null,
  });

  /** Width an item occupies in the row for a given upright weight. */
  const itemWidth = useCallback((i: number, u: number, width: number) => {
    const m = metrics.current[i];
    if (!m) return 0;
    const raw = m.italic + (m.upright - m.italic) * u;
    // A long title is shrunk to fit narrow screens while it is the active one.
    const fit = Math.min(1, (width - EDGE_PAD * 2) / Math.max(1, m.upright + (state.current.mobile ? 0 : m.sup)));
    return raw * (1 - (1 - fit) * u);
  }, []);

  const spacing = useCallback((i: number) => {
    const s = state.current;
    const m = metrics.current[i];
    // The format tag sits in the gap after a title; widen the gap if it needs it.
    return s.mobile || !m ? s.gap : Math.max(s.gap, m.sup + 8 + 20);
  }, []);

  /** Left edge of every item along the track, for the current upright weights. */
  const lefts = useCallback(
    (weights: (i: number) => number, width: number) => {
      const out = new Array<number>(titles.length);
      let x = 0;
      for (let i = 0; i < titles.length; i++) {
        out[i] = x;
        x += itemWidth(i, weights(i), width) + spacing(i);
      }
      return out;
    },
    [itemWidth, spacing, titles.length],
  );

  const layout = useCallback(() => {
    const s = state.current;
    s.dirty = false;
    const root = rootRef.current;
    const track = trackRef.current;
    const m = metrics.current;
    if (!root || !track || m.length !== titles.length) return;
    const width = root.clientWidth;
    const u = upright.current;
    const xs = lefts((i) => u[i] ?? 0, width);
    track.style.transform = `translate3d(${s.pos.toFixed(1)}px,0,0)`;
    for (let i = 0; i < titles.length; i++) {
      const el = itemEls.current[i];
      if (!el) continue;
      const w = itemWidth(i, u[i] ?? 0, width);
      const screenX = xs[i] + s.pos;
      const visible = screenX + w + 160 > 0 && screenX - 40 < width;
      if (visible !== shown.current[i]) {
        el.style.visibility = visible ? "visible" : "hidden";
        // Off the strip, its title isn't styled either: a change of the page's colours restyled every one of them.
        el.style.contentVisibility = visible ? "" : "hidden";
        shown.current[i] = visible;
      }
      if (!visible) continue;
      const raw = m[i].italic + (m[i].upright - m[i].italic) * (u[i] ?? 0);
      const sc = raw > 0 ? w / raw : 1;
      el.style.transform =
        sc < 0.999 ? `translate3d(${xs[i].toFixed(1)}px,0,0) scale(${sc.toFixed(4)})` : `translate3d(${xs[i].toFixed(1)}px,0,0)`;
      el.style.setProperty("--mq-tag-x", `${(raw + 8).toFixed(1)}px`);
    }
  }, [itemWidth, lefts, titles.length]);

  /** Strip offset that puts the active title's centre on the anchor, kept on screen. */
  const targetPos = useCallback(
    (slot: number, anchorX: number | null) => {
      const root = rootRef.current;
      if (!root || !metrics.current.length) return 0;
      const width = root.clientWidth;
      const xs = lefts((i) => (i === slot ? 1 : 0), width);
      const w = itemWidth(slot, 1, width);
      const tag = state.current.mobile ? 0 : (metrics.current[slot]?.sup ?? 0) + 8;
      const anchor = anchorX ?? width / 2;
      let left = anchor - w / 2;
      // Keep the whole active title (and its tag) inside the screen.
      left = Math.min(left, width - EDGE_PAD - w - tag);
      left = Math.max(left, EDGE_PAD);
      return left - xs[slot];
    },
    [itemWidth, lefts],
  );

  const setActive = useCallback(
    (slot: number, opts?: { anchorX?: number | null; instant?: boolean }) => {
      const s = state.current;
      const n = titles.length;
      if (!n) return;
      slot = Math.max(0, Math.min(n - 1, slot));
      const anchorX = opts?.anchorX ?? null;
      const instant = !!opts?.instant;
      const sameSlot = slot === s.active;
      if (sameSlot && Math.abs((anchorX ?? -1) - (s.anchorX ?? -1)) < 0.5) return;
      const prev = s.active;
      s.active = slot;
      s.anchorX = anchorX;

      if (!sameSlot) {
        if (prev >= 0) itemEls.current[prev]?.removeAttribute("data-active");
        itemEls.current[slot]?.setAttribute("data-active", "");
      }
      const to = targetPos(slot, anchorX);
      s.tween?.kill();
      if (instant || !metrics.current.length) {
        upright.current = upright.current.map((_, i) => (i === slot ? 1 : 0));
        s.pos = to;
        layout();
        return;
      }
      // Glide: strip position and the make-room shift share one easing curve. Retargeted mid-glide, it carries on
      // from the speed it has (easing out only) instead of stopping to start again.
      const moving = !!s.tween && s.tween.isActive();
      const from = upright.current.slice();
      const fromPos = s.pos;
      const proxy = { k: 0 };
      s.tween = gsap.to(proxy, {
        k: 1,
        duration: moving ? GLIDE_S * 1.1 : GLIDE_S,
        ease: moving ? "power2.out" : "power1.inOut",
        onUpdate: () => {
          const k = proxy.k;
          for (let i = 0; i < from.length; i++) {
            const goal = i === slot ? 1 : 0;
            if (from[i] !== goal) upright.current[i] = from[i] + (goal - from[i]) * k;
          }
          s.pos = fromPos + (to - fromPos) * k;
          s.dirty = true;
        },
      });
    },
    [layout, targetPos, titles.length],
  );

  const setBetween = useCallback(
    (a: number, b: number, p: number, opts?: { anchorX?: number | null }) => {
      const s = state.current;
      const n = titles.length;
      if (!n || !metrics.current.length) return;
      a = Math.max(0, Math.min(n - 1, a));
      b = Math.max(0, Math.min(n - 1, b));
      p = Math.max(0, Math.min(1, p));
      const anchorX = opts?.anchorX ?? null;
      const active = p < 0.5 ? a : b;
      // Settled on a slot a glide is still taking it to: let the glide finish.
      if ((p === 0 || a === b) && active === s.active && s.tween?.isActive()) return;
      s.tween?.kill();
      s.tween = null;
      if (active !== s.active) {
        if (s.active >= 0) itemEls.current[s.active]?.removeAttribute("data-active");
        itemEls.current[active]?.setAttribute("data-active", "");
        s.active = active;
      }
      s.anchorX = anchorX;
      // The same curve for the strip and the upright cut, eased at both ends so a boundary isn't felt.
      const k = p * p * (3 - 2 * p);
      const u = upright.current;
      for (let i = 0; i < n; i++) u[i] = i === a && i === b ? 1 : i === a ? 1 - k : i === b ? k : 0;
      const pos = targetPos(a, anchorX) + (targetPos(b, anchorX) - targetPos(a, anchorX)) * k;
      if (Math.abs(pos - s.pos) < 0.05 && !s.dirty) return;
      s.pos = pos;
      s.dirty = true;
    },
    [targetPos, titles.length],
  );

  const measure = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const s = state.current;
    s.mobile = window.innerWidth <= MOBILE_MAX_W;
    s.gap = s.mobile ? 30 : 72;
    // Every title laid out to be measured (layout hides the ones off the strip again).
    for (let i = 0; i < itemEls.current.length; i++) {
      const el = itemEls.current[i];
      if (el) el.style.contentVisibility = "";
    }
    shown.current = [];
    metrics.current = itemEls.current.map((el) => {
      const italic = el.querySelector<HTMLElement>("[data-role=italic]");
      const up = el.querySelector<HTMLElement>("[data-role=upright]");
      const sup = el.querySelector<HTMLElement>("[data-role=tag]");
      return { italic: italic?.offsetWidth ?? 0, upright: up?.offsetWidth ?? 0, sup: sup?.offsetWidth ?? 0 };
    });
    if (upright.current.length !== titles.length) {
      upright.current = titles.map((_, i) => (i === s.active ? 1 : 0));
    }
    if (s.active >= 0) {
      s.tween?.kill();
      upright.current = upright.current.map((_, i) => (i === s.active ? 1 : 0));
      s.pos = targetPos(s.active, s.anchorX);
    }
    layout();
  }, [layout, targetPos, titles]);

  useImperativeHandle(ref, () => ({ setActive, setBetween, measure, root: () => rootRef.current }), [setActive, setBetween, measure]);

  useEffect(() => {
    const tick = () => {
      if (state.current.dirty) layout();
    };
    gsap.ticker.add(tick);
    let alive = true;
    const ro = new ResizeObserver(() => measure());
    const start = () => {
      if (!alive) return;
      measure();
      document.fonts?.ready.then(() => alive && measure());
      if (rootRef.current) ro.observe(rootRef.current);
    };
    // A strip below the fold (a shelf further down the page) waits out a page transition: measuring every title lays
    // the page out again, which would hold the crossing up. One on the screen is measured at once.
    const box = rootRef.current?.getBoundingClientRect();
    if (!box || (box.bottom > 0 && box.top < window.innerHeight)) start();
    else void afterTransition().then(start);
    const tween = state.current;
    return () => {
      alive = false;
      gsap.ticker.remove(tick);
      tween.tween?.kill();
      ro.disconnect();
    };
  }, [layout, measure]);

  return (
    <div
      ref={rootRef}
      aria-hidden
      className="t-display relative h-full overflow-hidden text-[clamp(40px,4.6vw,76px)] leading-none"
      style={{
        // On a detail page the strip narrows to the artwork column (--mq-end, see .stage-strip).
        maskImage: "linear-gradient(90deg, transparent 0, #000 6%, #000 calc(var(--mq-end, 100%) - 6%), transparent var(--mq-end, 100%))",
        WebkitMaskImage:
          "linear-gradient(90deg, transparent 0, #000 6%, #000 calc(var(--mq-end, 100%) - 6%), transparent var(--mq-end, 100%))",
        // Revealed by the home intro.
        ...(revealed ? null : { opacity: 0, visibility: "hidden" as const }),
      }}
    >
      <div ref={trackRef} className="absolute inset-y-0 left-0 will-change-transform">
        {titles.map((t, i) => (
          <div
            key={t.key}
            ref={(el) => {
              if (el) itemEls.current[i] = el;
            }}
            className="mq-item invisible absolute inset-y-0 left-0 flex origin-left items-center whitespace-nowrap"
          >
            <span className="relative block pb-[0.12em] pt-[0.04em]">
              <span data-role="italic" className="mq-italic block italic text-ink-soft">
                {t.title}
              </span>
              <span data-role="upright" className="mq-upright absolute left-0 top-[0.04em] block text-ink">
                {t.title}
              </span>
              <sup
                data-role="tag"
                className="mq-tag absolute left-0 top-[16%] hidden whitespace-nowrap font-serif text-[11px] not-italic leading-none tracking-normal text-ink-faint min-[900px]:block"
              >
                ({t.tag})
              </sup>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
