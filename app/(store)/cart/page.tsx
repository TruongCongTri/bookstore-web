import type { Metadata } from "next";
import { getSiteSettings } from "@/lib/data/site";

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteSettings();
  return {
    title: "Giỏ hàng",
    description: `Những cuốn sách bạn đã chọn ở ${site.name}.`,
    robots: { index: false, follow: true },
    alternates: { canonical: "/cart" },
  };
}

/**
 * The cart: like the book pages, it is drawn by the shared layout's
 * experience (the cart column, and the chosen books stacked up in 3D over
 * whichever page it was opened from). The cart itself lives in the browser.
 */
export default function CartPage() {
  return null;
}
