"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { MOTIFS, type MotifId } from "@/lib/motifs";

export interface MotifMarkProps {
  motif: MotifId;
  className?: string;
  style?: CSSProperties;
  /**
   * Draw it on, stroke by stroke in the creature's own order (the coral from
   * its centre out, the pearl from its grain): the first time it comes into
   * view, or with "now" as soon as it is on the page (from the server's HTML,
   * before any script).
   */
  grow?: boolean | "now";
  /**
   * Draw it again, stroke by stroke, each time the pointer comes onto its
   * link (or the link is focused from the keyboard): the creature is redrawn
   * as you point at its shelf.
   */
  redrawOnHover?: boolean;
  /** Rock slowly, as in a current. */
  sway?: boolean;
  /** Makes it an image with this name (otherwise it is decoration, hidden from screen readers). */
  label?: string;
}

/**
 * One of the reef's creatures (lib/motifs.ts) — the San Hô coral or a
 * shelf's own — drawn in `currentColor`.
 */
export function MotifMark({ motif, className = "", style, grow = false, redrawOnHover = false, sway = false, label }: MotifMarkProps) {
  const ref = useRef<SVGSVGElement>(null);
  const [grown, setGrown] = useState(false);
  // Times drawn again: each one gives the strokes new elements, so their drawing starts over.
  const [redraws, setRedraws] = useState(0);
  const watch = grow === true;

  useEffect(() => {
    if (!redrawOnHover) return;
    const svg = ref.current;
    const link = svg?.closest<HTMLElement>("a, button") ?? svg?.parentElement;
    if (!link) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const again = () => {
      if (!reduced.matches) setRedraws((n) => n + 1);
    };
    // A touch is a tap on the way to the shelf's page, not a pointer resting on it.
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType !== "touch") again();
    };
    const onFocus = () => {
      if (link.matches(":focus-visible")) again();
    };
    link.addEventListener("pointerenter", onEnter);
    link.addEventListener("focus", onFocus);
    return () => {
      link.removeEventListener("pointerenter", onEnter);
      link.removeEventListener("focus", onFocus);
    };
  }, [redrawOnHover]);

  useEffect(() => {
    if (!watch) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setGrown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setGrown(true);
        io.disconnect();
      },
      { threshold: 0.12 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [watch]);

  const shape = MOTIFS[motif];
  return (
    <svg
      ref={ref}
      viewBox="-1.1 -1.1 2.2 2.2"
      className={`motif-mark ${className}`}
      style={style}
      data-motif={motif}
      data-grow={redraws > 0 ? "again" : grow === "now" ? "on" : grow ? (grown ? "on" : "off") : undefined}
      data-sway={sway ? "" : undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      fill="none"
      stroke="currentColor"
      strokeWidth={shape.width}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g className="motif-body">
        {shape.strokes.map((s, i) => (
          <path key={`${redraws}-${i}`} d={s.d} pathLength={1} style={{ "--d": `${s.at}s` } as CSSProperties} />
        ))}
        {shape.dots.map((d, i) => (
          <circle
            key={`${redraws}-d${i}`}
            cx={d.x}
            cy={d.y}
            r={d.r}
            fill="currentColor"
            stroke="none"
            style={{ "--d": `${d.at}s` } as CSSProperties}
          />
        ))}
      </g>
    </svg>
  );
}
