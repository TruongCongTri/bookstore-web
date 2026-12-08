"use client";

import { useEffect, useRef } from "react";
import { useLenis } from "./SmoothScroll";
import { useHome } from "./store";

const PAD = 4; // px clear of the window's top and bottom edge
const MIN_THUMB = 44;
const IDLE_MS = 1100;

/**
 * The page's scrollbar for mouse users, in place of the native one: a thin
 * thumb at the right edge in the accent colour (in "Màu sách", the current
 * book's colour; light over the dark reviews section). It follows Lenis's
 * smoothed position, shows while scrolling or when the pointer comes near,
 * fades when idle, widens on hover, and can be dragged or clicked.
 */
export function ScrollBar() {
  const lenis = useLenis();
  const section = useHome((s) => s.section);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!lenis || !track || !thumb || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const html = document.documentElement;
    html.classList.add("has-scrollbar");

    const g = { vh: 0, size: 0, travel: 0, limit: 1 };
    let idle: ReturnType<typeof setTimeout> | undefined;
    let drag: { id: number; y: number; scroll: number } | null = null;

    const place = (scroll: number) => {
      const y = PAD + (g.limit > 0 ? Math.min(1, Math.max(0, scroll / g.limit)) : 0) * g.travel;
      thumb.style.transform = `translate3d(0, ${y}px, 0)`;
    };
    const measure = () => {
      g.vh = window.innerHeight;
      g.limit = Math.max(1, lenis.limit);
      const ratio = g.vh / (g.limit + g.vh);
      g.size = Math.max(MIN_THUMB, (g.vh - PAD * 2) * ratio);
      g.travel = g.vh - PAD * 2 - g.size;
      thumb.style.height = `${g.size}px`;
      track.style.display = g.limit > 1 ? "" : "none";
      place(lenis.animatedScroll);
    };
    const wake = () => {
      track.setAttribute("data-active", "");
      clearTimeout(idle);
      idle = setTimeout(() => {
        if (!drag) track.removeAttribute("data-active");
      }, IDLE_MS);
    };

    const offScroll = lenis.on("scroll", () => {
      place(lenis.animatedScroll);
      wake();
    });
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    window.addEventListener("resize", measure);
    measure();

    // Coming near the right edge brings it up.
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && window.innerWidth - e.clientX < 48) wake();
    };

    const onThumbDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      thumb.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, y: e.clientY, scroll: lenis.animatedScroll };
      track.setAttribute("data-dragging", "");
      html.dataset.scrollbarDrag = "1";
      wake();
    };
    const onThumbMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const perPx = g.travel > 0 ? g.limit / g.travel : 0;
      lenis.scrollTo(drag.scroll + (e.clientY - drag.y) * perPx, { immediate: true, force: true });
    };
    const onThumbUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      track.removeAttribute("data-dragging");
      delete html.dataset.scrollbarDrag;
      wake();
    };
    // A click on the track jumps there (smoothly), centring the thumb on the click.
    const onTrackDown = (e: PointerEvent) => {
      if (e.button !== 0 || e.target === thumb) return;
      e.preventDefault();
      const at = (e.clientY - PAD - g.size / 2) / Math.max(1, g.travel);
      lenis.scrollTo(Math.min(1, Math.max(0, at)) * g.limit, { duration: 0.9, force: true });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    thumb.addEventListener("pointerdown", onThumbDown);
    thumb.addEventListener("pointermove", onThumbMove);
    thumb.addEventListener("pointerup", onThumbUp);
    thumb.addEventListener("pointercancel", onThumbUp);
    track.addEventListener("pointerdown", onTrackDown);

    return () => {
      offScroll();
      ro.disconnect();
      clearTimeout(idle);
      window.removeEventListener("resize", measure);
      window.removeEventListener("pointermove", onMove);
      thumb.removeEventListener("pointerdown", onThumbDown);
      thumb.removeEventListener("pointermove", onThumbMove);
      thumb.removeEventListener("pointerup", onThumbUp);
      thumb.removeEventListener("pointercancel", onThumbUp);
      track.removeEventListener("pointerdown", onTrackDown);
      html.classList.remove("has-scrollbar");
      delete html.dataset.scrollbarDrag;
    };
  }, [lenis]);

  return (
    <div ref={trackRef} className="sb" data-ui data-tone={section === "reviews" ? "night" : undefined} aria-hidden>
      <div ref={thumbRef} className="sb-thumb" data-cursor="pointer" />
    </div>
  );
}
