import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { TransitionDriver } from "@/components/transitions/TransitionDriver";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/lib/site";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "vietnamese"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "vietnamese"],
});

// Condensed, high-contrast display serif with full Vietnamese coverage: Noto Serif Display (SIL Open Font
// License, fonts/OFL.txt), cut to Latin and Vietnamese and to the weights (200–600) and widths (70–100) the site
// uses — 240 KB for both styles, where Google Fonts' files came to ~800 KB (its latin-ext files, ~700 KB, were
// downloaded just for ă đ ơ ư).
const display = localFont({
  variable: "--font-display",
  src: [
    { path: "./fonts/noto-serif-display-vi.woff2", weight: "200 600", style: "normal" },
    { path: "./fonts/noto-serif-display-vi-italic.woff2", weight: "200 600", style: "italic" },
  ],
  declarations: [{ prop: "font-stretch", value: "70% 100%" }],
  adjustFontFallback: "Times New Roman",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: `%s — ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ["San Hô Books", "sách", "mua sách", "sách văn học", "sách phi hư cấu", "sách thiếu nhi", "sách tranh", "đọc thử", "nhà sách"],
  authors: [{ name: SITE_NAME }],
  publisher: SITE_NAME,
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: SITE_NAME, locale: "vi_VN", title: SITE_TITLE, description: SITE_DESCRIPTION, url: "/" },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  formatDetection: { telephone: false, address: false, email: false },
};

export const viewport: Viewport = {
  themeColor: "#eee6dc",
};

const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("sanho-theme");if(t==="morning"||t==="color"||t==="night")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      data-theme="morning"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${display.variable} antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full">
        {children}
        <TransitionDriver />
      </body>
    </html>
  );
}
