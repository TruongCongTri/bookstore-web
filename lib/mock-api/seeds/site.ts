import type { CheckoutOptionsDto, SiteSettingsDto } from "@/lib/api/contracts";

/** Who the shop is: the seller every policy names (Nghị định 52/2013, as amended by 85/2021). */
export const SELLER = {
  name: "Công ty Cổ phần Sách và Truyền thông San Hô",
  shortName: "Sách & Truyền thông San Hô",
  taxCode: "0109727869",
  address: ["55 Trương Công Giai, Dịch Vọng", "Cầu Giấy, Hà Nội"],
  hotline: "0867 808 670",
  email: "info@sanhobooks.com",
  website: "sanhobooks.com",
};

export const SITE_SETTINGS: SiteSettingsDto = {
  name: "San Hô Books",
  title: "San Hô Books — Sách hay cho độc giả Việt",
  description:
    "Bắt đầu từ niềm đam mê sách vở, San Hô Books mang những đầu sách chất lượng về cả nội dung lẫn hình thức đến với độc giả Việt Nam: văn học, phi hư cấu và sách thiếu nhi, đọc thử từng trang trên tủ sách 3D.",
  keywords: ["San Hô Books", "sách", "mua sách", "sách văn học", "sách phi hư cấu", "sách thiếu nhi", "sách tranh", "đọc thử", "nhà sách"],
  company: SELLER,
  storeUrl: "https://sanhobooks.com",
  social: [
    { label: "Facebook", url: "https://facebook.com/SanHoBooks" },
    { label: "San Hô Kids", url: "https://facebook.com/sanhokids" },
  ],
  about: {
    word: "San hô",
    gloss: "danh từ · tiếng Anh: coral",
    meaning:
      "Những sinh vật nhỏ bé sống quần tụ bên nhau, bồi đắp từng chút một qua năm tháng thành rạn san hô — nơi muôn loài tìm về trú ẩn. Mỗi cuốn sách của San Hô là một nhánh nhỏ như thế; cùng nhau, chúng thành một rạn sách để bạn tìm về.",
    manifesto:
      "Bắt đầu từ niềm đam mê sách vở, San Hô Books được thành lập nhằm mang những đầu sách chất lượng về cả nội dung lẫn hình thức đến với độc giả Việt Nam. Với sự nâng niu và chăm chút đối với từng sản phẩm, chúng tôi chọn những tác phẩm có thể đồng hành lâu dài — văn chương, sách tranh, những cuốn sách giúp ta hiểu mình và hiểu đời hơn một chút.",
  },
};

export const CHECKOUT_OPTIONS: CheckoutOptionsDto = {
  shipping: [
    { id: "hanoi", label: "Nội thành Hà Nội", fee: 20000, currency: "VND", deliveryTime: "2–3 ngày" },
    { id: "provinces", label: "Tỉnh thành khác", fee: 40000, currency: "VND", deliveryTime: "2–5 ngày" },
  ],
  payment: {
    methods: [
      { id: "bank-transfer", label: "Chuyển khoản" },
      { id: "cod", label: "Tiền mặt khi nhận (COD)" },
    ],
    note: "Chuyển khoản hoặc tiền mặt khi nhận (COD)",
  },
};
