"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef } from "react";
import gsap from "gsap";
import { copy } from "@/lib/copy";
import { formatPrice, upper } from "@/lib/format";
import { useQuery } from "@/components/providers/Query";
import { useSiteData } from "@/components/providers/SiteData";
import { bookDetailQuery } from "@/lib/api/browser";
import type { Book, RemoteImage } from "@/lib/sanho/types";
import { hostOf } from "@/lib/site";
import { useLenis } from "./SmoothScroll";
import { useHome, useHomeStore } from "./store";

function Spec({ label, value }: { label: string; value: string | number | null | undefined }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="flex items-baseline justify-between gap-6 border-b border-ink/15 py-2">
      <dt className="t-label text-ink-soft">{label}</dt>
      <dd className="text-right text-sm">{value}</dd>
    </div>
  );
}

function Page({ img, title, index }: { img: RemoteImage; title: string; index: number }) {
  const ratio = img.width && img.height ? img.width / img.height : 0.72;
  return (
    <figure
      data-page
      className="relative h-full shrink-0 overflow-hidden rounded-md bg-ink/5"
      style={{ aspectRatio: String(ratio) }}
    >
      <Image
        src={img.src}
        alt={img.alt || `${title} — ${index + 1}`}
        fill
        sizes="(max-width: 768px) 90vw, 60vw"
        className="object-contain"
        loading={index < 2 ? "eager" : "lazy"}
      />
    </figure>
  );
}

function Sheet({ book, onClose }: { book: Book; onClose: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const { site } = useSiteData();
  // The store's photos of the book come with its detail (fetched now if they aren't here yet).
  const detail = useQuery(bookDetailQuery(book.id)).data;
  const pages = [book.cover, ...(detail?.gallery ?? [])];

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    const root = rootRef.current;
    const tl = gsap.timeline();
    tl.fromTo(
      root,
      { clipPath: "inset(100% 0% 0% 0%)" },
      { clipPath: "inset(0% 0% 0% 0%)", duration: 0.8, ease: "expo.out" },
    ).fromTo(
      root?.querySelectorAll("[data-page]") ?? [],
      { y: 40, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.8, stagger: 0.06, ease: "power3.out" },
      0.15,
    );
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      // Keep keyboard focus inside the dialog.
      if (e.key === "Tab" && root) {
        const focusables = root.querySelectorAll<HTMLElement>("a,button,[tabindex]:not([tabindex='-1'])");
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      tl.kill();
      window.removeEventListener("keydown", onKey);
      previous?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  const size = book.dims.exact ? `${book.dims.w} × ${book.dims.h} cm` : null;

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${copy.lookInside}: ${book.title}`}
      data-lenis-prevent
      className="fixed inset-0 z-60 overflow-y-auto bg-surface text-ink"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between bg-surface/90 px-2 py-3 backdrop-blur md:px-4">
        <span className="t-label">[ {upper(copy.lookInside)} ]</span>
        <button ref={closeRef} type="button" onClick={onClose} className="t-label">
          [ X ] {upper(copy.close)}
        </button>
      </div>

      <div className="flex h-[58svh] gap-3 overflow-x-auto overscroll-x-contain px-2 pb-2 md:h-[64svh] md:gap-4 md:px-4">
        {pages.map((img, i) => (
          <Page key={`${img.src}-${i}`} img={img} title={book.title} index={i} />
        ))}
      </div>

      <div className="grid gap-10 px-2 pb-16 pt-8 md:grid-cols-[1.3fr_1fr] md:gap-16 md:px-4">
        <div>
          <h2 className="t-display text-[clamp(44px,6vw,96px)] leading-[0.95]">{book.title}</h2>
          {book.subtitle && <p className="t-serif mt-2 text-xl italic text-ink-soft md:text-2xl">{book.subtitle}</p>}
          {book.author && (
            <p className="mt-4 text-[15px]">
              <em className="font-serif">{copy.reviews.by}</em> <span className="font-mono uppercase">{book.author}</span>
            </p>
          )}
          {book.blurb && <p className="mt-6 max-w-[62ch] text-[15px] leading-relaxed text-ink/85">{book.blurb}</p>}
        </div>
        <div>
          <dl>
            <Spec label="Tác giả" value={book.author} />
            <Spec label="Dịch giả" value={book.translator} />
            <Spec label="Thể loại" value={book.genre ?? book.tag} />
            <Spec label="Số trang" value={book.pages} />
            <Spec label="Khổ sách" value={size} />
            <Spec label="Năm phát hành" value={book.year} />
            <Spec label="ISBN" value={book.isbn} />
            <Spec label="Giá" value={formatPrice(book.price)} />
          </dl>
          <a
            href={detail?.permalink ?? site.storeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pill mt-6 text-ink [--pill-hover-ink:var(--surface)]"
          >
            <span>+ Mua tại {hostOf(site.storeUrl)} +</span>
          </a>
        </div>
      </div>
    </div>
  );
}

export function LookInside({ books }: { books: Book[] }) {
  const index = useHome((s) => s.lookInside);
  const store = useHomeStore();
  const lenis = useLenis();
  const book = index === null ? null : books[index];
  const close = useCallback(() => store.set({ lookInside: null }), [store]);

  useEffect(() => {
    if (!book) return;
    lenis?.stop();
    return () => lenis?.start();
  }, [book, lenis]);

  if (!book) return null;
  return <Sheet key={book.id} book={book} onClose={close} />;
}
