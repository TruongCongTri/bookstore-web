/*
 * A book put into the cart flies there: a copy of it comes off the book on
 * screen and arcs up into the "[ GIỎ HÀNG n ]" button, shrinking as it goes;
 * the button takes it with a little bump. Several copies go one after
 * another (three at most; the last carries the rest). The cart itself has
 * the books at once: only its count, as shown, waits for each copy to land
 * (`useCartInAir`), so the number goes up as they arrive.
 */
import { useSyncExternalStore } from "react";
import gsap from "gsap";

type Rect = { x: number; y: number; w: number; h: number };

let inAir = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** How many copies are on their way to the cart (a cart count shows that many fewer until they land). */
export function useCartInAir(): number {
  return useSyncExternalStore(
    subscribe,
    () => inAir,
    () => 0,
  );
}

/** The cart button showing on this page (a hidden page's stays out of it). */
function cartButton(): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>("[data-cart-target]")) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && el.checkVisibility({ checkVisibilityCSS: true })) return el;
  }
  return null;
}

const FLIGHT_S = 0.78;
const BETWEEN_S = 0.11;

/**
 * Sends `copies` of a book to the cart, from where it shows (`from`, CSS px
 * in the viewport): drawn from `picture` (the 3D book's own cover) or else
 * loaded from `src`, `aspect` wide for its height. Nothing flies when motion
 * is unwelcome, or there's no cart button on screen to fly to.
 */
export function flyToCart({
  from,
  picture,
  src,
  aspect,
  copies,
}: {
  from: Rect;
  picture: HTMLCanvasElement | null;
  src: string | null;
  aspect: number;
  copies: number;
}) {
  if (copies < 1 || !(picture || src)) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const found = cartButton();
  if (!found) return;
  const to: HTMLElement = found;
  const flyers = Math.min(copies, 3);
  inAir += copies;
  emit();
  for (let k = 0; k < flyers; k++) launch(k, k < flyers - 1 ? 1 : copies - (flyers - 1));

  function launch(k: number, carries: number) {
    // As large as the book shows (a little less), its cover drawn on it.
    const h0 = Math.min(Math.max(from.h * 0.55, 56), 240);
    const w0 = h0 * Math.min(Math.max(aspect, 0.45), 1.2);
    const el = document.createElement("div");
    el.className = "cart-flyer";
    el.setAttribute("aria-hidden", "true");
    el.style.width = `${w0}px`;
    el.style.height = `${h0}px`;
    if (picture) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const c = document.createElement("canvas");
      c.width = Math.round(w0 * dpr);
      c.height = Math.round(h0 * dpr);
      c.getContext("2d")?.drawImage(picture, 0, 0, c.width, c.height);
      el.append(c);
    } else if (src) {
      const img = document.createElement("img");
      img.src = src;
      img.alt = "";
      el.append(img);
    }
    document.body.append(el);

    // Up off the book, then over and down into the button: a curve whose handle sits above the button, near the
    // book's side of it.
    const sx = from.x + from.w / 2 + k * 7;
    const sy = from.y + from.h / 2 - k * 5;
    const end = to.getBoundingClientRect();
    const ex = end.left + end.width / 2;
    const ey = end.top + end.height / 2;
    const cx = sx + (ex - sx) * 0.18;
    const cy = Math.min(sy, ey) - Math.max(50, Math.abs(ex - sx) * 0.12);
    const s1 = Math.max(0.06, (end.height * 0.9) / h0);
    const turn = (ex >= sx ? 1 : -1) * (14 + k * 6);
    const state = { p: 0 };
    let landed = false;
    const land = () => {
      if (landed) return;
      landed = true;
      el.remove();
      inAir = Math.max(0, inAir - carries);
      emit();
      to.animate([{ transform: "scale(1)" }, { transform: "scale(1.16)" }, { transform: "scale(1)" }], {
        duration: 360,
        easing: "cubic-bezier(0.3, 1.5, 0.5, 1)",
      });
    };
    const place = () => {
      const p = state.p;
      const q = 1 - p;
      const x = q * q * sx + 2 * q * p * cx + p * p * ex;
      const y = q * q * sy + 2 * q * p * cy + p * p * ey;
      const scale = 1 + (s1 - 1) * p * p;
      el.style.transform = `translate3d(${(x - w0 / 2).toFixed(1)}px, ${(y - h0 / 2).toFixed(1)}px, 0) rotate(${(turn * p).toFixed(2)}deg) scale(${scale.toFixed(4)})`;
      el.style.opacity = String(Math.min(1, p / 0.08, (1 - p) / 0.1));
    };
    place();
    gsap.to(state, { p: 1, duration: FLIGHT_S, delay: k * BETWEEN_S, ease: "power1.inOut", onUpdate: place, onComplete: land });
    // A hidden tab draws no frames: the count mustn't wait on them.
    window.setTimeout(land, (FLIGHT_S + k * BETWEEN_S) * 1000 + 600);
  }
}
