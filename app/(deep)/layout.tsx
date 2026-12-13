import type { ReactNode } from "react";
import { ShelfScroll } from "@/components/shelves/ShelfScroll";

/** Điểm sách's pages (`/diem-sach`, `/diem-sach/<slug>`): they scroll as the shelves' pages do. */
export default function DeepLayout({ children }: { children: ReactNode }) {
  return <ShelfScroll>{children}</ShelfScroll>;
}
