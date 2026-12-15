/*
 * A San Hô blog post's body, from WordPress's HTML to the few things the
 * review page sets: paragraphs, headings, lists, quotes, pictures with their
 * captions, and a recording. Only those survive, as data rendered as React
 * elements (never as HTML): no scripts, frames, styles or classes, no
 * pictures from anywhere but sanhobooks.com's uploads, and links only to
 * http(s) and mailto addresses. Posts pasted in from Facebook and from the
 * press (wrappers, emoji as pictures, ad beacons) come out as their text.
 */
import { composedUpload, decodeEntities, htmlToText, normalizePost, type RawPost } from "./normalize";
import type { PostBlock, PostImage, PostInline, PostKind } from "@/lib/api/contracts";
import type { BlogRecord as BlogPost } from "../records";

const ORIGIN = "https://sanhobooks.com";

/* ------------------------------------------------------------------ */
/* HTML → a tree (forgiving, as a browser is)                          */
/* ------------------------------------------------------------------ */

interface El {
  tag: string;
  attrs: Record<string, string>;
  kids: Node[];
}
type Node = El | string;

const VOID = new Set(["img", "br", "hr", "source", "input", "meta", "link", "wbr", "col", "area", "embed", "track", "param"]);
/** Elements dropped with everything in them. */
const DROP = new Set([
  "script",
  "style",
  "iframe",
  "noscript",
  "svg",
  "math",
  "object",
  "video",
  "canvas",
  "form",
  "button",
  "select",
  "textarea",
  "template",
  "head",
  "title",
]);
const BLOCK = new Set([
  "p",
  "div",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "blockquote",
  "figure",
  "figcaption",
  "table",
  "thead",
  "tbody",
  "tr",
  "td",
  "th",
  "section",
  "article",
  "header",
  "footer",
  "aside",
  "main",
  "nav",
  "pre",
  "hr",
  "dl",
  "dt",
  "dd",
  "center",
  "address",
  "details",
  "summary",
  "audio",
]);
/** What a list item, a quote or a cell holds on to: a paragraph opened inside one closes no paragraph outside it. */
const SCOPE = new Set(["li", "blockquote", "td", "th", "figure", "div", "section", "article"]);

const TOKEN = /<!--[\s\S]*?-->|<![^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|</g;
const ATTR = /([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function parseAttrs(src: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of src.matchAll(ATTR)) attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  return attrs;
}

function parseTree(html: string): El {
  const root: El = { tag: "#root", attrs: {}, kids: [] };
  const stack: El[] = [root];
  const top = () => stack[stack.length - 1];
  /** Closes the nearest open `tag` (and what is open inside it), stopping at `fence`. */
  const closeOpen = (tag: string, fence?: Set<string>) => {
    for (let i = stack.length - 1; i > 0; i--) {
      if (stack[i].tag === tag) {
        stack.length = i;
        return;
      }
      if (fence?.has(stack[i].tag)) return;
    }
  };
  let skipping: string | null = null;
  let skipDepth = 0;
  for (const m of html.matchAll(TOKEN)) {
    const [whole, close, rawTag, rest = "", text] = m;
    if (!rawTag) {
      // Text (a stray "<" too); comments and doctypes are dropped.
      if (!skipping && (text !== undefined || whole === "<")) top().kids.push(text ?? "<");
      continue;
    }
    const tag = rawTag.toLowerCase();
    const selfClosing = /\/\s*$/.test(rest);
    if (skipping) {
      if (tag === skipping) skipDepth += close ? -1 : selfClosing ? 0 : 1;
      if (skipDepth === 0) skipping = null;
      continue;
    }
    if (close) {
      closeOpen(tag);
      continue;
    }
    if (DROP.has(tag)) {
      if (!selfClosing) {
        skipping = tag;
        skipDepth = 1;
      }
      continue;
    }
    if (BLOCK.has(tag)) closeOpen("p", SCOPE);
    if (tag === "li") closeOpen("li", new Set(["ul", "ol"]));
    const el: El = { tag, attrs: parseAttrs(rest), kids: [] };
    top().kids.push(el);
    if (!VOID.has(tag) && !selfClosing) stack.push(el);
  }
  return root;
}

/* ------------------------------------------------------------------ */
/* Addresses                                                           */
/* ------------------------------------------------------------------ */

const isSanHo = (host: string) => host === "sanhobooks.com" || host === "www.sanhobooks.com";

/** A link's address, made absolute, if it may be one (http(s) or mailto), without tracking parameters. */
function safeHref(raw: string | undefined): string | null {
  const v = raw?.trim();
  if (!v || v.startsWith("#")) return null;
  try {
    const u = new URL(v, `${ORIGIN}/`);
    if (u.protocol === "mailto:") return u.href;
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (isSanHo(u.hostname)) {
      u.protocol = "https:";
      u.hostname = "sanhobooks.com";
    }
    for (const key of [...u.searchParams.keys()]) if (key === "fbclid" || key.startsWith("utm_")) u.searchParams.delete(key);
    return u.href;
  } catch {
    return null;
  }
}

/** A file in sanhobooks.com's uploads (pictures, recordings), as an https address; anything else is null. */
function uploadSrc(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim(), `${ORIGIN}/`);
    if (!isSanHo(u.hostname) || !u.pathname.startsWith("/wp-content/uploads/")) return null;
    return composedUpload(`${ORIGIN}${u.pathname}`);
  } catch {
    return null;
  }
}

const num = (v: string | undefined) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** A picture worth setting on its own: an upload of some size (not an emoji, a spacer or a beacon). */
function pictureOf(img: El): PostImage | null {
  const src = uploadSrc(img.attrs.src);
  if (!src) return null;
  let width = num(img.attrs.width);
  let height = num(img.attrs.height);
  if ((width && width < 120) || (height && height < 120)) return null;
  // The largest rendition up to 1600 px wide, from the srcset (the src is often a thumbnail).
  let best = { src, w: width };
  for (const part of (img.attrs.srcset ?? "").split(",")) {
    const [url, w] = part.trim().split(/\s+/);
    const candidate = uploadSrc(url);
    const cw = num(w?.replace(/w$/, ""));
    if (candidate && cw > best.w && cw <= 1600) best = { src: candidate, w: cw };
  }
  if (best.src !== src && width && height) {
    height = Math.round((height * best.w) / width);
    width = best.w;
  }
  return { src: best.src, width, height, alt: (img.attrs.alt ?? "").trim() };
}

/* ------------------------------------------------------------------ */
/* Running text                                                        */
/* ------------------------------------------------------------------ */

function inlines(nodes: Node[]): PostInline[] {
  const out: PostInline[] = [];
  for (const n of nodes) {
    if (typeof n === "string") {
      out.push(decodeEntities(n));
      continue;
    }
    switch (n.tag) {
      case "strong":
      case "b":
        out.push({ t: "b", c: inlines(n.kids) });
        break;
      case "em":
      case "i":
      case "cite":
        out.push({ t: "i", c: inlines(n.kids) });
        break;
      case "a": {
        const href = safeHref(n.attrs.href);
        const c = inlines(n.kids);
        if (href) out.push({ t: "a", href, c });
        else out.push(...c);
        break;
      }
      case "br":
        out.push({ t: "br" });
        break;
      case "img":
        // Facebook's emoji come as little pictures: their character is in the alt.
        if (!pictureOf(n) && n.attrs.alt && n.attrs.alt.length <= 4) out.push(n.attrs.alt);
        break;
      default:
        out.push(...inlines(n.kids));
    }
  }
  return out;
}

const textOf = (c: PostInline[]): string => c.map((n) => (typeof n === "string" ? n : n.t === "br" ? "\n" : textOf(n.c))).join("");

/**
 * Collapses white space as a browser would (across runs), drops empty runs
 * and line breaks at either end, and merges neighbouring words.
 */
function tidy(c: PostInline[]): PostInline[] {
  let space = true;
  const walk = (list: PostInline[]): PostInline[] => {
    const out: PostInline[] = [];
    for (const n of list) {
      if (typeof n === "string") {
        let s = n.normalize("NFC").replace(/[\s ​]+/g, " ");
        if (space) s = s.replace(/^ /, "");
        if (!s) continue;
        space = s.endsWith(" ");
        if (typeof out[out.length - 1] === "string") out[out.length - 1] += s;
        else out.push(s);
      } else if (n.t === "br") {
        if (out.length && typeof out[out.length - 1] === "string") out[out.length - 1] = (out[out.length - 1] as string).replace(/ $/, "");
        out.push(n);
        space = true;
      } else {
        const kids = walk(n.c);
        if (kids.length) out.push({ ...n, c: kids });
      }
    }
    return out;
  };
  const out = walk(c);
  // Trailing white space and line breaks off the end, line breaks off the start.
  const trimEnd = (list: PostInline[]): PostInline[] => {
    while (list.length) {
      const last = list[list.length - 1];
      if (typeof last === "string") {
        const s = last.replace(/ $/, "");
        if (s) {
          list[list.length - 1] = s;
          return list;
        }
        list.pop();
      } else if (last.t === "br") list.pop();
      else {
        const kids = trimEnd([...last.c]);
        if (kids.length) {
          list[list.length - 1] = { ...last, c: kids };
          return list;
        }
        list.pop();
      }
    }
    return list;
  };
  while (out.length && typeof out[0] !== "string" && out[0].t === "br") out.shift();
  return trimEnd(out);
}

const hasText = (c: PostInline[]) => /[\p{L}\p{N}]/u.test(textOf(c));

/* ------------------------------------------------------------------ */
/* Blocks                                                              */
/* ------------------------------------------------------------------ */

const findAll = (el: El, tag: string): El[] =>
  el.kids.flatMap((k) => (typeof k === "string" ? [] : k.tag === tag ? [k, ...findAll(k, tag)] : findAll(k, tag)));
const holdsBlock = (el: El): boolean => el.kids.some((k) => typeof k !== "string" && (BLOCK.has(k.tag) || holdsBlock(k)));

function paragraph(nodes: Node[], out: PostBlock[]) {
  const c = tidy(inlines(nodes));
  if (hasText(c)) {
    // A bold line standing alone is how these posts set a subheading; so is a short line in capitals.
    const only = c.length === 1 && typeof c[0] !== "string" && c[0].t === "b" ? c[0] : null;
    const text = textOf(c).trim();
    const unended = !/[.:;,!?…]$/.test(text);
    if (only && text.length <= 90 && unended) out.push({ t: "h", minor: true, c: only.c });
    else if (text.length <= 60 && unended && text === text.toLocaleUpperCase("vi") && /\p{Lu}.*\p{Lu}/u.test(text))
      out.push({ t: "h", minor: true, c });
    else out.push({ t: "p", c });
  }
  // Pictures put inside a paragraph follow it.
  for (const img of nodes.flatMap((n) => (typeof n === "string" ? [] : n.tag === "img" ? [n] : findAll(n, "img")))) {
    const image = pictureOf(img);
    if (image) out.push({ t: "figure", image, caption: [] });
  }
}

function figure(el: El, out: PostBlock[]) {
  const audio = findAll(el, "audio")[0];
  if (audio) return recording(audio, out);
  const images = findAll(el, "img")
    .map(pictureOf)
    .filter((i): i is PostImage => !!i);
  // A figure of words (a pull quote, an embed's text): its words.
  if (!images.length) return blocks({ ...el, kids: el.kids.filter((k) => typeof k === "string" || k.tag !== "figcaption") }, out);
  const captionEl =
    findAll(el, "figcaption")[0] ?? el.kids.find((k): k is El => typeof k !== "string" && /wp-caption-text/.test(k.attrs.class ?? ""));
  const caption = captionEl ? tidy(inlines(captionEl.kids)) : [];
  images.forEach((image, i) => out.push({ t: "figure", image, caption: i === images.length - 1 && hasText(caption) ? caption : [] }));
}

function recording(el: El, out: PostBlock[]) {
  const src = uploadSrc(el.attrs.src) ?? uploadSrc(findAll(el, "source")[0]?.attrs.src);
  if (src && /\.(mp3|m4a|ogg|wav)$/i.test(src)) out.push({ t: "audio", src });
}

function list(el: El, out: PostBlock[]) {
  const items: PostInline[][] = [];
  const collect = (l: El) => {
    for (const li of l.kids) {
      if (typeof li === "string" || li.tag !== "li") continue;
      const c = tidy(inlines(li.kids.filter((k) => typeof k === "string" || (k.tag !== "ul" && k.tag !== "ol"))));
      if (hasText(c)) items.push(c);
      for (const nested of li.kids) if (typeof nested !== "string" && (nested.tag === "ul" || nested.tag === "ol")) collect(nested);
    }
  };
  collect(el);
  if (items.length) out.push({ t: "list", ordered: el.tag === "ol", items });
}

function blocks(el: El, out: PostBlock[]) {
  let run: Node[] = [];
  const flush = () => {
    if (run.length) paragraph(run, out);
    run = [];
  };
  for (const n of el.kids) {
    if (typeof n === "string") {
      run.push(n);
      continue;
    }
    switch (n.tag) {
      case "p":
        flush();
        paragraph(n.kids, out);
        break;
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6": {
        flush();
        const c = tidy(inlines(n.kids));
        if (hasText(c)) out.push({ t: "h", minor: n.tag > "h2", c });
        break;
      }
      case "ul":
      case "ol":
        flush();
        list(n, out);
        break;
      case "blockquote": {
        flush();
        const inner: PostBlock[] = [];
        blocks(n, inner);
        const c = inner.flatMap((b) => (b.t === "p" || b.t === "h" ? [b.c] : []));
        if (c.length) out.push({ t: "quote", c });
        break;
      }
      case "figure":
        flush();
        figure(n, out);
        break;
      case "audio":
        flush();
        recording(n, out);
        break;
      case "img": {
        const image = pictureOf(n);
        if (image) {
          flush();
          out.push({ t: "figure", image, caption: [] });
        } else run.push(n);
        break;
      }
      case "hr":
        flush();
        break;
      default:
        if (/\bwp-caption\b/.test(n.attrs.class ?? "")) {
          flush();
          figure(n, out);
        } else if (BLOCK.has(n.tag) || holdsBlock(n)) {
          flush();
          blocks(n, out);
        } else run.push(n);
    }
  }
  flush();
}

/** A post's HTML as blocks. */
export function parsePostBody(html: string): PostBlock[] {
  const out: PostBlock[] = [];
  blocks(parseTree(html.replace(/<!--more-->/g, "")), out);
  // The same picture twice in a row (a thumbnail linked to itself) once.
  return out.filter((b, i) => !(b.t === "figure" && out[i - 1]?.t === "figure" && (out[i - 1] as typeof b).image.src === b.image.src));
}

/* ------------------------------------------------------------------ */
/* Posts                                                               */
/* ------------------------------------------------------------------ */

/** Categories that aren't writing about books: the shop's policies and its job posts. */
export const NOT_BLOG = new Set(["quy-dinh-chung", "tuyen-dung", "tuyen-dung-vi"]);

const KIND_OF: Record<string, PostKind> = {
  "su-kien": "event",
  "diem-sach": "review",
  releases: "release",
  promotions: "promotion",
  news: "news",
};
const KINDS: PostKind[] = ["event", "review", "release", "promotion", "news"];

/** The post's categories on the blog (their slugs). */
export const categoriesOf = (p: RawPost) =>
  (p._embedded?.["wp:term"] ?? [])
    .flat()
    .filter((t) => t.taxonomy === "category")
    .map((t) => t.slug);

/** Words a minute, read in Vietnamese. */
const READING_PACE = 200;

export function normalizeBlogPost(p: RawPost): BlogPost {
  const html = p.content?.rendered ?? "";
  const kinds = categoriesOf(p).map((slug) => KIND_OF[slug]);
  const words = htmlToText(html).split(/\s+/).filter(Boolean).length;
  return {
    ...normalizePost(p),
    kind: KINDS.find((k) => kinds.includes(k)) ?? "news",
    modified: p.modified ?? p.date,
    minutes: Math.max(1, Math.round(words / READING_PACE)),
    body: parsePostBody(html),
  };
}
