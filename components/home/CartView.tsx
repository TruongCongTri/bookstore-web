"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { cartLines, MAX_QTY, withQty } from "@/lib/cart";
import { copy, footerLinks, SITE } from "@/lib/copy";
import { formatPrice, upper } from "@/lib/format";
import type { Book, RemoteImage } from "@/lib/sanho/types";
import { useHome, useHomeActions, useHomeStore } from "./store";
import { QtyMenu } from "./QtyMenu";

type Ship = keyof typeof copy.cartPage.shipping;
const SHIP_KEY = "sanho-ship";

/** The delivery area chosen last time (only shown once the cart has loaded, so never in the server's HTML). */
function savedShip(): Ship {
  try {
    const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(SHIP_KEY);
    return saved === "provinces" ? "provinces" : "hanoi";
  } catch {
    return "hanoi";
  }
}

/**
 * The cart page (Stripe Press's cart): on the left a card with an
 * illustration, where the 3D scene stacks the chosen books one on another;
 * on the right the summary — each book with its quantity and a remove
 * button, the subtotal, delivery (San Hô's two flat rates) and the total.
 * Pointing at a line pulls that book out of the stack a little.
 */
export function CartView({
  books,
  backdrop,
  cardRef,
}: {
  books: Book[];
  backdrop: RemoteImage | null;
  /** The card the stage stacks the books on (it reads the card's place every frame). */
  cardRef: RefObject<HTMLDivElement | null>;
}) {
  const store = useHomeStore();
  const actions = useHomeActions();
  const open = useHome((s) => s.cartView);
  const cart = useHome((s) => s.cart);
  const ready = useHome((s) => s.cartReady);
  const [ship, setShip] = useState<Ship>(savedShip);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The page itself is always there (hidden), so it can fade in; what's on it comes with the first visit.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  // Focus moves onto the page as it opens, and back to the cart button as it closes.
  const viewRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    const closing = wasOpen.current && !open;
    wasOpen.current = open;
    if (open) {
      headingRef.current?.focus({ preventScroll: true });
      return;
    }
    if (!closing) return;
    // Closed with the focus on the page (now inert, so it may already have fallen to the body).
    const at = document.activeElement;
    if (!at || at === document.body || viewRef.current?.contains(at)) {
      document.querySelector<HTMLElement>("[data-cart-button]")?.focus({ preventScroll: true });
    }
  }, [open]);

  const byId = useMemo(() => new Map(books.map((b, i) => [b.id, { book: b, index: i }])), [books]);
  const lines = cartLines(cart).flatMap((l) => {
    const hit = byId.get(l.id);
    return hit ? [{ ...l, ...hit }] : [];
  });
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const subtotal = lines.reduce((n, l) => n + l.qty * l.book.price, 0);
  const fee = copy.cartPage.shipping[ship].fee;

  const setQty = (id: number, qty: number) => store.set((s) => ({ cart: withQty(s.cart, id, qty) }));
  const chooseShip = (next: Ship) => {
    setShip(next);
    try {
      localStorage.setItem(SHIP_KEY, next);
    } catch {
      /* private mode */
    }
  };

  return (
    <div ref={viewRef} className="cart-view" data-open={open ? "" : undefined} aria-hidden={!open} inert={!open}>
      {/* The stack's card: the books stand on it in 3D (drawn by the stage's canvas, above). */}
      <div ref={cardRef} className="cart-card" aria-hidden>
        {mounted && backdrop && (
          <Image
            src={backdrop.src}
            alt=""
            fill
            sizes="60vw"
            className="object-cover"
            style={{ filter: "saturate(0.8) contrast(0.9) brightness(0.98)" }}
          />
        )}
        <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_45%,transparent_35%,rgb(0_0_0/0.28))]" />
        <p className="t-label absolute left-3 top-3 text-[11px] text-white/85 md:left-4 md:top-4">
          [ {copy.cartPage.stack} · {count} ]
        </p>
      </div>

      {mounted && (
        <section className="cart-col" data-ui data-lenis-prevent aria-labelledby="cart-heading">
          {/* Stays at the top while the lines scroll under it. */}
          <div className="cart-head">
            <h1 id="cart-heading" ref={headingRef} tabIndex={-1} className="cart-title t-display outline-none">
              {copy.cartPage.title}
            </h1>
            <div className="cart-rule" />
            <p className="t-label py-3 text-[11px]">[ {upper(copy.cartPage.summary)} ]</p>
          </div>

          {ready && lines.length === 0 && (
            <div className="cart-empty">
              <p>{copy.cartPage.empty}</p>
              <button type="button" className="cart-link" onClick={() => actions.closeCart()}>
                {copy.cartPage.browse} →
              </button>
            </div>
          )}

          <ul className="cart-lines">
            {lines.map((l) => (
              <li
                key={l.id}
                className="cart-line"
                onPointerEnter={(e) => e.pointerType === "mouse" && store.set({ cartHover: l.index })}
                onPointerLeave={() => store.get().cartHover === l.index && store.set({ cartHover: -1 })}
                onFocus={() => store.set({ cartHover: l.index })}
                onBlur={() => store.get().cartHover === l.index && store.set({ cartHover: -1 })}
              >
                <div className="cart-line-head">
                  <button type="button" className="cart-line-title" onClick={() => actions.closeCart(l.index)}>
                    {upper(l.book.title)}
                  </button>
                  <span className="cart-line-price">{formatPrice(l.qty * l.book.price)}</span>
                </div>
                {l.book.author && <p className="cart-line-author">{upper(l.book.author)}</p>}
                {l.book.comingSoon && <p className="cart-line-author">[ {upper(copy.cartPage.preorder)} ]</p>}
                <div className="cart-line-ctrl">
                  <QtyMenu
                    className="cart-qty-menu"
                    value={l.qty}
                    max={MAX_QTY}
                    label={`${copy.cartPage.quantity}: ${l.book.title}`}
                    onChange={(n) => setQty(l.id, n)}
                  />
                  <button
                    type="button"
                    className="cart-remove"
                    aria-label={`${copy.cartPage.remove}: ${l.book.title}`}
                    onClick={() => setQty(l.id, 0)}
                  >
                    ×
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <footer className="cart-foot">
            {footerLinks.map((l, i) => (
              <span key={l.href}>
                {i > 0 && <span aria-hidden> | </span>}
                <Link href={l.href}>{upper(l.label)}</Link>
              </span>
            ))}
          </footer>
          {/* The money and the way to pay stay at the bottom, however long the cart. */}
          {lines.length > 0 && (
            <div className="cart-pay">
              <div className="cart-rule" />
              <dl className="cart-totals">
                <div>
                  <dt>{upper(copy.cartPage.subtotal)}</dt>
                  <dd>{formatPrice(subtotal)}</dd>
                </div>
                <div>
                  <dt>
                    {upper(copy.cartPage.shipTo)}{" "}
                    <label className="cart-ship">
                      <span className="sr-only">{copy.cartPage.shipTo}</span>
                      <select value={ship} onChange={(e) => chooseShip(e.target.value as Ship)}>
                        {(Object.keys(copy.cartPage.shipping) as Ship[]).map((k) => (
                          <option key={k} value={k}>
                            {upper(copy.cartPage.shipping[k].label)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </dt>
                  <dd>
                    <span className="mr-3 opacity-60">{upper(copy.cartPage.shipping[ship].days)}</span>
                    {formatPrice(fee)}
                  </dd>
                </div>
                <div>
                  <dt>{upper(copy.cartPage.payment)}</dt>
                  <dd className="cart-note">{upper(copy.cartPage.paymentNote)}</dd>
                </div>
                <div className="cart-total">
                  <dt>{upper(copy.cartPage.total)}</dt>
                  <dd>{formatPrice(subtotal + fee)}</dd>
                </div>
              </dl>
              <div className="cart-rule" />
              <button type="button" disabled className="cart-checkout">
                {upper(copy.cartPage.checkout)}
              </button>
              <a className="cart-link mt-3 inline-block" href={SITE} target="_blank" rel="noopener noreferrer">
                {copy.cartPage.orderOnline}
              </a>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
