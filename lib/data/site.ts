import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import { TAGS } from "@/lib/api/cache";
import type {
  CatalogFiltersDto,
  CheckoutOptionsDto,
  PageDto,
  PageSummaryDto,
  ShelfDto,
  ShelfPageDto,
  SiteSettingsDto,
} from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiAll, apiItem, apiItemOrNull } from "@/lib/api/http";
import type { SiteData } from "@/lib/siteData";

/* The site's settings, shelves, filter options, pages, and delivery and payment options. */

export async function getSiteSettings(): Promise<SiteSettingsDto> {
  "use cache";
  cacheLife("settings");
  cacheTag(TAGS.site);
  return apiItem<SiteSettingsDto>(API.site);
}

export async function getShelves(): Promise<ShelfDto[]> {
  "use cache";
  cacheLife("catalog");
  cacheTag(TAGS.shelves);
  return apiAll<ShelfDto>(API.shelves.list);
}

/** A shelf and its page's copy; null for no such shelf. */
export async function getShelfPage(slug: string): Promise<ShelfPageDto | null> {
  "use cache";
  cacheLife("catalog");
  cacheTag(TAGS.shelves, TAGS.shelf(slug));
  return apiItemOrNull<ShelfPageDto>(API.shelves.bySlug(slug));
}

export async function getFilterOptions(): Promise<CatalogFiltersDto> {
  "use cache";
  cacheLife("settings");
  cacheTag(TAGS.filters);
  return apiItem<CatalogFiltersDto>(API.catalog.filters);
}

export async function getPages(group: PageSummaryDto["group"]): Promise<PageSummaryDto[]> {
  "use cache";
  cacheLife("settings");
  cacheTag(TAGS.pages);
  return apiAll<PageSummaryDto>(API.pages.list, { "filter[group]": group });
}

/** An editorial page (a policy, the shelves' landing page); null for no such page. */
export async function getPage(slug: string): Promise<PageDto | null> {
  "use cache";
  cacheLife("settings");
  cacheTag(TAGS.pages, TAGS.page(slug));
  return apiItemOrNull<PageDto>(API.pages.bySlug(slug));
}

export async function getCheckoutOptions(): Promise<CheckoutOptionsDto> {
  "use cache";
  cacheLife("settings");
  cacheTag(TAGS.checkout);
  return apiItem<CheckoutOptionsDto>(API.checkout.options);
}

/** What every page's browser code reads (components/providers/SiteData.tsx): small, and the same on every page. */
export const getSiteData = cache(async (): Promise<SiteData> => {
  const [site, shelves, filters, legal, checkout] = await Promise.all([
    getSiteSettings(),
    getShelves(),
    getFilterOptions(),
    getPages("legal"),
    getCheckoutOptions(),
  ]);
  return { site, shelves, filters, legal, checkout };
});
