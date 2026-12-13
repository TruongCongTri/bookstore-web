"use client";

import { useLayoutEffect, type ReactNode } from "react";
import { CustomCursor } from "@/components/home/CustomCursor";
import { ScrollBar } from "@/components/home/ScrollBar";
import { SmoothScroll } from "@/components/home/SmoothScroll";
import { takeReturn } from "@/lib/returnTo";

/**
 * The shelves' pages scroll as the home page does: smoothly (Lenis), with
 * its scrollbar and cursor for mouse users. Where a page is scrolled to is
 * left to the browser and the router (the home page places itself).
 */
export function ShelfScroll({ children }: { children: ReactNode }) {
  return (
    <SmoothScroll restore>
      {children}
      <ScrollBar />
      <CustomCursor />
    </SmoothScroll>
  );
}

/**
 * Back on a shelves' page from a book (or the cart) opened on it: the page
 * where it was scrolled to. Placed after the page's content, so the shelves
 * on it have already read which book to choose again.
 */
export function ReturnHere() {
  useLayoutEffect(() => {
    const mark = takeReturn(`${window.location.pathname}${window.location.search}`);
    if (mark && mark.y !== null) window.scrollTo(0, mark.y);
  }, []);
  return null;
}
