import type { CatalogFiltersDto, CheckoutOptionsDto, PageSummaryDto, ShelfDto, SiteSettingsDto } from "@/lib/api/contracts";

/**
 * What the browser's code reads about the site on every page: its settings,
 * shelves, filter options, policies and delivery options. The root layout
 * reads it from the API (lib/data/site.ts) and hands it to
 * `<SiteDataProvider>` (components/providers/SiteData.tsx).
 */
export interface SiteData {
  site: SiteSettingsDto;
  shelves: ShelfDto[];
  filters: CatalogFiltersDto;
  legal: PageSummaryDto[];
  checkout: CheckoutOptionsDto;
}

let current: SiteData | null = null;

/** Set by `<SiteDataProvider>` as it renders, before anything under it. */
export function provideSiteData(data: SiteData) {
  current = data;
}

/**
 * The site's data, for modules that aren't components (page transitions, the
 * catalogue's filters). Browser code (and its server rendering) only: server
 * components are handed what they need.
 */
export function siteData(): SiteData {
  if (!current) throw new Error("lib/siteData.ts: read before <SiteDataProvider> rendered");
  return current;
}
