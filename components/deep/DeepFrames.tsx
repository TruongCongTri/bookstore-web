"use client";

import Image from "next/image";
import { useState, type CSSProperties } from "react";
import { CoralMark } from "@/components/home/CoralMark";
import { PageLink } from "@/components/transitions/PageLink";
import { copy } from "@/lib/copy";
import { formatDate, upper } from "@/lib/format";
import type { PostKind, RemoteImage } from "@/lib/sanho/types";
import { BLOG_PATH } from "@/lib/site";

/** A post as its frame shows it. */
export interface Frame {
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  kind: PostKind;
  minutes: number;
  image: RemoteImage | null;
}

const ORDER: PostKind[] = ["review", "event", "release", "promotion", "news"];

/**
 * The posts as a contact sheet: a frame each (its picture, its number on
 * the sheet, what it is and when, its title and opening), filtered by what
 * they are. A frame opens its post: the picture becomes the post's.
 */
export function DeepFrames({ frames }: { frames: Frame[] }) {
  const [kind, setKind] = useState<PostKind | null>(null);
  const kinds = ORDER.filter((k) => frames.some((f) => f.kind === k));
  const shown = kind ? frames.filter((f) => f.kind === kind) : frames;
  const count = (k: PostKind | null) => (k ? frames.filter((f) => f.kind === k).length : frames.length);

  return (
    <section className="deep-sheet shelf-pad" aria-labelledby="deep-sheet-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3 border-t border-on-night/35 pt-[9px]">
        <h2 id="deep-sheet-title" className="t-label text-[11px]">
          [ {shown.length} {upper(copy.blog.posts)} ]
        </h2>
        {kinds.length > 1 && (
          <div role="group" aria-label={copy.blog.filter} className="deep-chips">
            {[null, ...kinds].map((k) => (
              <button key={k ?? "all"} type="button" className="deep-chip t-label" aria-pressed={kind === k} onClick={() => setKind(k)}>
                {upper(k ? copy.blog.kinds[k] : copy.blog.all)} <span className="tabular-nums opacity-60">{count(k)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <ol className="deep-frames" key={kind ?? "all"}>
        {shown.map((f, i) => (
          <li key={f.slug} className="deep-frame" data-vt-frame={f.slug} style={{ "--i": Math.min(i, 9) } as CSSProperties}>
            <PageLink href={`${BLOG_PATH}/${f.slug}`} className="deep-frame-link">
              <div className="deep-frame-pic" data-vt-pic>
                {f.image ? (
                  <Image
                    src={f.image.src}
                    alt=""
                    fill
                    sizes="(max-width: 767px) 100vw, (max-width: 1199px) 50vw, 33vw"
                    className="object-cover"
                  />
                ) : (
                  <CoralMark className="deep-frame-mark" />
                )}
              </div>
              <p className="deep-frame-meta t-label">
                <span className="tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                <span>
                  {upper(copy.blog.kinds[f.kind])} · {formatDate(f.date)} · {f.minutes} {upper(copy.blog.minutes)}
                </span>
              </p>
              <h3 className="deep-frame-title" data-vt-title>
                {f.title}
              </h3>
              <p className="deep-frame-excerpt">{f.excerpt}</p>
              <span className="deep-frame-go t-label">{upper(copy.reviews.readMore)} →</span>
            </PageLink>
          </li>
        ))}
      </ol>
    </section>
  );
}
