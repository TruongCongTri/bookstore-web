const priceFormat = new Intl.NumberFormat("vi-VN");

/** 176400 → "176.400đ" (the everyday Vietnamese notation; renders in every font). */
export function formatPrice(vnd: number): string {
  return `${priceFormat.format(vnd)}đ`;
}

/** 176400 → "176.400": the amount alone, for setting the đ apart. */
export function formatAmount(vnd: number): string {
  return priceFormat.format(vnd);
}

// Fixed locale and time zone so server and client render the same string.
const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});

/** "2023-04-26T09:00:00" → "26/04/2023" */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : dateFormat.format(d);
}

/** Uppercases Vietnamese text correctly (for mono labels). */
export function upper(s: string): string {
  return s.toLocaleUpperCase("vi");
}
