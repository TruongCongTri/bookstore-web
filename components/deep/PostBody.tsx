import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { PageLink } from "@/components/transitions/PageLink";
import type { PostBlock, PostInline } from "@/lib/sanho/types";

/** Where a link of the post's goes on this site (lib/sanho/postLinks.ts), or null to leave it a link out. */
type Here = (href: string) => string | null;

/**
 * A post's body (lib/sanho/postBody.ts), set for reading: each block
 * develops in, soft to sharp, one after another as the page opens. San
 * Hô's own pages it links to open here; links elsewhere open in a new tab.
 */
export function PostBody({ blocks, here }: { blocks: PostBlock[]; here: Here }) {
  return (
    <div className="review-body">
      {blocks.map((b, i) => (
        <Block key={i} block={b} here={here} style={{ "--i": Math.min(i, 10) } as CSSProperties} />
      ))}
    </div>
  );
}

function Block({ block: b, here, style }: { block: PostBlock; here: Here; style: CSSProperties }) {
  const run = (c: PostInline[]) => <Inlines c={c} here={here} />;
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

function Inlines({ c, here }: { c: PostInline[]; here: Here }): ReactNode {
  return c.map((n, i) => {
    if (typeof n === "string") return n;
    if (n.t === "br") return <br key={i} />;
    const inner = <Inlines c={n.c} here={here} />;
    if (n.t !== "a") return n.t === "b" ? <strong key={i}>{inner}</strong> : <em key={i}>{inner}</em>;
    const local = here(n.href);
    if (local?.startsWith("/book/")) {
      return (
        <Link key={i} href={local}>
          {inner}
        </Link>
      );
    }
    if (local) {
      return (
        <PageLink key={i} href={local}>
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
