/**
 * The site's own address, for canonical links, the sitemap, Open Graph and
 * structured data. Set `NEXT_PUBLIC_SITE_URL` (e.g. https://sach.example.vn)
 * where the site is deployed; on Vercel its production domain is used if
 * that's not set, and locally http://localhost:3000.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
  "http://localhost:3000"
).replace(/\/+$/, "");

/**
 * What every page's Open Graph tags share (a page's own `openGraph` replaces the layout's, so each spreads this in):
 * the shop's name, from the API's site settings.
 */
export const ogBase = (site: { name: string }) => ({ siteName: site.name, locale: "vi_VN" }) as const;

/** A web address as people say it ("sanhobooks.com"): its host, without "www.". */
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** Điểm sách: San Hô's blog, its posts at `/diem-sach/<slug>`. */
export const BLOG_PATH = "/diem-sach";

/** An absolute URL on the site. */
export const absolute = (path: string) => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;

/** Structured data as a `<script type="application/ld+json">` body, safe to inline (no `<` to close the tag). */
export const jsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
