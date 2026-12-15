import type { PageDto } from "@/lib/api/contracts";
import { LEGAL_PAGES, LEGAL_UPDATED } from "./legal";

/** The shelves' landing page (`/tu-sach`): the reef, and why the books live there. */
const REEF: PageDto = {
  slug: "tu-sach",
  group: "landing",
  label: "Tủ sách San Hô",
  title: "Rạn san hô",
  description:
    "Sáu tủ sách của San Hô Books — Giới, Văn học, Phi hư cấu, Thiếu nhi, Song ngữ, Bách khoa — mỗi tủ một sinh vật của rạn san hô, và mỗi sinh vật kể vì sao những cuốn sách ấy ở bên nhau.",
  intro: [
    "San hô không sống một mình. Một rạn san hô là nhà của hàng nghìn loài: con trú trong kẽ đá, con bơi qua tìm mồi, con lớn lên rồi ra biển lớn.",
    "Sách của San Hô Books cũng sống thành rạn — sáu tủ sách, mỗi tủ một sinh vật, và mỗi sinh vật kể vì sao những cuốn sách ấy ở bên nhau.",
  ],
  blocks: [],
  fields: { coral: "Ở giữa là san hô, dấu in trên tờ lót của mọi cuốn sách San Hô. Cuốn nào chưa thuộc tủ nào vẫn mang dấu ấy." },
  updatedAt: "2026-12-05",
};

/** The blog's landing page (`/diem-sach`), whose words the home page's "Điểm sách" section shows too. */
const BLOG: PageDto = {
  slug: "diem-sach",
  group: "landing",
  label: "Điểm sách, review và tin tức",
  title: "Điểm sách:",
  description:
    "Điểm sách, review và tin tức của San Hô Books: những câu chuyện, tác giả và ý tưởng phía sau các cuốn sách — văn chương, phi hư cấu, sách tranh và sách song ngữ cho thiếu nhi.",
  intro: [
    "Có những cuốn sách đáng được kể lại bằng một giọng khác. Bên cạnh việc làm sách, San Hô viết về những câu chuyện, tác giả và ý tưởng phía sau từng trang in — từ văn chương đương đại đến sách tranh cho thiếu nhi.",
  ],
  blocks: [],
  fields: {},
  updatedAt: "2026-12-05",
};

/** Editorial pages: the shop's policies, and the shelves' and the blog's landing pages. */
export const PAGES: PageDto[] = [
  ...LEGAL_PAGES.map((p): PageDto => ({
    slug: p.slug,
    group: "legal",
    label: p.label,
    title: p.title,
    description: p.description,
    intro: [p.intro],
    blocks: p.blocks,
    fields: {},
    updatedAt: LEGAL_UPDATED,
  })),
  REEF,
  BLOG,
];

/** The shop's policies were posts on sanhobooks.com: links to them (by post id or slug) go to these pages. */
export const POLICY_POSTS: Record<string, string> = {
  "4024": "dieu-khoan",
  "4027": "bao-mat",
  "4029": "doi-tra",
  "4031": "van-chuyen",
  "dieu-khoan-su-dung": "dieu-khoan",
  "chinh-sach-bao-mat": "bao-mat",
  "chinh-sach-doi-tra": "doi-tra",
  "phuong-thuc-thanh-toan-van-chuyen": "van-chuyen",
};
