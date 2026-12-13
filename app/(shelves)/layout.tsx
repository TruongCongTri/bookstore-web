import type { ReactNode } from "react";
import { ShelfScroll } from "@/components/shelves/ShelfScroll";

/** The shelves' pages (`/tu-sach`, `/tu-sach/<slug>`): smooth scrolling, the scrollbar and the cursor, kept across them. */
export default function ShelvesLayout({ children }: { children: ReactNode }) {
  return <ShelfScroll>{children}</ShelfScroll>;
}
