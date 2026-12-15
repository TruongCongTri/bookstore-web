"use client";

import { createContext, useContext, type ReactNode } from "react";
import { provideSiteData, type SiteData } from "@/lib/siteData";

const SiteDataContext = createContext<SiteData | null>(null);

/** The site's settings, shelves, filter options and policies, from the root layout, for every page's browser code. */
export function SiteDataProvider({ value, children }: { value: SiteData; children: ReactNode }) {
  // Modules that aren't components (page transitions, filters) read it too.
  provideSiteData(value);
  return <SiteDataContext value={value}>{children}</SiteDataContext>;
}

export function useSiteData(): SiteData {
  const value = useContext(SiteDataContext);
  if (!value) throw new Error("useSiteData() outside <SiteDataProvider>");
  return value;
}
