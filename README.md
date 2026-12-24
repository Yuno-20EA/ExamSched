<div align="center">
  <img src="frontend/public/favicon.svg" alt="ExamSched Logo" width="84" height="84" />
  <h1>ExamSched</h1>
  <p><strong>Hệ thống Lập lịch thi, Phân phòng 3D &amp; Tra cứu Lịch coi thi thông minh</strong></p>

  <p>
    <a href="#-tính-năng-nổi-bật">Tính năng</a> ·
    <a href="#-hình-ảnh-giao-diện">Hình ảnh</a> ·
    <a href="#-hướng-dẫn-sử-dụng-theo-vai-trò">Cách dùng</a> ·
    <a href="#-chạy-thử-trong-1-phút">Chạy thử</a> ·
    <a href="#-cấu-trúc-thư-mục">Cấu trúc dự án</a> ·
    <a href="#-phân-công-nhóm">Phân công nhóm</a>
  </p>

  <img src="frontend/public/og-preview.jpg" alt="ExamSched Preview Banner" width="100%" />
</div>

---

## 📖 ExamSched giải quyết vấn đề gì?

Mỗi mùa thi cuối kỳ, việc xếp lịch thủ công thường gặp rất nhiều rắc rối:
- Sinh viên bị **trùng giờ thi** hai môn hoặc phải thi nhiều môn quá sát nhau.
- **Phòng thi thiếu ghế**, xếp nhầm sinh viên có nhu cầu đặc biệt vào phòng không phù hợp.
- **Giảng viên coi thi** bị xếp gác trùng giờ, rơi vào lịch bận hoặc gác đúng môn mình giảng dạy.
- Khó tra cứu nhanh số báo danh (**SBD**), phòng thi, giờ thi và xuất bảng danh sách phát hành.

**ExamSched** tự động hóa toàn bộ quy trình đó: chỉ cần tải danh sách đăng ký thi lên, hệ thống sẽ tự xếp lịch không trùng ca, chia phòng đủ chỗ, phân công giám thị công bằng, trực quan hóa phòng thi **3D**, và cho phép sinh viên/giảng viên tra cứu ngay lập tức.

---

## ✨ Tính năng nổi bật

| Tính năng | Lợi ích cho người dùng |
|---|---|
| **Xếp lịch thi không trùng ca** | Tự động tách các môn có chung sinh viên sang khác ca thi, đồng thời cố gắng giãn đều các môn để sinh viên không thi dồn dập. |
| **Khóa ca cố định & Hỗ trợ đặc biệt** | Cho phép ghim trước ca thi của các môn chung toàn trường và ưu tiên bố trí phòng riêng / thêm giờ cho sinh viên có nhu cầu đặc biệt. |
| **Chia phòng & Cảnh báo thiếu ghế** | Tự động chia sinh viên vào phòng phù hợp. Nếu ca thi nào thiếu chỗ, hệ thống chỉ rõ **thiếu bao nhiêu ghế** và **nhóm môn nào cần dời**. |
| **Phân công giám thị công bằng** | Chia đều số ca coi thi giữa các giảng viên, tránh trùng lịch bận và không bao giờ xếp giảng viên coi môn chính mình dạy. |
| **Điều chỉnh khi có sự cố đột xuất** | Khi một ca thi bị hủy hoặc một phòng hỏng, hệ thống tự xếp lại sao cho **ít sinh viên bị đổi giờ nhất có thể**. |
| **Sơ đồ phòng thi 3D tương tác** | Xoay 360° xem toàn cảnh phòng thi, vị trí từng bàn ghế, lối đi, làm nổi bật chỗ ngồi của từng thí sinh (có bản 2D dự phòng cho máy yếu). |
| **Sơ đồ luồng tránh trùng lịch** | Dễ dàng kiểm tra các cặp môn chung sinh viên, chuỗi ca coi thi của giảng viên và tình trạng sức chứa từng phòng. |
| **Giao diện Studio Glass 5 ánh sáng** | Chuyển đổi 5 bầu không khí (*Ban mai, Cơn mưa, Buổi trưa, Hoàng hôn, Đêm khuya*) và chỉnh độ sáng 10%–100% dịu mắt khi dùng lâu. |
| **Tra cứu cá nhân & Xuất file** | Nhập mã SV/GV để xem ngay ngày giờ, SBD, phòng thi; tải về **Excel (`.xlsx`)**, **PDF (`.pdf`)** hoặc **lịch cá nhân (`.ics`)** để thêm vào điện thoại. |
| **Bảo vệ quyền Quản trị viên** | Tách biệt rõ màn hình công khai (SV/GV) và chế độ Quản trị viên ẩn (yêu cầu mã xác minh **OTP 6 số** gửi qua email). |

---

## 🖼️ Hình ảnh giao diện

<table>
  <tr>
    <td width="50%" align="center">
      <img src="public/assets/aistudio/screenshot_1_a65c16bf.png" alt="Giao diện chính ExamSched" />
      <br /><sub><b>Trang chủ &amp; Không gian làm việc Studio Glass</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="public/assets/aistudio/screenshot_1_70a88a82.png" alt="Phòng thi 3D và điều phối" />
      <br /><sub><b>Sơ đồ &amp; bảng điều phối phòng thi trực quan</b></sub>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center">
      <img src="public/assets/aistudio/preview-flow-sv_40c45610.png" alt="Luồng tránh trùng sinh viên" />
      <br /><sub><b>Kiểm tra môn trùng lịch (Sinh viên)</b></sub>
    </td>
    <td width="33%" align="center">
      <img src="public/assets/aistudio/preview-flow-gv_a2664e2c.png" alt="Luồng gác thi giảng viên" />
      <br /><sub><b>Chuỗi ca gác thi (Giảng viên)</b></sub>
    </td>
    <td width="33%" align="center">
      <img src="public/assets/aistudio/preview-flow-room_ed8b3ba3.png" alt="Luồng chia phòng" />
      <br /><sub><b>Tình trạng sức chứa phòng thi</b></sub>
    </td>
  </tr>
</table>

---

## 👥 Hướng dẫn sử dụng theo vai trò

### 1. Học sinh / Sinh viên
1. Mở trang web và chọn mục **Học sinh / Sinh viên** ở tab **Tra cứu lịch**.
2. Nhập mã sinh viên (ví dụ `S000000` ở bản dùng thử).
3. Xem ngay danh sách môn thi, **Ngày / Ca / Khung giờ**, **Số báo danh (SBD)** và **Phòng thi**.
4. Bấm **Xem 3D** để mở sơ đồ lớp học và định vị bàn ngồi của mình, hoặc tải **Phiếu báo dự thi (PDF)** / **Thêm vào lịch (`.ics`)**.

### 2. Giáo viên coi thi
1. Chọn mục **Giáo viên coi thi**.
2. Nhập mã giảng viên (ví dụ `LEC_00`) và chọn lọc theo từng ngày thi.
3. Xem danh sách ca gác, khung giờ trực, phòng thi và môn thi; có thể mở **Sơ đồ 3D** của phòng được phân công.

### 3. Quản trị viên (Phòng Khảo thí)
1. Giao diện Quản trị được **ẩn khỏi người dùng công khai** để tránh thao tác nhầm.
2. Để mở hộp xác thực, **bấm 5 lần liên tiếp vào logo ExamSched** (hoặc gõ `examadmin` khi không ở trong ô nhập chữ) và nhập mã **OTP 6 số** gửi về email Quản trị viên.
3. Sau khi mở khóa, thực hiện theo 4 bước: **Dữ liệu** (tải file CSV/Excel hoặc chọn Demo) → **Xếp lịch** (khóa ca / xử lý sự cố) → **Phòng 3D &amp; Coi thi** (tùy chỉnh sơ đồ bàn ghế, xem cảnh báo thiếu ghế) → **Tra cứu &amp; Xuất báo cáo tổng (`.xlsx`/`.pdf`)**.

---

## 🚀 Chạy thử trong 1 phút

### Cách 1: Chạy bằng Docker (1 lệnh duy nhất)
```bash
docker compose up --build
```
Mở trình duyệt tại **`http://localhost:5173`**.

### Cách 2: Chạy bản local tích hợp (Windows PowerShell)
Tại thư mục gốc `ExamSched`, cài dependencies một lần rồi chạy máy chủ tích hợp API và giao diện:
```powershell
npm install
npm run dev
```
Sau đó mở **`http://localhost:3000`**. Máy chủ này tự nạp dữ liệu demo khi khởi động; các API mà giao diện gọi cũng được phục vụ tại cùng địa chỉ.

`backend.app.main:app` là API FastAPI độc lập, không phải máy chủ API mà giao diện hiện tại sử dụng. Chạy riêng FastAPI và Vite theo hai cửa sổ như hướng dẫn cũ sẽ không kết nối đầy đủ luồng giao diện.

---

## 📁 Cấu trúc thư mục

Dự án đã được tinh gọn tối đa, tách rõ từng phần để dễ đọc và bảo trì (loại bỏ các thư mục tạm, bản sao trùng lặp và công cụ nội bộ khỏi GitHub):

```text
ExamSched/
├── core/                  # Bộ não xếp lịch, chia phòng, phân công giám thị & kiểm tra ràng buộc
│   ├── models/            # Mô hình dữ liệu: môn thi, phòng thi, đồ thị trùng lịch, kết quả đầu ra
│   ├── parsers/           # Đọc file danh sách đăng ký (CSV, Excel, bộ chuẩn Toronto & ITC 2007)
│   ├── coloring/          # Thuật toán xếp ca thi không trùng giờ & tính cận dưới tối ưu
│   ├── metaheuristic/     # Tinh chỉnh giảm thi dồn dập & xếp lại lịch khi có sự cố đột xuất
│   ├── network_flow/      # Chia phòng thi theo sức chứa & phát hiện ca thiếu ghế
│   ├── matching/          # Phân công giảng viên coi thi cân bằng tải
│   ├── constraints/       # Xử lý khóa cứng ca thi & nhu cầu đặc biệt của thí sinh
│   ├── fast_ext/          # Tăng tốc tính toán cho dữ liệu quy mô lớn (hàng chục nghìn sinh viên)
│   └── exact/             # Bộ giải đối chứng để xác minh chất lượng lời giải
├── backend/               # Máy chủ API kết nối giao diện với bộ não xếp lịch & xuất Excel/PDF
│   ├── app/               # Các đường dẫn tiếp nhận file, xếp lịch, phân phòng, coi thi & tra cứu
│   └── reporting/         # Tạo file bảng tính (.xlsx) và phiếu báo dự thi in ấn (.pdf)
├── frontend/              # Giao diện người dùng trên trình duyệt (Studio Glass, phòng thi 3D, tra cứu)
│   ├── public/            # Logo SVG (favicon.svg) và ảnh giới thiệu (og-preview.jpg)
│   └── src/               # Các trang, biểu đồ, bảng lịch thi, phòng 3D & kết nối API
├── server.ts & server/    # Máy chủ tích hợp xác thực OTP Quản trị viên & chạy bản xem trước nhanh
├── lean/                  # Bản chứng minh toán học tự động kiểm chứng thuật toán hoán đổi ca thi
├── tests/                 # Bộ kiểm tra tự động đảm bảo xếp lịch đúng, không trùng ca, không quá sức chứa
├── benchmarks/            # Dữ liệu mẫu, công cụ đo tốc độ & kịch bản chạy thực nghiệm chuẩn
├── docs/                  # Tài liệu bổ trợ: phân công nhóm, trích đoạn code lõi, báo cáo, nguồn dữ liệu
├── public/assets/         # Ảnh chụp giao diện minh họa dùng trong README
├── docker-compose.yml     # File khởi chạy nhanh toàn hệ thống bằng Docker
└── README.md              # Tài liệu hướng dẫn tổng quan này
```

---

## 🌟 Điểm đã hoàn thành & Hướng phát triển thêm

**Đã hoàn thành tốt:**
- Quy trình khép kín từ **nhập dữ liệu → xếp ca → chia phòng → phân công giám thị → tra cứu SBD & xuất file**.
- Xử lý nhanh dữ liệu quy mô lớn (**12.000 sinh viên / 450 môn** hoàn tất chia phòng trong chưa tới 1 giây).
- Giao diện thân thiện, hỗ trợ **5 chế độ ánh sáng**, **phòng thi 3D**, **sơ đồ tránh trùng lịch** dễ hiểu và **bảo mật OTP cho Quản trị viên**.

**Hướng mở rộng trong tương lai:**
- Bổ sung kết quả thử nghiệm thực tế trên toàn bộ 25 bộ dữ liệu chuẩn quốc tế (Toronto & ITC 2007).
- Lưu trữ lịch sử nhiều kỳ thi dài hạn trên cơ sở dữ liệu (thay vì lưu theo phiên).
- Gửi thông báo tự động qua Email/Zalo khi có thay đổi phòng thi hoặc giờ thi.
- Hoàn thiện trải nghiệm như ứng dụng di động (PWA) để sinh viên tra cứu SBD nhanh ngay trước cửa phòng thi.

---

## 👥 Phân công nhóm & Tài liệu liên quan

| Tài liệu | Nội dung |
|---|---|
| **[Bảng phân công nhóm](docs/TEAM_ASSIGNMENT.md)** | Phân công chi tiết cho 4 thành viên (và phương án 3 thành viên) kèm ô ký xác nhận |
| **[Báo cáo tổng kết dự án](docs/PROJECT_REPORT.md)** | Tổng hợp quá trình triển khai, tự đánh giá trải nghiệm & bảo mật |
| **[Trích đoạn code lõi thuật toán](docs/CORE_ALGORITHMS.md)** | Dành cho giảng viên/nhóm kỹ thuật xem chi tiết các thuật toán tự cài đặt |
| **[Nguồn gốc & Bảo mật dữ liệu](docs/DATASETS.md)** | Ghi rõ nguồn, giấy phép và cách ẩn danh dữ liệu sinh viên |
| **[Nhật ký sử dụng AI](docs/AI_USAGE_LOG.md)** | Khai báo minh bạch quá trình hỗ trợ của công cụ AI |

---

<div align="center">
  <sub>ExamSched · Dự án học phần Toán rời rạc </sub>
</div>
