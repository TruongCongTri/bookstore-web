import { copy } from "@/lib/copy";
import { toShelfBook, type ShelfBook } from "./shelfBook";
import type { Book } from "./types";
import type { Shelf, ShelfSlug } from "./shelves";

/*
 * The shelves' pages (`/tu-sach`, `/tu-sach/<slug>`): why each shelf is the
 * creature it is, and what is on it. Only the pages read this (on the
 * server); the shelves themselves are in `shelves.ts`.
 */

export interface ShelfPageCopy {
  /** For search engines and link previews: what is on the shelf, in a sentence. */
  seo: string;
  /** "Vì sao là cá ngựa?" */
  why: string;
  /** Why the creature: what it does, then how the books do the same. */
  meaning: string[];
  /** Song ngữ: the page in English too, side by side with the Vietnamese. */
  en?: { title: string; tagline: string; why: string; meaning: string[] };
  /** Giới: the colours the page wears, and where they come from. */
  colors?: { note: string; swatches: { name: string; stands: string; css: string }[] };
  /** Phi hư cấu: the nautilus as a figure in a natural history book. */
  plate?: { caption: string; chamber: string; septum: string; siphuncle: string; first: string };
  /** Bách khoa: what each book's arm reaches for (by product id), and the arm left free. */
  arms?: { topics: Record<number, string>; free: string };
}

export const SHELVES_INDEX = {
  label: "Tủ sách San Hô",
  title: "Rạn san hô",
  description:
    "Sáu tủ sách của San Hô Books — Giới, Văn học, Phi hư cấu, Thiếu nhi, Song ngữ, Bách khoa — mỗi tủ một sinh vật của rạn san hô, và mỗi sinh vật kể vì sao những cuốn sách ấy ở bên nhau.",
  intro: [
    "San hô không sống một mình. Một rạn san hô là nhà của hàng nghìn loài: con trú trong kẽ đá, con bơi qua tìm mồi, con lớn lên rồi ra biển lớn.",
    "Sách của San Hô Books cũng sống thành rạn — sáu tủ sách, mỗi tủ một sinh vật, và mỗi sinh vật kể vì sao những cuốn sách ấy ở bên nhau.",
  ],
  coral: "Ở giữa là san hô, dấu in trên tờ lót của mọi cuốn sách San Hô. Cuốn nào chưa thuộc tủ nào vẫn mang dấu ấy.",
  enter: "Vào tủ sách",
  /** A book opened here: "[Esc] về Tủ sách". */
  backTitle: "Tủ sách",
} as const;

export const SHELF_PAGES: Record<ShelfSlug, ShelfPageCopy> = {
  gioi: {
    seo: "Tủ sách Giới của San Hô Books: tiểu thuyết, truyện ngắn và khảo cứu về giới — tiếng nói phụ nữ, sự ưng thuận, hôn nhân, tình yêu đồng giới.",
    why: "Vì sao là cá ngựa?",
    meaning: [
      "Ở loài cá ngựa, chính cá bố mang thai. Cá mẹ đặt trứng vào chiếc túi ấp trước bụng cá bố; cá bố mang chúng vài tuần, cho đến khi đàn cá ngựa con chào đời từ chiếc túi ấy. Biển cả không chia việc theo những khuôn mẫu ta vẫn quen gọi là “việc của đàn ông”, “việc của đàn bà”.",
      "Tủ sách Giới là những cuốn sách nhìn thẳng vào các khuôn mẫu ấy: tiếng nói của phụ nữ, chuẩn mực cái đẹp, sự ưng thuận, hôn nhân, tình yêu đồng giới, và một cái tên bị lịch sử bôi nhọ suốt nhiều thế kỷ. San Hô chọn chúng từ nhiều thể loại — tiểu thuyết, truyện ngắn, khảo cứu — nên mỗi cuốn vẫn ở tủ thể loại của mình, chỉ mang thêm hình cá ngựa.",
    ],
    colors: {
      note: "Tím, trắng và xanh lá là ba màu của phong trào đòi quyền bầu cử cho phụ nữ ở Anh, chọn năm 1908. Trang này mặc ba màu ấy.",
      swatches: [
        { name: "Tím", stands: "phẩm giá", css: "var(--gioi-violet)" },
        { name: "Trắng", stands: "sự trong sạch", css: "var(--gioi-white)" },
        { name: "Xanh lá", stands: "hy vọng", css: "var(--gioi-green)" },
      ],
    },
  },
  "van-hoc": {
    seo: "Tủ sách Văn học của San Hô Books: tiểu thuyết, truyện ngắn, tùy bút của người viết Việt Nam và thế giới, từ Nhật Bản, Hàn Quốc, Trung Quốc tới Mỹ và Ireland.",
    why: "Vì sao là ngọc trai?",
    meaning: [
      "Ngọc trai bắt đầu từ một vật lạ lọt vào trong vỏ, một mẩu nhỏ làm con trai đau. Không đẩy ra được, nó bọc lại: lớp xà cừ này phủ lên lớp xà cừ kia, năm này qua năm khác, cho đến khi điều từng làm đau trở thành thứ sáng nhất trong vỏ.",
      "Một câu chuyện hay cũng thành hình như thế: một nỗi đau, một kí ức, một câu hỏi không chịu rời đi, được người viết phủ lên từng lớp chữ. Tủ sách Văn học của San Hô gom những viên ngọc ấy — tiểu thuyết, truyện ngắn, tùy bút — của người viết Việt Nam và những ngòi bút từ Nhật Bản, Hàn Quốc, Trung Quốc tới Mỹ và Ireland.",
    ],
  },
  "phi-hu-cau": {
    seo: "Tủ sách Phi hư cấu của San Hô Books: sách về cơ thể và tâm lý, cơn nghiện, nghệ thuật chữa lành, lịch sử và triết học sống.",
    why: "Vì sao là ốc anh vũ?",
    meaning: [
      "Ốc anh vũ lớn lên từng khoang một. Mỗi lần lớn, nó xây một khoang mới rộng hơn khoang cũ, dọn sang đó ở, rồi bịt khoang cũ lại bằng một vách ngăn. Những khoang cũ không bị bỏ đi: một ống nhỏ xuyên qua mọi vách giúp nó chỉnh lượng khí trong đó, để nổi lên hay lặn xuống.",
      "Sách phi hư cấu dựng nên người đọc theo cách ấy. Mỗi cuốn là một khoang — về cơ thể và những căng thẳng giấu kín, về cơn nghiện, về nghệ thuật chữa lành, về một trang sử bị viết sai, về lối sống khắc kỉ hay khoái lạc — và những điều đã hiểu ở khoang trước nâng ta lên để hiểu thêm điều mới.",
    ],
    plate: {
      caption: "Hình 1. Ốc anh vũ, cắt dọc. Mỗi vách ngăn là một lần lớn lên.",
      chamber: "Khoang đang ở",
      septum: "Vách ngăn",
      siphuncle: "Ống nối các khoang",
      first: "Khoang đầu tiên",
    },
  },
  "thieu-nhi": {
    seo: "Tủ sách Thiếu nhi của San Hô Books: sách tranh để đọc cùng con — về nỗi sợ, cảm xúc, tình bạn và trí tưởng tượng.",
    why: "Vì sao là sao biển?",
    meaning: [
      "Sao biển là ngôi sao duy nhất trẻ con có thể ngồi xuống ngắm thật gần, trong một vũng nước lúc triều rút. Nó còn biết một phép lạ: lỡ mất một cánh, sao biển mọc lại cánh khác — như trẻ con vậy, ngã rồi khóc, khóc rồi lại đứng dậy chạy tiếp.",
      "Tủ sách Thiếu nhi là những cuốn sách tranh để đọc cùng con: về nỗi sợ bóng tối, về chú kiến Ferda tốt bụng, về những cảm xúc chưa có tên, về một cái đuôi mèo, một khu vườn trên mây. Mỗi cuốn một ngôi sao, vừa tay bé cầm, đủ sáng cho những đêm đầu tiên con tự đọc.",
    ],
  },
  "song-ngu": {
    seo: "Tủ sách Song ngữ của San Hô Books: sách tranh song ngữ Việt – Anh, để bé học tiếng Anh qua những câu chuyện.",
    why: "Vì sao là đôi cá?",
    meaning: [
      "Hai chú cá bơi nối đuôi nhau thành một vòng tròn: con này đi đến đâu, con kia theo đến đó, và chẳng con nào đi trước. Sách song ngữ cũng vậy — tiếng Việt và tiếng Anh bơi cạnh nhau trên từng trang, để bé đọc bên này mà hiểu bên kia, và học một ngôn ngữ mới bằng một câu chuyện chứ không bằng một bài học.",
    ],
    en: {
      title: "Bilingual Books",
      tagline: "Two languages, one story.",
      why: "Why two fish?",
      meaning: [
        "Two fish swim nose to tail in a circle: wherever one goes the other follows, and neither leads. A bilingual book works the same way — Vietnamese and English swim side by side on every page, so a child reads one and understands the other, and learns a new language through a story rather than a lesson.",
      ],
    },
  },
  "bach-khoa": {
    seo: "Tủ sách Bách khoa của San Hô Books: bách khoa toàn thư cho trẻ em về nghệ thuật, giác quan, cờ các nước, âm nhạc, ngôn từ, cơ thể và đôi bàn tay.",
    why: "Vì sao là bạch tuộc?",
    meaning: [
      "Bạch tuộc có chừng năm trăm triệu tế bào thần kinh, và khoảng hai phần ba trong số đó nằm ở tám cánh tay. Mỗi cánh tay tự sờ, tự nếm, tự lần tìm, như thể tám cái đầu tò mò cùng khám phá một lúc. Ở rạn san hô, chẳng con vật nào tò mò hơn.",
      "Bách khoa toàn thư cho trẻ em của San Hô cũng vươn ra nhiều hướng: nghệ thuật, các giác quan, lá cờ các nước, âm nhạc, ngôn từ, cơ thể, đôi bàn tay. Cánh tay thứ tám để dành cho câu hỏi tiếp theo của bé.",
    ],
    arms: {
      topics: {
        5273: "Nghệ thuật",
        5264: "Giác quan",
        5170: "Lá cờ",
        4985: "Âm nhạc",
        4977: "Ngôn từ",
        4785: "Cơ thể",
        4645: "Đôi tay",
      },
      free: "Câu hỏi tiếp theo?",
    },
  },
};

/** The small line over a book on its shelf's page: what the book is to the shelf. */
export function shelfCardLabel(slug: ShelfSlug, book: Book, i: number, count: number): string | null {
  switch (slug) {
    case "gioi":
      return book.tag;
    case "van-hoc":
      return book.genre && book.genre.length <= 24 ? book.genre : null;
    case "phi-hu-cau":
      // Newest first, so the newest book is the newest (largest) chamber.
      return `Khoang ${String(count - i).padStart(2, "0")}`;
    case "thieu-nhi":
      return book.pages ? `${book.pages} trang` : null;
    case "song-ngu":
      return "Việt · Anh";
    case "bach-khoa":
      return SHELF_PAGES["bach-khoa"].arms?.topics[book.id] ?? null;
  }
}

/**
 * A shelf's books (in its `booksOn` order) as its page sends them to its 3D
 * shelf, each with what it is to the shelf; two editions of one book on a
 * shelf say which is which.
 */
export function shelfBooks(shelf: Shelf, books: Book[]): ShelfBook[] {
  const sameTitle = new Map<string, number>();
  for (const b of books) sameTitle.set(b.title, (sameTitle.get(b.title) ?? 0) + 1);
  return books.map((b, i) => {
    const label = shelfCardLabel(shelf.slug, b, i, books.length) ?? b.tag;
    const edition = (sameTitle.get(b.title) ?? 0) > 1 && b.format ? copy.formats[b.format] : null;
    return toShelfBook(b, shelf.slug, edition ? `${label} · ${edition}` : label);
  });
}
