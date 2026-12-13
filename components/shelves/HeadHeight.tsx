"use client";

import { useEffect, useRef } from "react";
import { afterTransition } from "@/lib/pageTransition";

/** How many bars are measuring (a page left is hidden as the next comes in, and each page has one). */
let measuring = 0;

/**
 * The shelves' pages' bar sticks to the top, and its height changes with
 * the width (the shelves' tabs wrap): kept as `--shelf-head-h`, so what is
 * scrolled to (#shelf-books) and the 3D shelves fit under it.
 *
 * It is on `<html>`, so each change restyles the whole document (a frame's
 * worth of work on a big page, in the middle of a page transition). So it is
 * written only when it changes, and kept from one page's bar to the next's
 * (usually the same height) instead of cleared and set again.
 */
export function HeadHeight() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const head = ref.current?.closest("header");
    if (!head) return;
    const root = document.documentElement;
    measuring++;
    const ro = new ResizeObserver(() => {
      const h = `${head.offsetHeight}px`;
      if (root.style.getPropertyValue("--shelf-head-h") !== h) root.style.setProperty("--shelf-head-h", h);
    });
    ro.observe(head);
    return () => {
      ro.disconnect();
      measuring--;
      // Cleared once no bar is left (another page's may be coming in the same commit), and not mid-transition.
      void afterTransition().then(() => {
        if (!measuring) root.style.removeProperty("--shelf-head-h");
      });
    };
  }, []);
  return <span ref={ref} hidden />;
}
