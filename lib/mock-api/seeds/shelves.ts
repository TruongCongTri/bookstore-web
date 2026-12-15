import type { MotifId } from "@/lib/motifs";
import type { ProductRecord } from "../records";

/*
 * The shelves ("tủ sách") San Hô Books is known for, as the backend keeps
 * them: each a creature of the reef that says what its books are. Five are
 * the store's categories (a book's `tag`); the sixth, Giới, is hand-picked
 * across them, and its books stay on their category's shelf too but wear
 * the seahorse. Then each shelf page's copy, and what each book is to its
 * shelf (`labelFor`).
 */

export interface ShelfSeed {
  slug: string;
  name: string;
  title: string;
  english: string;
  motif: MotifId;
  creature: string;
  tagline: string;
  /** For a category shelf: the books' `tag`. */
  tag: string | null;
  /** For a hand-picked shelf: its books, by product id, in the order they were picked. */
  picks?: readonly number[];
  kids?: boolean;
}

export interface ShelfPageSeed {
  seo: string;
  why: string;
  meaning: string[];
  en?: { title: string; tagline: string; why: string; meaning: string[] };
  colors?: { note: string; swatches: { name: string; stands: string; css: string }[] };
  plate?: { caption: string; chamber: string; septum: string; siphuncle: string; first: string };
  arms?: { topics: Record<number, string>; free: string };
}

/**
 * Tủ sách Giới: books on gender — women's voices, the body and consent,
 * marriage, love between men, a woman's name put right by history. Add or
 * remove a book by its product id (the number in its sanhobooks.com admin).
 */
const GIOI_PICKS = [
  3974, // Mắt Nào Xanh Nhất — Toni Morrison: a black girl who prays for blue eyes
  4369, // Đây Là Lạc Thú — Mary Gaitskill: #MeToo, from both sides
  5228, // Bảy Người Chồng Của Evelyn Hugo — Taylor Jenkins Reid
  5197, // Hôm nay một người đàn bà hóa điên trong siêu thị — Hilma Wolitzer
  5200, // Người tình ác quỷ — Shirley Jackson: women worn down by the everyday
  4816, // Thị Lộ Chính Danh (bìa cứng) — Nguyễn Thị Lộ's name restored
  5334, // Thị Lộ Chính Danh (bìa dẻo)
  5608, // Một ngày trong đời — ChuKim: a society that assigns its children's sex
  5351, // Chặng cuối — Graham Norton: a gay man driven out of his village, coming home
] as const;

export const SHELVES: readonly ShelfSeed[] = [
  {
    slug: "gioi",
    name: "Giới",
    title: "Tủ sách Giới",
    english: "On gender",
    motif: "seahorse",
    creature: "Cá ngựa",
    tagline: "Ở loài cá ngựa, cá bố mang thai.",
    tag: null,
    picks: GIOI_PICKS,
  },
  {
    slug: "van-hoc",
    name: "Văn học",
    title: "Tủ sách Văn học",
    english: "Fiction",
    motif: "pearl",
    creature: "Ngọc trai",
    tagline: "Một câu chuyện hay lớn lên như ngọc: từng lớp, từng lớp.",
    tag: "Văn học",
  },
  {
    slug: "phi-hu-cau",
    name: "Phi hư cấu",
    title: "Tủ sách Phi hư cấu",
    english: "Non-fiction",
    motif: "nautilus",
    creature: "Ốc anh vũ",
    tagline: "Hiểu thêm một điều là dọn sang một khoang rộng hơn.",
    tag: "Phi hư cấu",
  },
  {
    slug: "thieu-nhi",
    name: "Thiếu nhi",
    title: "Tủ sách Thiếu nhi",
    english: "Picture books",
    motif: "starfish",
    creature: "Sao biển",
    tagline: "Những ngôi sao vừa tầm mắt bé.",
    tag: "Thiếu nhi",
    kids: true,
  },
  {
    slug: "song-ngu",
    name: "Song ngữ",
    title: "Tủ sách Song ngữ",
    english: "Bilingual books",
    motif: "twofish",
    creature: "Đôi cá",
    tagline: "Hai ngôn ngữ, một câu chuyện.",
    tag: "Song ngữ",
    kids: true,
  },
  {
    slug: "bach-khoa",
    name: "Bách khoa",
    title: "Tủ sách Bách khoa",
    english: "Encyclopedias for children",
    motif: "octopus",
    creature: "Bạch tuộc",
    tagline: "Tám cánh tay, tám hướng tò mò.",
    tag: "Bách khoa",
    kids: true,
  },
];

const PICKED = new Map<number, string>(SHELVES.flatMap((s) => (s.picks ?? []).map((id) => [id, s.slug] as const)));

/** Whether the book is on the shelf (a hand-picked shelf's books are on their category's shelf too). */
export const isOnShelf = (shelf: ShelfSeed, book: Pick<ProductRecord, "id" | "tag">) =>
  shelf.picks ? shelf.picks.includes(book.id) : book.tag === shelf.tag;

/** The shelf a book wears: a hand-picked shelf first, else its category's; none (the coral) for the rest. */
export function shelfOf(book: Pick<ProductRecord, "id" | "tag">): string | null {
  return PICKED.get(book.id) ?? SHELVES.find((s) => s.tag !== null && s.tag === book.tag)?.slug ?? null;
}

/**
 * A shelf's books in the shelf's own order: a category's newest first (by
 * product id), hand-picked ones as picked. The shelf's page, its 3D row and
 * a book page opened from it all go by this order.
 */
export function booksOn<B extends Pick<ProductRecord, "id" | "tag">>(shelf: ShelfSeed, books: readonly B[]): B[] {
  if (!shelf.picks) return books.filter((b) => isOnShelf(shelf, b)).sort((a, b) => b.id - a.id);
  const byId = new Map(books.map((b) => [b.id, b]));
  return shelf.picks.map((id) => byId.get(id)).filter((b): b is B => !!b);
}

export const SHELF_PAGES: Record<string, ShelfPageSeed> = {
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

/** The small line over a book on its shelf's page: what the book is to the shelf (`i` of `count`, in shelf order). */
export function labelFor(slug: string, book: ProductRecord, i: number, count: number): string {
  switch (slug) {
    case "gioi":
      return book.tag;
    case "van-hoc":
      return book.genre && book.genre.length <= 24 ? book.genre : book.tag;
    case "phi-hu-cau":
      // Newest first, so the newest book is the newest (largest) chamber.
      return `Khoang ${String(count - i).padStart(2, "0")}`;
    case "thieu-nhi":
      return book.pages ? `${book.pages} trang` : book.tag;
    case "song-ngu":
      return "Việt · Anh";
    case "bach-khoa":
      return SHELF_PAGES["bach-khoa"].arms?.topics[book.id] ?? book.tag;
    default:
      return book.tag;
  }
}
