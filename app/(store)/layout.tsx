import { Suspense, type ReactNode } from "react";
import { cacheLife } from "next/cache";
import HomeExperience from "@/components/home/HomeExperience";
import { getHomeData } from "@/lib/sanho/catalog";

async function getCopyrightYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

/**
 * The shop is one persistent experience: the 3D shelf, the featured tour and
 * every book's detail page live in this layout, so moving between `/` and
 * `/book/[slug]` animates instead of reloading. The pages under it only
 * provide metadata (and a 404 for unknown books).
 */
export default async function StoreLayout({ children }: { children: ReactNode }) {
  const [data, year] = await Promise.all([getHomeData(), getCopyrightYear()]);
  return (
    // The experience reads the URL; a book page whose slug wasn't known at
    // build time renders this empty fallback until the browser takes over.
    <Suspense fallback={null}>
      <HomeExperience data={data} year={year}>
        {children}
      </HomeExperience>
    </Suspense>
  );
}
