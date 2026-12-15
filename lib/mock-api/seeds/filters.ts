import type { CatalogFiltersDto } from "@/lib/api/contracts";

/**
 * The catalogue's filter options that aren't read off the books: stock,
 * price ranges (inclusive, in VND) and sorts. Each slug is the word in the
 * page's address (`?tinh-trang=con-hang&gia=duoi-150k&sap-xep=gia-tang`).
 */
export const CATALOG_FILTERS: CatalogFiltersDto = {
  availability: [
    { slug: "con-hang", label: "Còn hàng", match: "in_stock" },
    { slug: "sap-phat-hanh", label: "Sắp phát hành", match: "upcoming" },
    { slug: "het-hang", label: "Hết hàng", match: "out_of_stock" },
  ],
  priceRanges: [
    { slug: "duoi-150k", label: "Dưới 150.000đ", min: null, max: 149999 },
    { slug: "150k-250k", label: "150.000–250.000đ", min: 150000, max: 250000 },
    { slug: "tren-250k", label: "Trên 250.000đ", min: 250001, max: null },
  ],
  sorts: [
    { slug: "moi-nhat", label: "Mới nhất", by: "newest", order: "desc" },
    { slug: "gia-tang", label: "Giá tăng dần", by: "price", order: "asc" },
    { slug: "gia-giam", label: "Giá giảm dần", by: "price", order: "desc" },
    { slug: "ten", label: "Tên A–Z", by: "title", order: "asc" },
  ],
  defaultSort: "moi-nhat",
};
