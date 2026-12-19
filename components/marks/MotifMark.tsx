"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { weakDevice } from "@/components/three/quality";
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
   * Grow as one picture, uncovered from its centre out, not stroke by stroke:
   * for a large mark behind a section (a corner's coral, the shelf's reef).
   * Drawing strokes on repaints the whole mark every frame, most of a frame's
   * time at that size; this draws it once and changes only what hides it
   * (see "Growing whole" in globals.css). Not with `redrawOnHover`.
   */
  whole?: boolean;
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

/** A whole mark's growth, each time it begins: under way, with a hard edge or a soft one, then over. */
type Uncover = "hard" | "soft" | "done";

/**
 * One of the reef's creatures (lib/motifs.ts) — the San Hô coral or a
 * shelf's own — drawn in `currentColor`.
 */
export function MotifMark({
  motif,
  className = "",
  style,
  grow = false,
  whole = false,
  redrawOnHover = false,
  sway = false,
  label,
}: MotifMarkProps) {
  const ref = useRef<SVGSVGElement>(null);
  const [grown, setGrown] = useState(false);
  const [uncover, setUncover] = useState<Uncover | null>(null);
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
        // The edge is settled as the growth begins, and kept: changing it would start the growth over.
        if (whole) setUncover(weakDevice() ? "hard" : "soft");
        io.disconnect();
      },
      { threshold: 0.12 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      // Switched off (a shelf's reef, when the shelf goes): the next time, it grows from nothing again.
      if (whole) {
        setGrown(false);
        setUncover(null);
      }
    };
  }, [watch, whole]);

  // A whole mark, once it has grown, is an ordinary part of the page again (no layer of its own to keep).
  const uncovering = whole && (grow === "now" ? uncover === null : uncover === "hard" || uncover === "soft");
  useEffect(() => {
    if (!uncovering) return;
    const growth = ref.current?.getAnimations?.().find((a) => (a as CSSAnimation).animationName?.startsWith("mark-uncover"));
    // No growth to wait for: it has run already (one that grew as the page started), or nothing moves here
    // (reduced motion).
    const over: Promise<unknown> = growth?.finished ?? Promise.resolve();
    let current = true;
    over.then(
      () => current && setUncover("done"),
      // Cut short (the mark switched off, or gone): nothing to do.
      () => {},
    );
    return () => {
      current = false;
    };
  }, [uncovering]);

  // "off" till it comes into view; then its edge; then nothing, as where it cannot be watched for at all.
  const waiting = uncover ?? (grown ? undefined : "off");

  const shape = MOTIFS[motif];
  return (
    <svg
      ref={ref}
      viewBox="-1.1 -1.1 2.2 2.2"
      className={`motif-mark ${className}`}
      style={style}
      data-motif={motif}
      data-grow={whole ? undefined : redraws > 0 ? "again" : grow === "now" ? "on" : grow ? (grown ? "on" : "off") : undefined}
      data-whole={whole && grow && uncover !== "done" ? (grow === "now" ? "hard" : waiting) : undefined}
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
          <path key={`${redraws}-${i}`} d={s.d} pathLength={1} style={whole ? undefined : ({ "--d": `${s.at}s` } as CSSProperties)} />
        ))}
        {shape.dots.map((d, i) => (
          <circle
            key={`${redraws}-d${i}`}
            cx={d.x}
            cy={d.y}
            r={d.r}
            fill="currentColor"
            stroke="none"
            style={whole ? undefined : ({ "--d": `${d.at}s` } as CSSProperties)}
          />
        ))}
      </g>
    </svg>
  );
}
