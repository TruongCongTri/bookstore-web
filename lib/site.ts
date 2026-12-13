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

export const SITE_NAME = "San Hô Books";
export const SITE_TITLE = "San Hô Books — Sách hay cho độc giả Việt";
export const SITE_DESCRIPTION =
  "Bắt đầu từ niềm đam mê sách vở, San Hô Books mang những đầu sách chất lượng về cả nội dung lẫn hình thức đến với độc giả Việt Nam: văn học, phi hư cấu và sách thiếu nhi, đọc thử từng trang trên tủ sách 3D.";

/** What every page's Open Graph tags share (a page's own `openGraph` replaces the layout's, so each spreads this in). */
export const OG_BASE = { siteName: SITE_NAME, locale: "vi_VN" } as const;

/** Điểm sách: San Hô's blog, its posts at `/diem-sach/<slug>`. */
export const BLOG_PATH = "/diem-sach";

/** An absolute URL on the site. */
export const absolute = (path: string) => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;

/** Structured data as a `<script type="application/ld+json">` body, safe to inline (no `<` to close the tag). */
export const jsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
