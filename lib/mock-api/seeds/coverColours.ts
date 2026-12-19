/*
 * The colours read off each book's cover: `edge` along its spine side, `main` what fills most of it (`coverColours`
 * in components/three/imageTools.ts). Made by scripts/bake-cover-colours.mjs (see there for how they are read, and
 * why here and not in the browser): do not edit by hand. Bake it again after books are added or covers change.
 *
 * By WooCommerce product id, as designs.ts. `cover` is the picture they were read off, the book's small cover:
 * they hold for that picture only.
 */
import type { Hex } from "@/lib/api/contracts";

export const COVER_COLOURS: Record<number, { cover: string; edge: Hex; main: Hex }> = {
  3373: {
    // Chú Cáo Da Hổ
    cover: "https://sanhobooks.com/wp-content/uploads/2021/11/Cao-da-ho_bia-truoc-300x450.jpg",
    edge: "#91d6f1",
    main: "#fbf3e4",
  },
  3400: {
    // Cáo Trong Đêm
    cover: "https://sanhobooks.com/wp-content/uploads/2021/12/Cao-dem_bia-truoc-300x450.jpg",
    edge: "#386c96",
    main: "#367098",
  },
  3403: {
    // Cáo Chống Lại Mùa Đông
    cover: "https://sanhobooks.com/wp-content/uploads/2021/01/Cao-mau-dong_bia-truoc-300x450.jpg",
    edge: "#a8dad7",
    main: "#a7d9d6",
  },
  3455: {
    // Cáo Thi Nhảy
    cover: "https://sanhobooks.com/wp-content/uploads/2021/03/Cao-thi-nhay_bia-truoc-300x450.jpg",
    edge: "#f4f2e8",
    main: "#90cde2",
  },
  3458: {
    // Cáo Đi Muộn
    cover: "https://sanhobooks.com/wp-content/uploads/2021/04/Cao-thi-di-muon_bia-truoc-300x450.jpg",
    edge: "#feed69",
    main: "#fded6b",
  },
  3464: {
    // Cáo Đạp Xe
    cover: "https://sanhobooks.com/wp-content/uploads/2021/12/Cao-dap-xe_bia-truoc-300x450.jpg",
    edge: "#f9f1e6",
    main: "#f9f1e5",
  },
  3719: {
    // Pippin Học Vẽ Chân Dung
    cover: "https://sanhobooks.com/wp-content/uploads/2022/02/Pinpin_bia-truoc_1-300x450.jpg",
    edge: "#a8c4d8",
    main: "#a5d1c8",
  },
  3724: {
    // Tớ (Không) Biết Bay
    cover: "https://sanhobooks.com/wp-content/uploads/2022/02/I-can-fly_bia-truoc_1-300x450.jpg",
    edge: "#a7def3",
    main: "#a7def3",
  },
  3727: {
    // Chiếc Sofa Hoàn Hảo
    cover: "https://sanhobooks.com/wp-content/uploads/2022/02/Sofa_bia-truoc_1-300x450.jpg",
    edge: "#fdfdfd",
    main: "#fcfcfc",
  },
  3729: {
    // Buổi Cắm Trại Hoàn Hảo
    cover: "https://sanhobooks.com/wp-content/uploads/2022/02/Camping_bia-truoc-bop-300x450.jpg",
    edge: "#fefefe",
    main: "#fdfdfd",
  },
  3732: {
    // Willow Nhút Nhát
    cover: "https://sanhobooks.com/wp-content/uploads/2022/02/Willow_bia-truoc-300x450.jpg",
    edge: "#fcf6ea",
    main: "#faf3ea",
  },
  3969: {
    // Ta Vẫn Luôn Sống Trong Lâu Đài
    cover: "https://sanhobooks.com/wp-content/uploads/2022/04/lau-dai_bia-truoc_2-300x450.jpg",
    edge: "#066c55",
    main: "#2c3131",
  },
  3974: {
    // Mắt Nào Xanh Nhất
    cover: "https://sanhobooks.com/wp-content/uploads/2022/05/mat-nao-xanh-nhat-bia-truoc-300x450.jpg",
    edge: "#242629",
    main: "#24262a",
  },
  4359: {
    // Chủ Nghĩa Khắc Kỉ 101
    cover: "https://sanhobooks.com/wp-content/uploads/2022/05/khac-ki_bia-truoc-1-300x450.jpg",
    edge: "#364e70",
    main: "#153159",
  },
  4369: {
    // Đây Là Lạc Thú
    cover: "https://sanhobooks.com/wp-content/uploads/2022/05/lac-thu_bia-truoc-2-300x450.jpg",
    edge: "#f48648",
    main: "#f48747",
  },
  4393: {
    // Công Xưởng Xanh Của Apolline
    cover: "https://sanhobooks.com/wp-content/uploads/2021/02/apolline-300x434.jpg",
    edge: "#fefefe",
    main: "#fdfefd",
  },
  4465: {
    // Gerda: Câu Chuyện Về Lòng Dũng Cảm
    cover: "https://sanhobooks.com/wp-content/uploads/2022/06/gerda-cau-chuyen-ve-long-dung-cam-300x450.jpg",
    edge: "#ce9472",
    main: "#f3ae76",
  },
  4466: {
    // Gerda: Câu Chuyện Cá Voi
    cover: "https://sanhobooks.com/wp-content/uploads/2022/06/gerda-cau-chuyen-ca-voi-300x450.jpg",
    edge: "#87adaa",
    main: "#8db1ad",
  },
  4645: {
    // Tỏ Tường Tay Ta
    cover: "https://sanhobooks.com/wp-content/uploads/2022/08/hand_bia-truoc-300x450.jpg",
    edge: "#f2c634",
    main: "#f2c634",
  },
  4774: {
    // Monet’s Cat
    cover: "https://sanhobooks.com/wp-content/uploads/2022/09/Untitled-1-300x450.jpg",
    edge: "#f7fbf2",
    main: "#f9faf2",
  },
  4785: {
    // Sổ tay bác sĩ nhí
    cover: "https://sanhobooks.com/wp-content/uploads/2022/09/Little-Doctors-Book_bia-truoc_web-300x450.jpg",
    edge: "#f9d051",
    main: "#fad777",
  },
  4877: {
    // Chủ Nghĩa Khoái Lạc 101
    cover: "https://sanhobooks.com/wp-content/uploads/2022/12/khoai-lac_bia-truoc-300x437.jpg",
    edge: "#572365",
    main: "#461a57",
  },
  4890: {
    // Du hành trong thế giới nội tâm
    cover: "https://sanhobooks.com/wp-content/uploads/2022/12/A-Journey-Within_bia-truoc_web-300x450.jpg",
    edge: "#304d95",
    main: "#fbfafb",
  },
  4977: {
    // Lịch Sử Ngôn Từ Cho Trẻ Em
    cover: "https://sanhobooks.com/wp-content/uploads/2023/02/History-Of-Words_bia-truoc_web-300x450.jpg",
    edge: "#f166a7",
    main: "#f066a7",
  },
  4985: {
    // Lịch sử âm nhạc cho trẻ em
    cover: "https://sanhobooks.com/wp-content/uploads/2023/02/history-of-music_bia-truoc_web-300x450.jpg",
    edge: "#f8901f",
    main: "#f7901e",
  },
  5066: {
    // Điệu foxtrot Thượng Hải
    cover: "https://sanhobooks.com/wp-content/uploads/2023/04/Dieu-foxtrot-thuong-hai_bia-truoc_web-300x450.jpg",
    edge: "#69894e",
    main: "#68894a",
  },
  5124: {
    // Đứa Trẻ Bên Trong Bạn
    cover: "https://sanhobooks.com/wp-content/uploads/2023/07/dua-tre-_bia-truoc-300x417.jpg",
    edge: "#fdf69a",
    main: "#fef69a",
  },
  5147: {
    // Bóng Tối Bao La
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/vn-11134207-7qukw-lk7mgj3ufhtu0e-300x300.webp",
    edge: "#0c1d2c",
    main: "#0b1d29",
  },
  5157: {
    // Dự án Đầu Voi Đuôi Chuột: Cuộc tẩu thoát
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/vn-11134207-7qukw-lk94qis3c14836-300x300.webp",
    edge: "#092f33",
    main: "#0e2e34",
  },
  5170: {
    // Phấp phới cờ bay
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/vn-11134207-7r98o-lplsqe96o0nv53-300x300.webp",
    edge: "#e87423",
    main: "#e8b023",
  },
  5197: {
    // Hôm nay một người đàn bà hóa điên trong siêu thị
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/Hom-nay-mot-nguoi-dan-ba-hoa-dien-trong-sieu-thi_bia-truoc-300x443.jpg",
    edge: "#f490aa",
    main: "#f490aa",
  },
  5200: {
    // Người tình ác quỷ
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/Ac-quy_bia-truoc-300x443.jpg",
    edge: "#ea912e",
    main: "#ec9431",
  },
  5217: {
    // Tuyến phong cảnh đô thị
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/Tuyen-phong-canh-do-thi_bia-truoc-300x428.jpg",
    edge: "#f4d66d",
    main: "#f6d56c",
  },
  5228: {
    // Bảy Người Chồng Của Evelyn Hugo
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/Bay-nguoi-chong-cua-Evelyn-Hugo_tai-ban-2026_bia-truoc-300x453.jpg",
    edge: "#101212",
    main: "#0c0d0d",
  },
  5260: {
    // Khách sạn Cảm xúc
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/Khach-san-Cam-xuc_bia-truoc-300x424.jpg",
    edge: "#012d49",
    main: "#022c47",
  },
  5264: {
    // Bảy giác quan phi thường
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/Bay-giac-quan-phi-thuong_bia-truoc-300x379.jpg",
    edge: "#0b1c28",
    main: "#0a1c27",
  },
  5273: {
    // Khám phá phòng trưng bày nghệ thuật
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/Kham-pha-phong-trung-bay-nghe-thuat_bia-truoc-300x422.jpg",
    edge: "#d41f2b",
    main: "#fcfbfb",
  },
  5305: {
    // Hiệp sĩ bọ rùa và chiến công bánh bồng bềnh
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/Hiep-si-bo-rua_Chien-cong-banh-bong-benh_bia-truoc-300x446.jpg",
    edge: "#f8fbf9",
    main: "#fafbfa",
  },
  5325: {
    // Hiệp sĩ bọ rùa và nữ chúa ong
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/Tap-2-bia-truoc-690x1024.png",
    edge: "#fbd128",
    main: "#fcf4cf",
  },
  5329: {
    // Hiệp sĩ bọ rùa và hội mọt sách
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/Tap-3-bia-truoc.png",
    edge: "#fefefe",
    main: "#91cff1",
  },
  5334: {
    // Thị Lộ Chính Danh
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/8aa6a3aa8d3e3a60632f-1-300x447.jpg",
    edge: "#a87e66",
    main: "#a87e66",
  },
  5351: {
    // Chặng cuối
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/Chang-cuoi_bia-truoc-300x428.jpg",
    edge: "#e9d5c7",
    main: "#284953",
  },
  5363: {
    // Nghệ thuật không chỉ để ngắm
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/bia-truoc-How-Art-300x424.jpg",
    edge: "#e9b128",
    main: "#fcfcfc",
  },
  5387: {
    // Ferda
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/Ferda-Chu-kien-tai-ba-bia-truoc-300x448.jpg",
    edge: "#fed81b",
    main: "#90cbd5",
  },
  5451: {
    // Chiếc Lá Cuối Cùng Và Những Chuyện Khác
    cover: "https://sanhobooks.com/wp-content/uploads/2025/07/Chiec-la-cuoi-cung_bia-truoc-300x428.jpg",
    edge: "#e4e1d4",
    main: "#e4e1d4",
  },
  5467: {
    // Bài ca Solomon
    cover: "https://sanhobooks.com/wp-content/uploads/2025/07/BCS_bia-truoc-300x427.jpg",
    edge: "#100e0b",
    main: "#0e0e0b",
  },
  5498: {
    // Địa ngục gương
    cover: "https://sanhobooks.com/wp-content/uploads/2025/07/vn-11134207-7ra0g-majopp43cbtjdc-300x300.webp",
    edge: "#16100f",
    main: "#332d2c",
  },
  5508: {
    // Cõi sống của những con ma đói
    cover: "https://sanhobooks.com/wp-content/uploads/2025/06/MADOI_bia-truoc-300x450.jpg",
    edge: "#fefefe",
    main: "#fcfdfd",
  },
  5576: {
    // Hạc trắng xòe cánh
    cover: "https://sanhobooks.com/wp-content/uploads/2025/09/0199ebb8-a39f-4c86-8bd2-f3e8a269d788-300x300.jpg",
    edge: "#f9e9a7",
    main: "#f8e9a8",
  },
  5608: {
    // Một ngày trong đời
    cover: "https://sanhobooks.com/wp-content/uploads/2025/09/mot-ngay-trong-doi_bia-truoc-300x428.jpg",
    edge: "#f8fafa",
    main: "#f8f9f9",
  },
  5694: {
    // Khu Vườn Trên Mây
    cover: "https://sanhobooks.com/wp-content/uploads/2025/10/Khu-vuon-tren-may_bia-truoc-300x382.jpg",
    edge: "#050619",
    main: "#fbf9f7",
  },
  5702: {
    // Khoảng Trống Hình Thỏ
    cover: "https://sanhobooks.com/wp-content/uploads/2025/10/Khoang-trong-hinh-tho_bia-truoc-300x342.jpg",
    edge: "#fcf5ea",
    main: "#fcf5ea",
  },
  5714: {
    // Đen Trắng Và Ánh Nắng
    cover: "https://sanhobooks.com/wp-content/uploads/2025/10/Den-trang-va-anh-sang_bia-truoc-300x428.jpg",
    edge: "#2f4826",
    main: "#314a27",
  },
  5738: {
    // Những Con Thạch Sùng Dính Trên Cửa Sổ
    cover: "https://sanhobooks.com/wp-content/uploads/2025/10/nhung-con-thach-sung-dinh-tren-cua-so_bia-truoc-300x428.jpg",
    edge: "#ad957d",
    main: "#ad957d",
  },
  5772: {
    // Tháp Đồng Cảm Tokyo
    cover: "https://sanhobooks.com/wp-content/uploads/2025/10/Thap-dong-cam-Tokyo_bia-truoc-300x429.jpg",
    edge: "#0f1618",
    main: "#0e1516",
  },
  5840: {
    // Xước Xát
    cover: "https://sanhobooks.com/wp-content/uploads/2026/12/xuoc-xat-300x411.png",
    edge: "#d8b6a6",
    main: "#e6c6b9",
  },
  5878: {
    // Cái đuôi của Shibu
    cover: "https://sanhobooks.com/wp-content/uploads/2026/07/Shibus-Tail_bia-truoc-300x346.jpg",
    edge: "#fefbf2",
    main: "#fdfaf1",
  },
  5901: {
    // Bệnh Nhân Người Anh
    cover: "https://sanhobooks.com/wp-content/uploads/2026/09/Benh-nhan-nguoi-anh_bia-truoc-300x427.jpg",
    edge: "#4e1912",
    main: "#4c1912",
  },
  5921: {
    // Khi Cơ Thể Nói Không
    cover: "https://sanhobooks.com/wp-content/uploads/2026/10/Khi-co-the-noi-khong_mockup-300x411.png",
    edge: "#ebecec",
    main: "#eff0f0",
  },
  5933: {
    // Này Loài Người, Mất Sáp Màu Rồi Nhé!
    cover: "https://sanhobooks.com/wp-content/uploads/2026/10/Nay-loai-nguoi-mat-sap-mau-roi-nhe_mockup-300x406.png",
    edge: "#146cad",
    main: "#146ead",
  },
  5950: {
    // Cây
    cover: "https://sanhobooks.com/wp-content/uploads/2026/11/cay_mockup-300x411.png",
    edge: "#74ab8b",
    main: "#71ac8b",
  },
  5963: {
    // Thư Quán Ánh Trăng
    cover: "https://sanhobooks.com/wp-content/uploads/2026/11/Thu-quan-anh-trang_mockup-300x411.png",
    edge: "#31504b",
    main: "#d5736f",
  },
  6026: {
    // Trò Chuyện Với Trẻ Về Nghệ Thuật
    cover: "https://sanhobooks.com/wp-content/uploads/2026/12/Tro-chuyen-voi-tre-ve-nghe-thuat_bia-truoc-300x428.jpg",
    edge: "#fdfdfc",
    main: "#fafaf9",
  },
  6078: {
    // Độc thoại chuyện chia tay
    cover: "https://sanhobooks.com/wp-content/uploads/2026/12/doc-thoai-chuyen-chia-tay-300x482.png",
    edge: "#b81d23",
    main: "#cd2228",
  },
  6080: {
    // Thân Em
    cover: "https://sanhobooks.com/wp-content/uploads/2026/12/than-em1-300x402.png",
    edge: "#ece6d8",
    main: "#eee7da",
  },
  6082: {
    // Thưởng phim: Bí quyết xem phim đúng điệu
    cover: "https://sanhobooks.com/wp-content/uploads/2026/12/thuong-phim_bia_truoc-300x302.jpg",
    edge: "#4d666d",
    main: "#736f6c",
  },
  6085: {
    // Hiệu Thuốc Tình Yêu Nhà Botero, Văn Học Đương Đại
    cover: "https://sanhobooks.com/wp-content/uploads/2026/12/Hieu-thuoc-tinh-yeu-nha-Botero_mockup-300x411.png",
    edge: "#afccd4",
    main: "#eceae6",
  },
  6088: {
    // Tiệm Giặt Là Tâm Hồn Văn Học Đương Đại Jungeun Yun San Hô Books
    cover: "https://sanhobooks.com/wp-content/uploads/2026/12/Tiem-giat-la-tam-hon_mockup-300x381.png",
    edge: "#91ced1",
    main: "#3570b4",
  },
  6090: {
    // Darwin và Loài Giun Siêu Phàm
    cover: "https://sanhobooks.com/wp-content/uploads/2026/12/Darwin-va-loai-giun-sieu-pham_bia-truoc-300x342.jpg",
    edge: "#ed352c",
    main: "#ec322b",
  },
  6092: {
    // Công Chúa Khỏi Cần Cứu
    cover: "https://sanhobooks.com/wp-content/uploads/2026/12/cong-chua-300x448.png",
    edge: "#cadce8",
    main: "#ccdde9",
  },
  6094: {
    // Răng Tớ Chỉ Mọc Hai Lần Thôi Sách Thiếu Nhi San Hô Kids
    cover: "https://sanhobooks.com/wp-content/uploads/2026/12/Rang-chi-moc-2-lan-thoi_mockup-300x406.png",
    edge: "#e5c446",
    main: "#e5c446",
  },
};
