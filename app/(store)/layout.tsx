import { Suspense, type ReactNode } from "react";
import { FreshOnReturn } from "@/components/home/FreshOnReturn";
import HomeExperience from "@/components/home/HomeExperience";
import { getHomeData } from "@/lib/data/books";
import { getCopyrightYear } from "@/lib/year";

/**
 * The shop is one persistent experience: the 3D shelf, the featured tour and
 * every book's detail page live in this layout, so moving between `/` and
 * `/book/[slug]` animates instead of reloading. The pages under it only
 * provide metadata, a 404 for unknown books, and a book page's own copy (its
 * detail, which the rest of the books fetch as they are read). Come back to
 * from the shelves' pages, it starts afresh (FreshOnReturn).
 */
export default async function StoreLayout({ children }: { children: ReactNode }) {
  const [data, year] = await Promise.all([getHomeData(), getCopyrightYear()]);
  return (
    // The experience reads the URL; a book page whose slug wasn't known at
    // build time renders this empty fallback until the browser takes over.
    <Suspense fallback={null}>
      <FreshOnReturn>
        <HomeExperience data={data} year={year}>
          {children}
        </HomeExperience>
      </FreshOnReturn>
    </Suspense>
  );
}
