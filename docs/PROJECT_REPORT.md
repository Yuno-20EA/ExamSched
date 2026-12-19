# Báo cáo Tổng kết Dự án & Đánh giá UI/UX — ExamSched

- **Ngày cập nhật**: 19/12/2026
- **Phạm vi báo cáo**: Tổng hợp toàn bộ chức năng đã hoàn thành trên **ExamSched**, kiểm chứng kiến trúc & bảo mật, tự đánh giá thực tế giao diện/trải nghiệm người dùng (UI/UX), và các đầu việc còn lại cần chạy cục bộ.
- **Lưu ý phạm vi kiểm tra**: Đợt đánh giá này dựa trên kiểm tra trực tiếp mã nguồn, cấu trúc luồng thao tác thực tế, kết quả kiểm tra kiểu/biên dịch và kiểm thử HTTP trực tiếp vào các endpoint API trên máy chủ phát triển. Chưa thực hiện phiên kiểm thử tự động bằng trình duyệt ẩn (headless Playwright) hay đo FPS GPU thực tế trên nhiều thiết bị vật lý.

---

## 1. Tổng quan dự án

**ExamSched** là hệ thống lập lịch thi, phân phòng thi, phân công giám thị và tra cứu cá nhân nhằm giải quyết bài toán cốt lõi trong kỳ thi:

- Không để sinh viên bị **trùng giờ thi** giữa hai môn có chung thí sinh.
- Giảm thiểu việc sinh viên phải thi **nhiều môn liên tiếp** sát giờ.
- Chia **phòng thi đủ sức chứa**, ưu tiên phòng thuận tiện cho thí sinh có nhu cầu hỗ trợ đặc biệt.
- Phân công **giảng viên coi thi công bằng**, tránh gác trùng ca hoặc rơi vào lịch bận.
- Giúp **học sinh/sinh viên và giảng viên** tra cứu lịch rõ ràng, đồng thời tách biệt hoàn toàn quyền điều hành của **Quản trị viên**.

---

## 2. Những hạng mục đã hoàn thành

### 2.1. Lõi thuật toán, kiểm thử & công cụ học thuật (Python `core/` + `lean/` + `backend/`)

Theo nhật ký dự án (`docs/AI_USAGE_LOG.md`), các nền tảng cốt lõi đã hoàn tất qua Sprint 1–5:

- **Xếp lịch & tô màu đồ thị xung đột**: Welsh-Powell, DSATUR, Branch-and-Bound chính xác, tìm clique lớn nhất (Bron-Kerbosch), Simulated Annealing kết hợp Kempe-chain, ILP & Column Generation, cộng thêm phần tăng tốc Numba + CSR (**22,78×** nhanh hơn Python thuần trên bộ kiểm tra ứng suất 2.419 môn / 30.032 sinh viên trong `profiling_report.json`: giảm từ `12.261 ms` xuống `538 ms` median).
- **Chia phòng & giám thị**: Luồng cực đại / lát cắt cực tiểu Edmonds-Karp (chẩn đoán thiếu ghế Min-Cut), ghép cặp Hopcroft-Karp & Circulation, tiền xử lý ràng buộc F2/F6/ITC và tái xếp lịch khẩn cấp khi gián đoạn (MPP).
- **Chứng minh hình thức & kiểm thử 4 tầng**: Bộ khung Lean 4 chứng minh tính bảo toàn của phép hoán đổi Kempe (`0 sorry`), kiểm thử Unit/Oracle/Hypothesis/Mutation trên lõi thuật toán.

### 2.2. Giao diện Studio Glass 5 chế độ ánh sáng

- Thiết kế kính mờ đồng nhất với **5 bầu không khí ánh sáng**: *Ban mai*, *Cơn mưa*, *Buổi trưa*, *Hoàng hôn*, *Đêm khuya*.
- Bảng điều khiển **Ánh sáng không gian** gọn ở góc trên bên phải (nằm ngay dưới nút *Hướng dẫn sử dụng*), cho phép chọn chủ đề và kéo độ sáng cửa sổ từ `10%` đến `100%`.
- Hệ thống biến màu thích ứng sáng/tối (`--slot-0` đến `--slot-7` và biến ngữ nghĩa nền/chữ/cảnh báo) giúp bảng biểu, nút lọc và đồ thị giữ tương phản dễ đọc trên cả nền sáng lẫn nền tối.

### 2.3. Tách vai trò công khai & Chế độ Quản trị ẩn xác thực OTP Gmail/SMTP

- **Màn hình công khai** chỉ hiển thị **1 thanh chọn vai trò** (*Học sinh / Sinh viên*, *Giáo viên coi thi*, *Mở sơ đồ lớp 3D*) và 3 tab gọn: *Tra cứu lịch*, *Phòng thi 3D*, *Luồng trùng lịch*.
- **Khóa Quản trị ẩn**: Không lộ nút hay thẻ Quản trị trên giao diện chung; chỉ mở hộp xác thực khi gõ đúng chuỗi bí mật `examadmin` (bên ngoài ô nhập liệu) hoặc bấm **5 lần** vào logo `ExamSched` trong 2,5 giây.
- **Xác thực OTP thật (`server/adminAuth.ts`)**: Mã OTP 6 số sinh bằng `crypto.randomInt`, băm SHA-256 trước khi lưu, hạn 5 phút, tối đa 5 lần thử, thời gian chờ gửi lại 60 giây; gửi qua Gmail OAuth (`gmail.send`) hoặc cấu hình SMTP máy chủ tùy chọn. Phiên Quản trị giữ hoàn toàn trong bộ nhớ (Bearer token), không ghi vào `localStorage`/`sessionStorage`.
- **Phân quyền ở tầng máy chủ**: Khóa toàn bộ API ghi dữ liệu (`demo`, `upload`, `schedule`, `reschedule-mpp`, `rooms`, `invigilators`, `PUT rooms-layout`), xuất file tổng `XLSX/PDF` và dữ liệu đồ thị tròn chi tiết (`GET /api/v1/runs/:runId/graph`). Giữ công khai chỉ đọc cho `active-run`, `lookup`, `rooms-layout`, `flow-diagrams` và phiếu dự thi cá nhân PDF.

### 2.4. Sơ đồ phòng thi 3D tương tác (Three.js)

- Dựng lớp học 3D trực quan xoay 360° với bàn ghế, bục giảng, bảng phấn, cửa sổ mờ và ánh sáng đồng bộ theo 5 chế độ Studio Glass.
- Hỗ trợ 4 góc nhìn nhanh (*Toàn cảnh*, *Từ bục giảng*, *Nhìn từ trên*, *Về ghế chọn*), bảng điều khiển đáy thu gọn được (không đặt hiệu ứng mờ kính chồng lên WebGL để tối ưu hiệu năng), cơ chế render theo yêu cầu và dự phòng hiển thị 2D khi thiết bị không hỗ trợ WebGL.
- Tích hợp liên kết trực tiếp từ kết quả tra cứu cá nhân (`Xem 3D →`) nhảy đúng phòng và làm nổi bật vị trí sinh viên.
- Quản trị viên được phép chỉnh số hàng/cột bàn ghế, đánh dấu ghế ưu tiên/khóa ghế và lưu bố cục.

### 2.5. Tinh gọn sơ đồ trùng lịch (Cập nhật mới nhất)

- **Ẩn bản đồ tròn khỏi chế độ công khai**: Loại bỏ `ConflictGraphView` khỏi màn hình công khai và bảo vệ API `/graph` bằng `requireAdminAuth`. Khi người dùng công khai mở mục *Luồng trùng lịch*, ứng dụng cũng không gửi request thừa lên `/graph`.
- **Chuyển sơ đồ sinh viên trùng ca sang dạng hộp tối giản**: Thay biểu đồ SVG nối dây cuộn ngang (`min-w-[620px]`) bằng lưới hộp responsive 2 cột trên màn hình rộng (1 cột trên màn hình hẹp), kèm bộ lọc nhanh **Tất cả** / **Chỉ hiện cặp bị trùng (N)**.
- **Trạng thái rỗng rõ ràng**: Khi bật lọc *Chỉ hiện cặp bị trùng* mà không còn xung đột, hiển thị thông báo xác nhận toàn bộ cặp môn chung sinh viên đã được tách khác ca.
- Giữ 2 tab đơn giản còn lại (*Trùng lịch coi thi* theo chuỗi thời gian và *Luồng chia phòng* với thanh tiến độ chỗ ngồi).

### 2.6. Các lỗi P1/P2 đã khắc phục trước đó

- Bổ sung cảnh báo rõ ràng (`exceeded_max_slots`, `warning_message`) khi thuật toán phải dùng nhiều ca hơn giới hạn `max_slots` người dùng đặt.
- Sửa nhãn ngày lọc ca coi thi của giảng viên từ `(Hôm nay)` sang `(Ngày đầu)`.
- Bỏ giá trị giả `SBD-001` khi API thiếu số báo danh, thay bằng `—`.
- Chuyển nút tải file tổng Excel/PDF trong `LookupPortal` sang luồng tải có đính kèm token Quản trị.
- Khắc phục tràn chữ trong ô chọn `<select>` và ô số `<input type="number">` (`h-10 leading-normal`).
- Hợp nhất thanh chọn vai trò bị lặp từ 2 thanh thành 1 thanh duy nhất gọn gàng hơn trên laptop 1366×768.

---

## 3. Tự đánh giá thực tế UI/UX & Tính năng

### 3.1. Những điểm làm tốt

- **Phân tầng thông tin dễ hiểu**: Người dùng phổ thông (học sinh/giáo viên) không còn bị choáng ngợp bởi thuật ngữ tối ưu hóa hay đồ thị tròn dày chữ khi vừa vào trang.
- **Nhất quán thẩm mỹ & độ dễ đọc**: Hệ màu Studio Glass ấm/lạnh rõ rệt, dùng font chữ phân cấp mạch lạc và `tabular-nums` giúp so sánh ca thi, số sinh viên trùng và số ghế nhanh bằng mắt.
- **Sơ đồ hộp mới thân thiện màn hình nhỏ**: Việc thay SVG kéo ngang bằng lưới hộp kèm nút lọc cặp trùng giúp kiểm tra xung đột nhanh hơn hẳn và loại bỏ thanh cuộn ngang khó chịu.
- **An toàn quyền truy cập thực chất**: Bảo vệ đồng bộ ở cả giao diện lẫn API thay vì chỉ ẩn nút bằng CSS.
- **Luồng tra cứu → 3D liền mạch**: Học sinh tra mã xong bấm 1 lần là thấy ngay phòng thi 3D và vị trí chỗ ngồi tương ứng.

### 3.2. Điểm còn ma sát / cần cải thiện (Quan sát trực tiếp từ mã & luồng dùng)

| Mức độ | Vấn đề quan sát được | Tác động tới người dùng | Hướng cải thiện đề xuất |
|---|---|---|---|
| **Cao** | `GuideDrawer.tsx` vẫn hiển thị 4 bước theo góc nhìn Quản trị viên ngay cả khi người mở là Học sinh/Giáo viên công khai. | Người dùng phổ thông bấm *Hướng dẫn sử dụng* sẽ thấy hướng dẫn tải file Excel, xếp lịch, chia phòng — dễ gây hiểu nhầm rằng mình bị thiếu nút thao tác. | Tách nội dung hướng dẫn theo trạng thái đăng nhập (Công khai: Tra cứu, 3D, Luồng đơn giản; Quản trị: 4 bước điều hành). |
| **Trung bình** | `runStore`, bố cục phòng 3D (`roomLayoutOverrides`) và phiên OTP đang lưu trong bộ nhớ máy chủ Node (`server.ts`). | Khi server khởi động lại hoặc triển khai nhiều instance, dữ liệu vừa tải/xếp và cấu hình ghế 3D sẽ quay về bộ mẫu mặc định. | Gắn lưu trữ bền vững (cơ sở dữ liệu hoặc tệp snapshot có kiểm soát) cho bản triển khai thật. |
| **Trung bình** | Một vài kích thước cố định trên màn hình hẹp: ô nhập mã trong `RolePortal.tsx` dùng `w-72`, popover `StudioLightingPanel.tsx` dùng `w-[340px] sm:w-[400px]`. | Trên điện thoại màn hình rất hẹp (`360px`), popover ánh sáng có thể sát mép và ô nhập có thể không cân xứng với nút bấm. | Đổi sang `w-full sm:w-72` cho ô nhập và `w-[calc(100vw-2rem)] sm:w-[400px]` cho popover. |
| **Trung bình** | Tồn tại song song 2 backend (`server.ts` Node/TS cho bản xem trước và `backend/` Python FastAPI cho chuẩn nộp học phần). | Dễ lệch schema hoặc logic cảnh báo (`max_slots`, `graph` auth, `flow-diagrams`) khi sửa ở một phía mà quên phía còn lại. | Chốt 1 hợp đồng API duy nhất (OpenAPI/JSON Schema) và ưu tiên đồng bộ FastAPI khi nộp học phần. |
| **Thấp** | Dữ liệu kiểm tra hiện tại trên máy chủ công khai dùng mã mẫu ẩn danh (`S000000`, `LEC_00`) và nút nhảy phòng 3D phụ thuộc `WebGL`. | Người dùng không có WebGL mượt vẫn xem được bản 2D nhưng mất hiệu ứng xoay; sinh viên mới vào cần nhìn thấy gợi ý mã mẫu rõ hơn. | Hiển thị nút bấm điền nhanh mã mẫu ở chế độ demo để người trải nghiệm kiểm thử 1 chạm. |
| **Thấp** | Mở khóa Quản trị ẩn (`examadmin` / bấm logo 5 lần) rất an toàn trước truy cập tò mò nhưng không có gợi ý trên UI. | Nếu bàn giao cho cán bộ mới không đọc tài liệu nội bộ, họ có thể không biết cách mở trang đăng nhập Quản trị. | Ghi rõ quy trình mở khóa và cấu hình SMTP/Gmail trong tài liệu bàn giao vận hành. |

---

## 4. Trạng thái bảo mật & phụ thuộc

- **Bảo vệ phân quyền**: Toàn bộ API thay đổi lịch thi, chỉnh bố cục 3D, xuất báo cáo tổng và truy xuất đồ thị xung đột chi tiết đều yêu cầu Bearer token từ phiên OTP hợp lệ.
- **Lưu trữ thông tin nhạy cảm**: Không nhúng mật khẩu hay khóa bí mật trong mã nguồn frontend; token Gmail OAuth và phiên Admin chỉ giữ trong RAM của trình duyệt. Khóa SMTP (nếu dùng) đọc từ biến môi trường máy chủ (`.env.example`).
- **Phụ thuộc bên thứ ba**:
  - Các thư viện mới bổ sung (`three`, `firebase`, `nodemailer`) không ghi nhận lỗ hổng trong lượt kiểm tra `bun audit` trước đó.
  - Thư viện kế thừa từ template gốc cần lưu ý nâng cấp ở đợt bảo trì riêng: `vite@5.4.11` (có cảnh báo bảo mật dev server trên dòng `5.4.x`) và `xlsx@0.18.5` (2 cảnh báo mức cao khi xử lý tệp bảng tính không đáng tin cậy — cần cân nhắc thay bằng thư viện Excel mới hơn hoặc kiểm tra chặt đầu vào khi dùng thật).

---

## 5. Hạng mục thực nghiệm & đóng gói còn chờ chạy cục bộ

Các đầu việc dưới đây phụ thuộc mạng ngoài, Python/Docker cục bộ nên **chưa thể hoàn tất trong môi trường preview web**:

1. **Chạy thực nghiệm thật N1 (Toronto, 13 bộ) & N2 (ITC 2007, 12 bộ)**: Tệp `benchmarks/results/experiments_summary.json` hiện còn ghi `missing_files` cho toàn bộ 13 bộ Toronto và 12 bộ ITC 2007. Cần chạy `EXAMSCHED_DOWNLOAD=1 bash benchmarks/run_all_experiments.sh` trên máy có kết nối Internet để xuất số liệu chính thức.
2. **Đồng bộ lại `profiling_report.json`**: Tệp hiện tại vẫn lưu `all_feasible: false` (`50.497 ms` median) của cấu hình cũ trước khi cân chỉnh số phòng VJU. Cần chạy lại `python -m benchmarks.profile_and_compare`.
3. **Kiểm chứng Docker Compose & nâng cấp Mutation Testing**: Xác minh `docker compose up --build` trên máy cục bộ và mở rộng kiểm thử `mutmut` sang `core/network_flow/edmonds_karp.py`.

---

## 6. Lộ trình ưu tiên tiếp theo

- **P0**: Chạy bộ thực nghiệm N1–N2 thật và cập nhật `profiling_report.json` để hoàn thiện hồ sơ học phần.
- **P1**: Tách nội dung `GuideDrawer.tsx` theo vai trò (Công khai vs Quản trị); thêm lưu trữ bền vững cho `runStore` & cấu hình bố cục 3D; chốt hợp đồng API đồng nhất giữa Python FastAPI và Node server.
- **P2**: Tinh chỉnh responsive trên điện thoại `360px` (`RolePortal`, `StudioLightingPanel`), nâng cấp hoặc thay thế `xlsx@0.18.5` / `vite@5.4.x`, bổ sung kiểm thử trình duyệt tự động (Playwright) qua cả 5 chế độ ánh sáng.
