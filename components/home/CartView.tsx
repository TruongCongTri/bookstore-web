"use client";

import { PageLink } from "@/components/transitions/PageLink";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cartLines, MAX_QTY, withQty } from "@/lib/cart";
import { useSiteData } from "@/components/providers/SiteData";
import { copy } from "@/lib/copy";
import { formatPrice, upper } from "@/lib/format";
import type { Book } from "@/lib/sanho/types";
import { hostOf } from "@/lib/site";
import { ConfirmRemove } from "./ConfirmRemove";
import { CoralMark } from "./CoralMark";
import { useHome, useHomeActions, useHomeStore } from "./store";
import { QtyMenu } from "./QtyMenu";

const SHIP_KEY = "sanho-ship";

/** The delivery area chosen last time, by its id (only shown once the cart has loaded, so never in the server's HTML). */
function savedShip(): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(SHIP_KEY);
  } catch {
    return null;
  }
}

/** A whole book about to go out of the cart (asked first): which, and what was pressed (in the summary or the pile). */
type Ask = { id: number; index: number; anchor: HTMLElement; from: "list" | "pile" };

/**
 * The cart page: on the left a card, San Hô's endpaper with its coral, where
 * the 3D scene stacks the chosen books one on another; on the right the
 * summary — each book with its quantity and a remove button, the subtotal,
 * delivery (San Hô's two flat rates) and the total. Pointing at a line pulls
 * that book out of the stack a little; pointing at a book in the stack does
 * too, and offers to take a copy out (−1) or the whole book. Taking out a
 * whole book of more than one copy asks first.
 */
export function CartView({
  books,
  cardRef,
  pileRef,
}: {
  books: Book[];
  /** The card the stage stacks the books on (it reads the card's place every frame). */
  cardRef: RefObject<HTMLDivElement | null>;
  /** What can be done to the book pointed at in the stack: the stage keeps it by that book's right end. */
  pileRef: RefObject<HTMLDivElement | null>;
}) {
  const store = useHomeStore();
  const actions = useHomeActions();
  const open = useHome((s) => s.cartView);
  const cart = useHome((s) => s.cart);
  const ready = useHome((s) => s.cartReady);
  const pick = useHome((s) => s.cartPick);
  const { checkout, site, legal } = useSiteData();
  const [shipId, setShip] = useState(savedShip);
  const [ask, setAsk] = useState<Ask | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The page itself is always there (hidden), so it can fade in; what's on it comes with the first visit.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  // Each time the cart opens, its coral is drawn afresh on the card (as the books drop onto it).
  const [opens, setOpens] = useState(open ? 1 : 0);
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setOpens((n) => n + 1);
    // Leaving the cart, nothing is asked any more.
    else if (ask) setAsk(null);
  }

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
  // The area chosen (the first, when the one saved is no longer offered), with its fee and how long it takes.
  const ship = checkout.shipping.find((o) => o.id === shipId) ?? checkout.shipping[0];
  const fee = ship?.fee ?? 0;

  const setQty = (id: number, qty: number) => store.set((s) => ({ cart: withQty(s.cart, id, qty) }));
  // A whole book out of the cart: straight away if it's one copy, else asked first (it stands out of the stack meanwhile).
  const removeLine = (l: (typeof lines)[number], anchor: HTMLElement, from: Ask["from"]) => {
    if (l.qty <= 1) {
      setQty(l.id, 0);
      return;
    }
    store.set({ cartAsk: l.index });
    setAsk({ id: l.id, index: l.index, anchor, from });
  };
  const closeAsk = useCallback(() => {
    setAsk(null);
    store.set({ cartAsk: -1 });
  }, [store]);
  const asked = ask ? lines.find((l) => l.id === ask.id) : undefined;
  // The book pointed at in the stack (or asked about from there): what can be done to it, by it.
  const picked = lines.find((l) => l.index === (ask?.from === "pile" ? ask.index : pick));
  const chooseShip = (next: string) => {
    setShip(next);
    try {
      localStorage.setItem(SHIP_KEY, next);
    } catch {
      /* private mode */
    }
  };

  return (
    <div ref={viewRef} className="cart-view" data-open={open ? "" : undefined} aria-hidden={!open} inert={!open}>
      {/* The stack's card, San Hô's endpaper: the books lie on it in 3D (drawn by the stage's canvas, above). */}
      <div ref={cardRef} className="cart-card endpaper" aria-hidden>
        {mounted && (
          <div className="cart-coral">
            <CoralMark key={opens} grow="now" />
          </div>
        )}
        <p className="t-label absolute left-3 top-3 text-[11px] md:left-4 md:top-4">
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
                onPointerEnter={(e) => e.pointerType === "mouse" && store.set({ cartHover: l.index, cartPick: -1 })}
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
                    onClick={(e) => removeLine(l, e.currentTarget, "list")}
                  >
                    ×
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <footer className="cart-foot">
            {legal.map((l, i) => (
              <span key={l.slug}>
                {i > 0 && <span aria-hidden> | </span>}
                <PageLink href={`/${l.slug}`}>{upper(l.label)}</PageLink>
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
                      <select value={ship?.id ?? ""} onChange={(e) => chooseShip(e.target.value)}>
                        {checkout.shipping.map((o) => (
                          <option key={o.id} value={o.id}>
                            {upper(o.label)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </dt>
                  <dd>
                    <span className="mr-3 opacity-60">{upper(ship?.deliveryTime ?? "")}</span>
                    {formatPrice(fee)}
                  </dd>
                </div>
                <div>
                  <dt>{upper(copy.cartPage.payment)}</dt>
                  <dd className="cart-note">{upper(checkout.payment.note)}</dd>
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
              <a className="cart-link mt-3 inline-block" href={site.storeUrl} target="_blank" rel="noopener noreferrer">
                {copy.cartPage.orderOnline(hostOf(site.storeUrl))}
              </a>
            </div>
          )}
        </section>
      )}

      {/* The book pointed at in the stack: a copy out, or the whole book (over the stage's canvas: in a portal). */}
      {open &&
        picked &&
        createPortal(
          <div ref={pileRef} className="pile-ctrl" data-ui data-pile-ctrl data-index={picked.index} style={{ visibility: "hidden" }}>
            {picked.qty > 1 && (
              <button
                type="button"
                className="pile-btn"
                aria-label={`${copy.cartPage.takeOne}: ${picked.book.title}`}
                onClick={() => setQty(picked.id, picked.qty - 1)}
              >
                −1
              </button>
            )}
            <button
              type="button"
              className="pile-btn"
              aria-label={`${copy.cartPage.remove}: ${picked.book.title}`}
              onClick={(e) => removeLine(picked, e.currentTarget, "pile")}
            >
              × {upper(copy.cartPage.remove)}
            </button>
          </div>,
          document.body,
        )}
      {ask && asked && (
        <ConfirmRemove
          anchor={ask.anchor}
          title={asked.book.title}
          qty={asked.qty}
          fallback={headingRef}
          onConfirm={() => {
            setQty(asked.id, 0);
            closeAsk();
          }}
          onClose={closeAsk}
        />
      )}
    </div>
  );
}
