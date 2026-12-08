/**
 * San Hô Books' policies (Điều khoản, Bảo mật, Đổi trả, Vận chuyển), built on
 * the policies published on sanhobooks.com and written to what Vietnamese law
 * asks of a shop that sells online: who the seller is (Nghị định 52/2013 on
 * e-commerce, as amended by Nghị định 85/2021), what it does with personal
 * data and the reader's rights over it (Luật Bảo vệ dữ liệu cá nhân 2025),
 * what may not be done on the site (Luật An ninh mạng 2018), and consumers'
 * rights that no store policy can take away (Luật Bảo vệ quyền lợi người tiêu
 * dùng 2023). Have them reviewed by San Hô's legal adviser before relying on them.
 */

export interface LegalBlock {
  heading: string;
  /** Paragraphs, then an optional list. */
  body?: string[];
  list?: string[];
}

export interface LegalPage {
  slug: "dieu-khoan" | "bao-mat" | "doi-tra" | "van-chuyen";
  /** Short name (footer, tabs). */
  label: string;
  title: string;
  description: string;
  intro: string;
  blocks: LegalBlock[];
}

/** Last reviewed. */
export const LEGAL_UPDATED = "05/12/2026";

export const SELLER = {
  name: "Công ty Cổ phần Sách và Truyền thông San Hô",
  taxCode: "0109727869",
  address: "55 Trương Công Giai, Dịch Vọng, Cầu Giấy, Hà Nội",
  hotline: "0867 808 670",
  email: "info@sanhobooks.com",
  site: "sanhobooks.com",
};

const contact = `${SELLER.name} — ${SELLER.address}; hotline ${SELLER.hotline}; email ${SELLER.email}.`;

export const LEGAL_PAGES: LegalPage[] = [
  {
    slug: "dieu-khoan",
    label: "Điều khoản",
    title: "Điều khoản sử dụng",
    description: "Điều khoản sử dụng website và mua sách tại San Hô Books.",
    intro:
      "Các điều khoản này áp dụng khi quý khách truy cập, sử dụng website San Hô Books và đặt mua sách của chúng tôi. Việc tiếp tục sử dụng website đồng nghĩa với việc quý khách đồng ý với các điều khoản dưới đây.",
    blocks: [
      {
        heading: "1. Thông tin người bán",
        body: [
          `Website do ${SELLER.name} sở hữu và vận hành. Mã số doanh nghiệp/mã số thuế: ${SELLER.taxCode}. Trụ sở: ${SELLER.address}. Hotline: ${SELLER.hotline}. Email: ${SELLER.email}.`,
          "Thông tin về người bán, hàng hoá, giá, phí vận chuyển, phương thức thanh toán và chính sách đổi trả được công bố công khai trên website theo quy định về thương mại điện tử (Nghị định 52/2013/NĐ-CP, được sửa đổi, bổ sung bởi Nghị định 85/2021/NĐ-CP và các văn bản sửa đổi, thay thế).",
        ],
      },
      {
        heading: "2. Sử dụng website",
        list: [
          "Người dùng dưới 18 tuổi cần có sự đồng ý và giám sát của cha, mẹ hoặc người giám hộ khi đặt hàng.",
          "Quý khách chịu trách nhiệm về tính chính xác của thông tin cung cấp khi đặt hàng, và về việc giữ bí mật tài khoản, mật khẩu (nếu có).",
          "Nội dung website được dùng để tìm hiểu và mua sách; không được sử dụng cho mục đích thương mại hoặc nhân danh bên thứ ba khi chưa có sự đồng ý bằng văn bản của San Hô.",
          "Giỏ hàng, giao diện và lựa chọn khu vực giao hàng được lưu ngay trên thiết bị của quý khách (bộ nhớ trình duyệt), không gửi về máy chủ của San Hô. Xem thêm Chính sách bảo mật.",
        ],
      },
      {
        heading: "3. Hành vi bị nghiêm cấm",
        body: ["Theo Luật An ninh mạng số 24/2018/QH14 và pháp luật liên quan, quý khách không được sử dụng website để:"],
        list: [
          "Đăng tải, phát tán thông tin chống Nhà nước, xuyên tạc, vu khống, xúc phạm danh dự, nhân phẩm, uy tín của tổ chức, cá nhân, hoặc thông tin sai sự thật;",
          "Tấn công, xâm nhập trái phép, làm gián đoạn hoạt động của website; phát tán mã độc; dùng công cụ tự động thu thập dữ liệu gây ảnh hưởng đến hệ thống;",
          "Chiếm đoạt, mua bán, sử dụng trái phép thông tin, dữ liệu cá nhân của người khác;",
          "Mạo danh San Hô hoặc người khác, hoặc thực hiện hành vi gian lận khi đặt hàng, thanh toán.",
        ],
      },
      {
        heading: "4. Đơn hàng và giá",
        list: [
          "Giá bán hiển thị trên website là giá đã bao gồm thuế giá trị gia tăng (nếu có), chưa gồm phí vận chuyển; phí vận chuyển được hiển thị trước khi quý khách xác nhận đặt hàng.",
          "Hợp đồng mua bán được giao kết khi San Hô xác nhận đơn hàng qua email hoặc điện thoại. Trường hợp giá hoặc thông tin sản phẩm hiển thị sai do lỗi kỹ thuật, San Hô sẽ liên hệ để quý khách lựa chọn tiếp tục hoặc huỷ đơn; khoản đã thanh toán (nếu có) được hoàn lại đầy đủ.",
          "Sách “Đặt trước” và “Sắp phát hành” chỉ được giao khi phát hành; San Hô thông báo khi có thay đổi về thời gian phát hành.",
        ],
      },
      {
        heading: "5. Sở hữu trí tuệ",
        body: [
          "Nội dung, hình ảnh, thiết kế, mã nguồn của website và nội dung các ấn phẩm thuộc quyền sở hữu của San Hô hoặc bên cấp phép cho San Hô, được bảo hộ theo Luật Sở hữu trí tuệ và các điều ước quốc tế mà Việt Nam là thành viên. Mọi hình thức sao chép, sử dụng khi chưa được phép đều bị nghiêm cấm.",
        ],
      },
      {
        heading: "6. Khiếu nại và giải quyết tranh chấp",
        body: [
          `Mọi phản ánh, khiếu nại xin gửi về ${contact} San Hô tiếp nhận, phản hồi và giải quyết khiếu nại theo Luật Bảo vệ quyền lợi người tiêu dùng số 19/2023/QH15.`,
          "Tranh chấp được ưu tiên giải quyết bằng thương lượng, hoà giải; nếu không đạt được thoả thuận, các bên có thể đưa tranh chấp ra Trọng tài hoặc Toà án có thẩm quyền tại Việt Nam. Các điều khoản này được điều chỉnh bởi pháp luật Việt Nam.",
        ],
      },
      {
        heading: "7. Thay đổi điều khoản",
        body: [
          "San Hô có thể cập nhật các điều khoản này. Bản cập nhật có hiệu lực kể từ ngày đăng trên website; ngày cập nhật được ghi ở đầu trang. Đơn hàng đã được xác nhận áp dụng điều khoản tại thời điểm đặt hàng.",
        ],
      },
    ],
  },
  {
    slug: "bao-mat",
    label: "Bảo mật",
    title: "Chính sách bảo mật và bảo vệ dữ liệu cá nhân",
    description: "Cách San Hô Books thu thập, sử dụng và bảo vệ dữ liệu cá nhân của quý khách.",
    intro:
      "San Hô tôn trọng và bảo vệ dữ liệu cá nhân của quý khách theo Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15, Luật An ninh mạng số 24/2018/QH14 và các văn bản hướng dẫn. Chính sách này cho biết chúng tôi xử lý những dữ liệu nào, vì sao, trong bao lâu, và quyền của quý khách.",
    blocks: [
      {
        heading: "1. Bên kiểm soát và xử lý dữ liệu",
        body: [
          `${SELLER.name} (mã số thuế ${SELLER.taxCode}), ${SELLER.address}. Liên hệ về dữ liệu cá nhân: ${SELLER.email}, hotline ${SELLER.hotline}.`,
        ],
      },
      {
        heading: "2. Dữ liệu chúng tôi xử lý",
        list: [
          "Khi quý khách đặt hàng: họ tên, số điện thoại, email, địa chỉ giao hàng, ghi chú đơn hàng, thông tin thanh toán cần thiết để đối soát (San Hô không lưu số thẻ thanh toán).",
          "Khi quý khách liên hệ hoặc đăng ký nhận tin: tên, email và nội dung trao đổi.",
          "Trên website này: giỏ hàng, giao diện (Sáng / Màu sách / Tối) và khu vực giao hàng được lưu trong bộ nhớ trình duyệt trên thiết bị của quý khách; chúng không được gửi về máy chủ của San Hô, và quý khách có thể xoá bất cứ lúc nào bằng cách xoá dữ liệu trang web trong trình duyệt.",
          "Dữ liệu kỹ thuật tối thiểu do máy chủ ghi nhận khi truy cập (địa chỉ IP, loại trình duyệt, thời điểm truy cập) để bảo đảm an toàn, an ninh mạng cho hệ thống.",
          "San Hô không thu thập dữ liệu cá nhân nhạy cảm và không dùng công cụ theo dõi quảng cáo của bên thứ ba trên website này.",
        ],
      },
      {
        heading: "3. Mục đích xử lý",
        list: [
          "Xác nhận, xử lý, giao đơn hàng; thanh toán, hoàn tiền; chăm sóc khách hàng, giải quyết đổi trả và khiếu nại;",
          "Gửi thông tin về sách mới và sự kiện — chỉ khi quý khách đồng ý, và quý khách có thể huỷ đăng ký bất cứ lúc nào;",
          "Bảo đảm an toàn hệ thống, phòng chống gian lận; thực hiện nghĩa vụ kế toán, thuế và yêu cầu hợp pháp của cơ quan nhà nước có thẩm quyền.",
        ],
        body: ["San Hô chỉ xử lý dữ liệu cá nhân khi có sự đồng ý của quý khách hoặc khi pháp luật cho phép không cần sự đồng ý (ví dụ để thực hiện hợp đồng mua bán mà quý khách là một bên, hoặc thực hiện nghĩa vụ theo quy định của pháp luật)."],
      },
      {
        heading: "4. Chia sẻ dữ liệu",
        body: ["San Hô không bán dữ liệu cá nhân. Dữ liệu chỉ được cung cấp, trong phạm vi cần thiết, cho:"],
        list: [
          "Đơn vị vận chuyển (họ tên, số điện thoại, địa chỉ giao hàng) để giao sách;",
          "Ngân hàng, tổ chức cung ứng dịch vụ thanh toán để thực hiện và đối soát giao dịch;",
          "Nhà cung cấp hạ tầng (máy chủ, email) có cam kết bảo mật với San Hô;",
          "Cơ quan nhà nước có thẩm quyền theo yêu cầu hợp pháp.",
        ],
      },
      {
        heading: "5. Thời gian lưu trữ",
        body: [
          "Dữ liệu đơn hàng được lưu trong thời gian cần thiết để thực hiện mục đích nêu trên và theo thời hạn lưu trữ chứng từ kế toán, thuế theo quy định; dữ liệu nhận tin được lưu đến khi quý khách huỷ đăng ký. Hết thời hạn, dữ liệu được xoá hoặc huỷ theo cách không thể khôi phục.",
        ],
      },
      {
        heading: "6. Quyền của quý khách",
        body: ["Theo Luật Bảo vệ dữ liệu cá nhân, quý khách có quyền:"],
        list: [
          "Được biết về việc xử lý dữ liệu cá nhân của mình;",
          "Đồng ý hoặc không đồng ý, và rút lại sự đồng ý (việc rút lại không ảnh hưởng đến tính hợp pháp của việc xử lý trước đó);",
          "Truy cập, xem, chỉnh sửa hoặc yêu cầu chỉnh sửa dữ liệu của mình;",
          "Yêu cầu xoá, hạn chế xử lý, hoặc yêu cầu cung cấp dữ liệu cá nhân của mình;",
          "Phản đối việc xử lý dữ liệu, kể cả cho mục đích quảng cáo, tiếp thị;",
          "Khiếu nại, tố cáo, khởi kiện và yêu cầu bồi thường thiệt hại theo quy định của pháp luật.",
        ],
      },
      {
        heading: "7. Cách thực hiện quyền",
        body: [
          `Gửi yêu cầu tới ${SELLER.email} hoặc gọi ${SELLER.hotline}, ghi rõ họ tên, số điện thoại hoặc email đã dùng khi đặt hàng và nội dung yêu cầu. San Hô có thể xác minh danh tính trước khi thực hiện, và trả lời trong thời hạn pháp luật quy định. Việc thực hiện quyền không mất phí, trừ trường hợp pháp luật có quy định khác.`,
        ],
      },
      {
        heading: "8. Bảo vệ dữ liệu",
        body: [
          "Website sử dụng kết nối mã hoá (HTTPS). Dữ liệu được lưu trên hệ thống có kiểm soát truy cập, chỉ nhân sự có nhiệm vụ mới được tiếp cận. Khi xảy ra sự cố lộ, mất dữ liệu cá nhân, San Hô sẽ thông báo cho cơ quan chuyên trách bảo vệ dữ liệu cá nhân và cho quý khách bị ảnh hưởng theo quy định của pháp luật.",
          "Quý khách lưu ý không gửi thông tin thanh toán chi tiết qua email hoặc mạng xã hội.",
        ],
      },
      {
        heading: "9. Dữ liệu cá nhân của trẻ em",
        body: [
          "Website hướng tới người mua là người lớn. San Hô chỉ xử lý dữ liệu cá nhân của trẻ em khi có sự đồng ý của cha, mẹ hoặc người giám hộ (và của trẻ khi pháp luật yêu cầu), theo nguyên tắc bảo vệ quyền và lợi ích tốt nhất của trẻ em.",
        ],
      },
    ],
  },
  {
    slug: "doi-tra",
    label: "Đổi trả",
    title: "Chính sách đổi trả và hoàn tiền",
    description: "Điều kiện, thời hạn và cách đổi trả sách tại San Hô Books.",
    intro:
      "San Hô muốn mỗi cuốn sách đến tay quý khách đúng và nguyên vẹn. Chính sách này không làm hạn chế các quyền của người tiêu dùng theo Luật Bảo vệ quyền lợi người tiêu dùng số 19/2023/QH15: với hàng hoá có khuyết tật hoặc không đúng như đã cam kết, San Hô chịu trách nhiệm theo quy định của pháp luật.",
    blocks: [
      {
        heading: "1. Trường hợp được đổi trả",
        list: [
          "Sách lỗi in ấn, đóng xén (thiếu trang, lỗi trang, bong gáy…);",
          "Sách hư hỏng trong quá trình vận chuyển (móp, rách, ướt, trầy xước);",
          "Giao sai tên sách, sai số lượng hoặc thiếu quà tặng kèm so với đơn hàng.",
        ],
        body: ["Sách thuộc chương trình khuyến mại, giảm giá vẫn được đổi trả khi thuộc các trường hợp trên; San Hô không nhận đổi trả vì lý do thay đổi ý định với sách khuyến mại."],
      },
      {
        heading: "2. Thời hạn",
        list: [
          "Sai, thiếu hàng hoặc hư hỏng do vận chuyển: vui lòng báo trong vòng 24 giờ kể từ khi nhận hàng, kèm ảnh hoặc video, để San Hô đối chiếu với đơn vị vận chuyển;",
          "Lỗi in ấn, đóng xén và các trường hợp còn lại: trong vòng 03 ngày kể từ ngày nhận hàng;",
          "Mỗi đơn hàng được đổi 01 lần.",
        ],
      },
      {
        heading: "3. Điều kiện sản phẩm",
        list: [
          "Sách còn nguyên vẹn như khi nhận (trừ lỗi của nhà sản xuất hoặc hư hỏng do vận chuyển), còn đủ quà tặng, phụ kiện đi kèm (nếu có);",
          "San Hô có thể từ chối đổi trả nếu sách bị hư hỏng do quá trình sử dụng của quý khách.",
        ],
      },
      {
        heading: "4. Kiểm tra khi nhận hàng",
        body: [
          "Quý khách được mở thùng hàng của San Hô để kiểm tra trước khi nhận. Việc kiểm tra không bao gồm mở niêm phong riêng của từng sản phẩm hay dùng thử. Nếu thùng hàng có dấu hiệu bị tác động, sai hoặc thiếu sách, quý khách có thể từ chối nhận và báo ngay cho San Hô. Trước khi ký biên bản đồng kiểm với nhân viên giao hàng, quý khách vui lòng kiểm tra kỹ.",
        ],
      },
      {
        heading: "5. Cách đổi trả",
        list: [
          `Liên hệ ${SELLER.hotline} hoặc ${SELLER.email}, nêu mã đơn hàng, tên sách và tình trạng, kèm ảnh hoặc video;`,
          "San Hô xác nhận và hướng dẫn gửi trả; phí vận chuyển đổi trả do San Hô chịu với các trường hợp lỗi từ phía San Hô hoặc đơn vị vận chuyển;",
          "Sau khi nhận và kiểm tra sách, San Hô đổi sách mới cùng loại hoặc hoàn tiền theo lựa chọn của quý khách.",
        ],
      },
      {
        heading: "6. Hoàn tiền",
        list: [
          "Đơn chuyển khoản hoặc thanh toán khi nhận hàng (COD): hoàn qua tài khoản ngân hàng quý khách cung cấp;",
          "Đơn thanh toán bằng thẻ: hoàn về tài khoản thẻ đã dùng để thanh toán;",
          "San Hô thông báo khi hoàn tiền; thời gian tiền về tài khoản tuỳ ngân hàng của quý khách.",
        ],
      },
    ],
  },
  {
    slug: "van-chuyen",
    label: "Vận chuyển",
    title: "Thanh toán và vận chuyển",
    description: "Phí, thời gian giao hàng và phương thức thanh toán tại San Hô Books.",
    intro: "San Hô giao sách trên toàn quốc. Phí và thời gian giao hàng được hiển thị trong giỏ hàng trước khi quý khách xác nhận đơn.",
    blocks: [
      {
        heading: "1. Phí và thời gian giao hàng",
        list: [
          "Nội thành Hà Nội: 20.000đ/đơn, giao trong 2–3 ngày kể từ khi xác nhận đơn hàng;",
          "Các tỉnh thành khác: 40.000đ/đơn, giao trong 2–5 ngày kể từ khi xác nhận đơn hàng;",
          "Thời gian giao hàng không tính ngày lễ, Tết và Chủ nhật. Quý khách không phải trả thêm khoản phí nào khác khi nhận hàng.",
        ],
      },
      {
        heading: "2. Sách đặt trước và tạm hết hàng",
        body: [
          "Thời gian giao hàng trên không áp dụng với đơn có sách “Đặt trước”, sách chưa phát hành hoặc tạm hết hàng: đơn được giao khi có đủ sách. San Hô sẽ liên hệ nếu quý khách muốn tách đơn hoặc huỷ phần chưa có sách.",
        ],
      },
      {
        heading: "3. Phương thức thanh toán",
        list: [
          "Thanh toán khi nhận hàng (COD);",
          "Chuyển khoản ngân hàng: Công ty CP Sách và Truyền thông San Hô — số tài khoản 012575398 tại VIB, CN Sở Giao Dịch. Nội dung chuyển khoản: họ tên và số điện thoại đặt hàng.",
        ],
        body: ["San Hô không yêu cầu quý khách cung cấp mật khẩu, mã OTP hay thông tin thẻ qua điện thoại, tin nhắn hoặc email. Nếu nhận được yêu cầu như vậy, vui lòng báo cho chúng tôi."],
      },
      {
        heading: "4. Nhận hàng",
        body: [
          "Quý khách được kiểm tra hàng trước khi nhận (xem Chính sách đổi trả, mục Kiểm tra khi nhận hàng). Nếu không liên lạc được để giao hàng sau nhiều lần, đơn hàng có thể bị huỷ; khoản đã thanh toán (nếu có) được hoàn lại.",
        ],
      },
      {
        heading: "5. Mua trực tiếp",
        body: [
          "Sách San Hô có tại hệ thống cửa hàng văn phòng phẩm Hồng Hà trên cả nước và văn phòng San Hô, 55 Trương Công Giai, Cầu Giấy, Hà Nội.",
        ],
      },
    ],
  },
];

export const legalPage = (slug: LegalPage["slug"]) => LEGAL_PAGES.find((p) => p.slug === slug)!;
