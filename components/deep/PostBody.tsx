import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { PageLink } from "@/components/transitions/PageLink";
import { refHref } from "@/lib/sanho/postLinks";
import type { PostBlock, PostInline } from "@/lib/sanho/types";

/**
 * A post's body (`GET /store/posts/{slug}`), set for reading: each block develops
 * in, soft to sharp, one after another as the page opens. Links to what the
 * site has too (those the API gives a `ref`) open here; links elsewhere open
 * in a new tab.
 */
export function PostBody({ blocks }: { blocks: PostBlock[] }) {
  return (
    <div className="review-body">
      {blocks.map((b, i) => (
        <Block key={i} block={b} style={{ "--i": Math.min(i, 10) } as CSSProperties} />
      ))}
    </div>
  );
}

function Block({ block: b, style }: { block: PostBlock; style: CSSProperties }) {
  const run = (c: PostInline[]) => <Inlines c={c} />;
  switch (b.t) {
    case "p":
      return <p style={style}>{run(b.c)}</p>;
    case "h":
      return b.minor ? <h3 style={style}>{run(b.c)}</h3> : <h2 style={style}>{run(b.c)}</h2>;
    case "list": {
      const items = b.items.map((c, i) => <li key={i}>{run(c)}</li>);
      return b.ordered ? <ol style={style}>{items}</ol> : <ul style={style}>{items}</ul>;
    }
    case "quote":
      return (
        <blockquote style={style}>
          {b.c.map((c, i) => (
            <p key={i}>{run(c)}</p>
          ))}
        </blockquote>
      );
    case "figure": {
      const { image, caption } = b;
      return (
        <figure style={style}>
          <Image
            src={image.src}
            alt={image.alt}
            width={image.width || 1200}
            height={image.height || 800}
            sizes="(max-width: 767px) 100vw, 760px"
            style={{ width: "100%", height: "auto" }}
          />
          {caption.length > 0 && <figcaption>{run(caption)}</figcaption>}
        </figure>
      );
    }
    case "audio":
      return <audio style={style} className="review-audio" controls preload="none" src={b.src} />;
  }
}

function Inlines({ c }: { c: PostInline[] }): ReactNode {
  return c.map((n, i) => {
    if (typeof n === "string") return n;
    if (n.t === "br") return <br key={i} />;
    const inner = <Inlines c={n.c} />;
    if (n.t !== "a") return n.t === "b" ? <strong key={i}>{inner}</strong> : <em key={i}>{inner}</em>;
    // A book opens in the 3D shelf (its own transition); the site's other pages cross over as pages do.
    if (n.ref?.type === "book") {
      return (
        <Link key={i} href={refHref(n.ref)}>
          {inner}
        </Link>
      );
    }
    if (n.ref) {
      return (
        <PageLink key={i} href={refHref(n.ref)}>
          {inner}
        </PageLink>
      );
    }
    return n.href.startsWith("mailto:") ? (
      <a key={i} href={n.href}>
        {inner}
      </a>
    ) : (
      <a key={i} href={n.href} target="_blank" rel="noopener noreferrer">
        {inner}
      </a>
    );
  });
}
