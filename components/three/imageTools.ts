/**
 * Browser-side image helpers for building book textures from the API's
 * pictures (served with `Access-Control-Allow-Origin: *`, so they can be
 * read back from a canvas).
 */

export interface RGB {
  r: number;
  g: number;
  b: number;
}

/** Where the API's pictures are (`NEXT_PUBLIC_IMAGE_SOURCES`, as next.config.ts reads it): the optimizer takes these. */
const SOURCES = (process.env.NEXT_PUBLIC_IMAGE_SOURCES || "sanhobooks.com/wp-content/uploads")
  .split(",")
  .map((s) => s.trim().replace(/^https:\/\//, "").replace(/\/+$/, ""))
  .filter(Boolean)
  .map((s) => `https://${s}/`);

/** Widths Next's image optimizer serves (its default device and image sizes). */
const OPTIMIZER_WIDTHS = [256, 384, 640, 750, 828, 1080, 1200, 1920];

/**
 * A store image as the scene needs it: through Next's image optimizer,
 * resized to about `width` px and re-encoded as AVIF or WebP (see
 * `loadImage`: the optimizer goes by what the request says it accepts) — the
 * store's PNG mockups shrink from up to megabytes to a few kilobytes, so they
 * download and decode far quicker and take less memory on the way.
 * Same-origin, so it reads back from a canvas without CORS. Only the API's
 * pictures (the sources next.config allows); anything else is used as it is.
 */
export function sized(url: string, width: number) {
  if (!SOURCES.some((s) => url.startsWith(s))) return url;
  const w = OPTIMIZER_WIDTHS.find((s) => s >= width) ?? OPTIMIZER_WIDTHS[OPTIMIZER_WIDTHS.length - 1];
  return `/_next/image?url=${encodeURIComponent(url)}&w=${w}&q=75`;
}

/** The smallest AVIF there is (2 × 2 px): a browser that decodes it takes AVIF. */
const AVIF_PROBE =
  "data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A=";

let accepts: Promise<string> | null = null;

/**
 * What a `fetch` for a picture says it accepts, as an <img> would. A script's request says "anything" unless told,
 * and the optimizer then answers in the picture's own format: a PNG five times the size of the WebP an <img> gets.
 */
function imageAccept(): Promise<string> {
  accepts ??= new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.width > 0);
    img.onerror = () => resolve(false);
    img.src = AVIF_PROBE;
  }).then((avif) => `${avif ? "image/avif," : ""}image/webp,image/apng,image/*,*/*;q=0.8`);
  return accepts;
}

/** A decoded picture: a bitmap decoded off the main thread where the browser makes one, else the loaded <img>. */
export type Picture = ImageBitmap | HTMLImageElement;

/** A picture's size, px. */
export function sizeOf(p: Picture) {
  return p instanceof HTMLImageElement ? { w: p.naturalWidth, h: p.naturalHeight } : { w: p.width, h: p.height };
}

/** Lets a picture's pixels go at once, once drawn (a bitmap's; an <img> is left to the collector). */
export function freePicture(p: Picture) {
  if (!(p instanceof HTMLImageElement)) p.close();
}

/**
 * Fetches an image and decodes it off the main thread, into memory the CPU reads (an ImageBitmap): drawing it into a
 * canvas is then a copy. (An <img> is decoded for the screen, into the GPU's memory: a canvas that reads its pixels
 * back decodes it all over again, on the main thread.) An <img> where a bitmap can't be made (an SVG, an old browser).
 */
export async function loadImage(url: string, signal?: AbortSignal): Promise<Picture> {
  if (typeof createImageBitmap !== "function") return loadElement(url, signal);
  // (Low, as an <img> of a picture not yet on screen would be: the page's own files come first.)
  const res = await fetch(url, { signal, priority: "low", headers: { Accept: await imageAccept() } });
  if (!res.ok) throw new Error(`Could not load ${url}`);
  const blob = await res.blob();
  try {
    return await createImageBitmap(blob);
  } catch {
    return loadElement(url, signal);
  }
}

function loadElement(url: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    const onAbort = () => {
      img.src = "";
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    img.onload = () => {
      signal?.removeEventListener("abort", onAbort);
      // Decoded off the main thread before it is drawn into a canvas (else drawing it decodes it there, mid-frame).
      img.decode().then(
        () => resolve(img),
        () => resolve(img),
      );
    };
    img.onerror = () => reject(new Error(`Could not load ${url}`));
    img.src = url;
  });
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Print artwork as supplied (no trimming), scaled so the longest side is at most `maxSide`. */
export function fitImage(img: Picture, maxSide: number): HTMLCanvasElement {
  const { w, h } = sizeOf(img);
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = makeCanvas(w * k, h * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** Where the cover is in a store photo: a small copy of the photo (kept by the CPU) and the cover's box in it. */
export interface CoverScan {
  probe: HTMLCanvasElement;
  /** Probe pixels a photo pixel. */
  scan: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** A mockup on a transparent background (flattened onto paper). */
  transparent: boolean;
  /** The cover at most 64 × 96, as RGBA (see `coverColours`). */
  small?: { data: Uint8ClampedArray; w: number; h: number };
}

/** The paper a transparent mockup is flattened onto. */
const PAPER = "#f3efe6";

/**
 * Some covers are product mockups on a transparent or flat background, a
 * cover letterboxed inside a square photo, or a picture book's square or
 * landscape cover on the store's tall canvas. Finds the cover's bounding box,
 * on a small copy of the photo.
 */
export function scanCover(img: Picture): CoverScan {
  // Analyse at a small size for speed.
  const size = sizeOf(img);
  const scan = Math.min(1, 220 / Math.max(size.w, size.h));
  const sw = Math.max(8, Math.round(size.w * scan));
  const sh = Math.max(8, Math.round(size.h * scan));
  const probe = makeCanvas(sw, sh);
  const pctx = probe.getContext("2d", { willReadFrequently: true })!;
  pctx.drawImage(img, 0, 0, sw, sh);
  const { data } = pctx.getImageData(0, 0, sw, sh);

  const at = (x: number, y: number) => (y * sw + x) * 4;
  const corners = [at(1, 1), at(sw - 2, 1), at(1, sh - 2), at(sw - 2, sh - 2)];
  const transparent = corners.filter((i) => data[i + 3] < 40).length >= 2;
  const bg = corners.reduce(
    (acc, i) => ({ r: acc.r + data[i] / 4, g: acc.g + data[i + 1] / 4, b: acc.b + data[i + 2] / 4 }),
    { r: 0, g: 0, b: 0 },
  );
  // Letterboxing here means a portrait cover centred in a squarish product
  // photo on a flat, near-white background. A cover that simply has a flat
  // background colour (and already has book proportions) must not be cropped.
  const cornerSpread = Math.max(
    ...corners.map((i) => Math.abs(data[i] - bg.r) + Math.abs(data[i + 1] - bg.g) + Math.abs(data[i + 2] - bg.b)),
  );
  const nearWhite = luminance(bg) > 0.75 && Math.max(bg.r, bg.g, bg.b) - Math.min(bg.r, bg.g, bg.b) < 28;
  const squarish = size.h / size.w < 1.2;
  const letterboxed = cornerSpread < 30 && nearWhite && squarish;
  // The other way round: a picture book's cover, square or wider, set on the
  // store's portrait canvas with white above and below it. It is trimmed only
  // if that is what's left (the full width, and no taller than square), so a
  // portrait cover's own white margins are never cut away.
  const pillarboxed = cornerSpread < 30 && nearWhite && !squarish;

  const isContent = (i: number) => {
    if (transparent) return data[i + 3] > 200;
    return Math.abs(data[i] - bg.r) + Math.abs(data[i + 1] - bg.g) + Math.abs(data[i + 2] - bg.b) > 42;
  };

  let x0 = 0;
  let y0 = 0;
  let x1 = sw - 1;
  let y1 = sh - 1;
  if (transparent || letterboxed || pillarboxed) {
    const colHas = (x: number) => {
      let n = 0;
      for (let y = 0; y < sh; y++) if (isContent(at(x, y))) n++;
      return n > sh * 0.04;
    };
    const rowHas = (y: number) => {
      let n = 0;
      for (let x = x0; x <= x1; x++) if (isContent(at(x, y))) n++;
      return n > (x1 - x0 + 1) * 0.04;
    };
    while (x0 < x1 && !colHas(x0)) x0++;
    while (x1 > x0 && !colHas(x1)) x1--;
    while (y0 < y1 && !rowHas(y0)) y0++;
    while (y1 > y0 && !rowHas(y1)) y1--;
    // Ignore tiny trims (JPEG noise) and implausible results.
    const keptW = (x1 - x0 + 1) / sw;
    const keptH = (y1 - y0 + 1) / sh;
    const picture = keptW > 0.97 && keptH < 0.9 && (x1 - x0 + 1) / (y1 - y0 + 1) >= 0.85;
    if (keptW < 0.3 || keptH < 0.3 || (keptW > 0.97 && keptH > 0.97) || (pillarboxed && !transparent && !picture)) {
      x0 = 0;
      y0 = 0;
      x1 = sw - 1;
      y1 = sh - 1;
    } else if (transparent) {
      // Mockups render a sliver of spine and a soft edge; shave a little extra.
      const insetX = Math.round((x1 - x0) * 0.012);
      const insetY = Math.round((y1 - y0) * 0.006);
      x0 += insetX;
      x1 -= insetX;
      y0 += insetY;
      y1 -= insetY;
    }
  }

  return { probe, scan, x0, y0, x1, y1, transparent };
}

/** The cover (see `scanCover`) cropped out of its photo and scaled so the longest side is at most `maxSide`. */
export function trimCover(img: Picture, maxSide: number, at: CoverScan = scanCover(img)): HTMLCanvasElement {
  const { scan, x0, y0, x1, y1, transparent } = at;
  const sx = x0 / scan;
  const sy = y0 / scan;
  const sWidth = (x1 - x0 + 1) / scan;
  const sHeight = (y1 - y0 + 1) / scan;
  const fit = Math.min(1, maxSide / Math.max(sWidth, sHeight));
  const out = makeCanvas(sWidth * fit, sHeight * fit);
  const ctx = out.getContext("2d")!;
  if (transparent) {
    // Mockup PNGs: flatten onto paper white so any remaining alpha doesn't show.
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, out.width, out.height);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, out.width, out.height);
  return out;
}

/**
 * Most common colour (coarsely quantised) inside a horizontal band of the
 * cover, given as fractions of its width. Returns the mean of that bin, so
 * the colour actually appears on the cover instead of being a muddy average.
 * Read off the scan's copy, which the CPU keeps: never read back from the GPU.
 */
function coverColour(at: CoverScan, fromX = 0, toX = 1): RGB {
  if (!at.small) {
    const bw = at.x1 - at.x0 + 1;
    const bh = at.y1 - at.y0 + 1;
    const w = Math.min(64, bw);
    const h = Math.min(96, bh);
    const small = makeCanvas(w, h);
    const ctx = small.getContext("2d", { willReadFrequently: true })!;
    if (at.transparent) {
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(at.probe, at.x0, at.y0, bw, bh, 0, 0, w, h);
    at.small = { data: ctx.getImageData(0, 0, w, h).data, w, h };
  }
  const { data, w, h } = at.small;
  const xa = Math.floor(fromX * w);
  const xb = Math.min(w, Math.max(xa + 1, Math.ceil(toX * w)));

  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let y = 0; y < h; y++) {
    for (let x = xa; x < xb; x++) {
      const i = (y * w + x) * 4;
      if (data[i + 3] < 128) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
      const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      bin.n++;
      bin.r += r;
      bin.g += g;
      bin.b += b;
      bins.set(key, bin);
    }
  }
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const bin of bins.values()) if (!best || bin.n > best.n) best = bin;
  if (!best) return { r: 200, g: 196, b: 186 };
  return { r: best.r / best.n, g: best.g / best.n, b: best.b / best.n };
}

/**
 * The two colours a book takes from its cover where its design names none: `edge`, along the cover's spine side
 * (its left eighth: the case's), and `main`, what fills most of it (the endpapers', the theme's, a typeset back
 * cover's).
 *
 * Read here, in the browser, only for a cover the API has no colours for (a design's `coverColors`, which
 * scripts/bake-cover-colours.mjs reads with this same function, once). The fullest of a few coarse bins is tipped by
 * a re-encoding where two run close: read off the picture as a visitor's browser gets it, 2 covers in 71 gave their
 * books another colour as AVIF (a slate case came out red), 5 others as WebP, 3 at a weak device's smaller size —
 * so a book differed from one browser to the next, and the covers had to stay in the store's format (twice the
 * bytes) to be read at all alike.
 */
export function coverColours(at: CoverScan): { edge: RGB; main: RGB } {
  return { edge: coverColour(at, 0, 0.12), main: coverColour(at, 0, 1) };
}

/** Relative luminance, 0..1. */
export function luminance({ r, g, b }: RGB): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function shade({ r, g, b }: RGB, amount: number): RGB {
  const f = (c: number) => Math.max(0, Math.min(255, amount < 0 ? c * (1 + amount) : c + (255 - c) * amount));
  return { r: f(r), g: f(g), b: f(b) };
}

export const css = ({ r, g, b }: RGB, a = 1) =>
  a === 1 ? `rgb(${r | 0} ${g | 0} ${b | 0})` : `rgb(${r | 0} ${g | 0} ${b | 0} / ${a})`;
