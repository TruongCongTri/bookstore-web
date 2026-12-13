/*
 * The cart as this browser keeps it (localStorage): book ids, one entry per
 * copy (see cart.ts for its lines). The home page's store holds it while
 * that page is open and writes it back on every change; the shelves' pages
 * add to it here. A change is announced to this tab (an event) and to other
 * tabs (the browser's storage event), so a cart count can follow it.
 */

import { addCopies } from "./cart";

export const CART_KEY = "sanho-cart";
const CHANGED = "sanho-cart-change";

/** The saved cart (empty when there is none, or it can't be read). */
export function readCart(): number[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(CART_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id): id is number => typeof id === "number") : [];
  } catch {
    return [];
  }
}

export function writeCart(ids: readonly number[]) {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(ids));
  } catch {
    /* private mode: the cart lasts as long as the page */
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** `n` more copies of book `id` (one by default; its line held to MAX_QTY). */
export function addToCart(id: number, n = 1) {
  writeCart(addCopies(readCart(), id, n));
}

/** Calls `listener` whenever the cart changes, in this tab or another; returns the unsubscribe. */
export function onCartChange(listener: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === CART_KEY || e.key === null) listener();
  };
  window.addEventListener(CHANGED, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGED, listener);
    window.removeEventListener("storage", onStorage);
  };
}
