"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useCartInAir } from "@/lib/cartFlight";
import { onCartChange, readCart } from "@/lib/cartStorage";
import { copy } from "@/lib/copy";
import { upper } from "@/lib/format";
import { markReturn } from "@/lib/returnTo";

const countCart = () => readCart().length;
const none = () => 0;

/**
 * "[ GIỎ HÀNG n ]" on the shelves' pages: the books added from their shelves
 * (in coral once there is something in it), to the cart page — Esc there
 * comes back here.
 */
export function CartLink({ backTitle }: { backTitle: string }) {
  const count = useSyncExternalStore(onCartChange, countCart, none);
  // Copies on their way in (lib/cartFlight.ts) are counted as they land.
  const inAir = useCartInAir();
  const shown = Math.max(0, count - inAir);
  return (
    <Link
      href="/cart"
      data-cart-target
      aria-label={`${copy.cartPage.open}: ${count}`}
      className={`t-label inline-block px-1 py-0.5 transition-colors duration-300 ${shown > 0 ? "bg-coral text-on-coral" : "underline-offset-4 hover:underline"}`}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        markReturn({
          href: `${window.location.pathname}${window.location.search}`,
          title: backTitle,
          y: window.scrollY,
          shelf: null,
          book: null,
        });
      }}
    >
      [ {upper(copy.cart)} <span className="tabular-nums">{shown}</span> ]
    </Link>
  );
}
