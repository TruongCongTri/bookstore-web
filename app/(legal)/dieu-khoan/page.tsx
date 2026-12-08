import type { Metadata } from "next";
import { OG_BASE } from "@/lib/site";
import { LegalDoc } from "@/components/legal/LegalDoc";
import { legalPage } from "@/lib/legal";

const page = legalPage("dieu-khoan");

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: { canonical: "/dieu-khoan" },
  openGraph: { ...OG_BASE, type: "article", title: page.title, description: page.description, url: "/dieu-khoan" },
};

export default function Page() {
  return <LegalDoc page={page} />;
}
