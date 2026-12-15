import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { TAGS } from "@/lib/api/cache";
import type { PostDetailDto, PostSummaryDto } from "@/lib/api/contracts";
import { API } from "@/lib/api/endpoints";
import { apiAll, apiItemOrNull } from "@/lib/api/http";
import type { BlogPage, BlogPost, Post, PostSummary } from "@/lib/sanho/types";
import { getPage } from "./site";

/* The blog ("Điểm sách"): its posts as lists show them, and each post whole. */

const summaryFrom = (p: PostSummaryDto): PostSummary => ({
  id: p.id,
  slug: p.slug,
  title: p.title,
  excerpt: p.excerpt,
  date: p.date,
  link: p.url,
  category: p.category,
  image: p.image,
  kind: p.kind,
  modified: p.modified,
  minutes: p.minutes,
});

/** Điểm sách's own page (`GET /store/pages/diem-sach`): its label, title, intro and description. */
export async function getBlogPage(): Promise<BlogPage> {
  const page = await getPage("diem-sach");
  if (!page) throw new Error('The API has no page "diem-sach" (the blog\'s landing page)');
  return { label: page.label, title: page.title, intro: page.intro, description: page.description };
}

/** Every post, newest first, without its body. */
export async function getPostSummaries(): Promise<PostSummary[]> {
  "use cache";
  cacheLife("catalog");
  cacheTag(TAGS.posts);
  return (await apiAll<PostSummaryDto>(API.posts.list)).map(summaryFrom);
}

/** The latest posts, as the home page's reel shows them. */
export async function getLatestPosts(count: number): Promise<Post[]> {
  const posts = await getPostSummaries();
  return posts
    .slice(0, count)
    .map(({ id, slug, title, excerpt, date, link, category, image }) => ({ id, slug, title, excerpt, date, link, category, image }));
}

/** A post, whole (its body, and the books it is about); null for no such post. */
export async function getPost(slug: string): Promise<BlogPost | null> {
  "use cache";
  cacheLife("catalog");
  cacheTag(TAGS.posts, TAGS.post(slug));
  const dto = await apiItemOrNull<PostDetailDto>(API.posts.bySlug(slug));
  return dto ? { ...summaryFrom(dto), body: dto.body, bookIds: dto.bookIds } : null;
}
