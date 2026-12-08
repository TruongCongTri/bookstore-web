"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

type Rgba = [number, number, number, number];

const alphaOf = (a: string | undefined) => (a === undefined ? 1 : a.endsWith("%") ? parseFloat(a) / 100 : parseFloat(a));

let probe: CanvasRenderingContext2D | null = null;

/** A computed CSS colour as [r, g, b] 0–255 and alpha 0–1 (`rgb()`, `color(srgb …)`, else read off a canvas). */
function parseColor(css: string): Rgba | null {
  const s = css.trim();
  let m = s.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
  if (m) return [+m[1], +m[2], +m[3], alphaOf(m[4])];
  m = s.match(/^color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/);
  if (m) return [+m[1] * 255, +m[2] * 255, +m[3] * 255, alphaOf(m[4])];
  // Any other notation: let a canvas pixel resolve it.
  probe ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  if (!probe) return null;
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = s;
  probe.fillRect(0, 0, 1, 1);
  const d = probe.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2], d[3] / 255];
}

/**
 * The colour behind `el` as it shows: the first solid background up the
 * tree with any see-through ones (a row's hover tint, a translucent card)
 * laid over it — always solid, so the list over it never shows through.
 */
function backgroundOf(el: Element | null): Rgba {
  const tints: Rgba[] = [];
  let base: Rgba | null = null;
  for (let n = el; n && !base; n = n.parentElement) {
    const c = parseColor(getComputedStyle(n).backgroundColor);
    if (!c || c[3] <= 0.001) continue;
    if (c[3] >= 0.999) base = c;
    else tints.push(c);
  }
  if (!base) {
    // Nothing solid up the tree: the page's own surface colour.
    const surface = getComputedStyle(document.documentElement).getPropertyValue("--surface");
    base = (surface && parseColor(surface)) || [255, 255, 255, 1];
  }
  let [r, g, b] = base;
  for (let i = tints.length - 1; i >= 0; i--) {
    const [tr, tg, tb, ta] = tints[i];
    r += (tr - r) * ta;
    g += (tg - g) * ta;
    b += (tb - b) * ta;
  }
  return [r, g, b, 1];
}

/** The list's background: the area's colour, a touch towards its ink so it reads as lying over it. */
function listBackground(button: HTMLElement): string {
  const [r, g, b] = backgroundOf(button);
  const ink = parseColor(getComputedStyle(button).color) ?? [0, 0, 0, 1];
  const k = 0.07;
  const mix = (a: number, c: number) => Math.round(a + (c - a) * k);
  return `rgb(${mix(r, ink[0])} ${mix(g, ink[1])} ${mix(b, ink[2])})`;
}

/**
 * A quantity picker: the number with a caret, opening a list of 1…`max`
 * under it (above it when there's no room). The list takes the colours of
 * where it was opened — that spot's ink and background — so it belongs to a
 * dark row as much as to the page. Keyboard: Enter/Space/↓/↑ open, ↑/↓
 * move, Home/End jump, Enter picks, Esc or Tab closes.
 */
export function QtyMenu({
  value,
  max = 10,
  onChange,
  label,
  className = "",
}: {
  value: number;
  max?: number;
  onChange: (n: number) => void;
  label: string;
  className?: string;
}) {
  const options = Array.from({ length: Math.max(max, value) }, (_, i) => i + 1);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(value - 1);
  const [place, setPlace] = useState<CSSProperties>({});
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const show = () => {
    const b = buttonRef.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    const rows = Math.min(options.length, 8);
    const h = rows * 30 + 10;
    const below = window.innerHeight - r.bottom > h + 12 || r.top < h + 12;
    setPlace({
      left: Math.max(8, Math.min(r.left - 6, window.innerWidth - 80)),
      ...(below ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }),
      minWidth: Math.max(56, r.width + 12),
      color: getComputedStyle(b).color,
      ["--qm-bg" as string]: listBackground(b),
      transformOrigin: below ? "top left" : "bottom left",
    });
    setActive(value - 1);
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };
  const pick = (n: number) => {
    close();
    if (n !== value) onChange(n);
  };

  useLayoutEffect(() => {
    if (open) listRef.current?.focus();
  }, [open]);

  // A press elsewhere, a scroll or a resize puts it away.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!listRef.current?.contains(t) && !buttonRef.current?.contains(t)) close(false);
    };
    const away = () => close(false);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("wheel", away, { passive: true });
    window.addEventListener("resize", away);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("wheel", away);
      window.removeEventListener("resize", away);
    };
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const onListKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    const last = options.length - 1;
    const move = (to: number) => {
      e.preventDefault();
      setActive(Math.max(0, Math.min(last, to)));
    };
    if (e.key === "ArrowDown") move(active + 1);
    else if (e.key === "ArrowUp") move(active - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(last);
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(options[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") close(false);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`qty-menu ${className}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${value}`}
        data-open={open ? "" : undefined}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          if (open) close();
          else show();
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show();
          }
        }}
      >
        <span className="qty-menu-value">{value}</span>
        <svg viewBox="0 0 10 6" aria-hidden className="qty-menu-caret">
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      </button>
      {open &&
        createPortal(
          <ul
            ref={listRef}
            role="listbox"
            tabIndex={-1}
            aria-label={label}
            aria-activedescendant={`qty-opt-${active}`}
            className="qty-menu-list"
            data-ui
            style={place}
            onKeyDown={onListKey}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {options.map((n, i) => (
              <li
                key={n}
                id={`qty-opt-${i}`}
                data-i={i}
                role="option"
                aria-selected={n === value}
                data-active={i === active ? "" : undefined}
                onPointerEnter={() => setActive(i)}
                onClick={(e) => {
                  e.stopPropagation();
                  pick(n);
                }}
              >
                <span>{n}</span>
                {n === value && <span aria-hidden>●</span>}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
}
