import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { QueryProvider } from "@/components/providers/Query";
import { SiteDataProvider } from "@/components/providers/SiteData";
import { TransitionDriver } from "@/components/transitions/TransitionDriver";
import { getSiteData, getSiteSettings } from "@/lib/data/site";
import { ogBase, SITE_URL } from "@/lib/site";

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

/** The shop's name, title and description come from the API's site settings (`GET /store/site`). */
export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteSettings();
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: site.title, template: `%s — ${site.name}` },
    description: site.description,
    applicationName: site.name,
    keywords: site.keywords,
    authors: [{ name: site.name }],
    publisher: site.name,
    alternates: { canonical: "/" },
    openGraph: { ...ogBase(site), type: "website", title: site.title, description: site.description, url: "/" },
    twitter: { card: "summary_large_image", title: site.title, description: site.description },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
    formatDetection: { telephone: false, address: false, email: false },
  };
}

export const viewport: Viewport = {
  themeColor: "#eee6dc",
};

const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("sanho-theme");if(t==="morning"||t==="color"||t==="night")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // The site's settings, shelves, filter options and policies: small, the same on every page, and read by its browser code.
  const siteData = await getSiteData();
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
        <SiteDataProvider value={siteData}>
          <QueryProvider>
            {children}
            <TransitionDriver />
          </QueryProvider>
        </SiteDataProvider>
      </body>
    </html>
  );
}
