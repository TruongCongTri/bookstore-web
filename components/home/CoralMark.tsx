"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { MARK_ARM, MARK_DOT, MARK_WIDTH } from "@/lib/coralMark";

/** When each of an arm's strokes starts growing (s): the two long strokes first, then the V, then the fork and twig. */
const GROW_AT = [0, 0.42, 0.06, 0.48, 0.24, 0.3];
const ARMS = [0, 90, 180, 270];

/**
 * The San Hô mark — the coral printed on the books' endpapers — drawn in
 * `currentColor`. `grow`: it draws itself on, branch by branch from the
 * centre out, as coral grows — the first time it comes into view, or with
 * "now" as soon as it is on the page (from the server's HTML, before any
 * script); `sway`: it rocks slowly, as in a current. `label` makes it an image
 * with that name (otherwise it is decoration, hidden from screen readers).
 */
export function CoralMark({
  className = "",
  grow = false,
  sway = false,
  label,
}: {
  className?: string;
  grow?: boolean | "now";
  sway?: boolean;
  label?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [grown, setGrown] = useState(false);
  const watch = grow === true;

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

  return (
    <svg
      ref={ref}
      viewBox="-1.1 -1.1 2.2 2.2"
      className={`coral-mark ${className}`}
      data-grow={grow === "now" ? "on" : grow ? (grown ? "on" : "off") : undefined}
      data-sway={sway ? "" : undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      fill="none"
      stroke="currentColor"
      strokeWidth={MARK_WIDTH}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g className="coral-mark-body">
        {ARMS.map((deg, k) => (
          <g key={deg} transform={`rotate(${deg})`}>
            {MARK_ARM.map(([x0, y0, qx, qy, x1, y1], i) => (
              <path key={i} d={`M${x0} ${y0}Q${qx} ${qy} ${x1} ${y1}`} pathLength={1} style={{ "--d": `${GROW_AT[i] + k * 0.07}s` } as CSSProperties} />
            ))}
            <circle cx={MARK_DOT.x} cy={MARK_DOT.y} r={MARK_DOT.r} fill="currentColor" stroke="none" style={{ "--d": `${0.95 + k * 0.07}s` } as CSSProperties} />
          </g>
        ))}
      </g>
    </svg>
  );
}
