<div align="center">
  <img src="frontend/public/favicon.svg" alt="ExamSched Logo" width="84" height="84" />
  <h1>ExamSched</h1>
  <p><strong>Ứng dụng tự động xếp lịch thi, chia phòng 3D &amp; phân công giám thị</strong></p>

  <p>
    <a href="#-examsched-làm-được-gì">Tính năng</a> ·
    <a href="#-hình-ảnh-giao-diện">Hình ảnh</a> ·
    <a href="#-sơ-đồ-kiến-trúc">Kiến trúc</a> ·
    <a href="#-chạy-thử-nhanh">Chạy thử</a> ·
    <a href="#-cách-dùng-theo-vai-trò">Cách dùng</a> ·
    <a href="#-cấu-trúc-thư-mục-theo-tính-năng">Cấu trúc thư mục</a> ·
    <a href="#-dữ-liệu-kiểm-thử-sẵn">Dữ liệu mẫu</a> ·
    <a href="#-thành-viên-nhóm">Thành viên</a>
  </p>

  <img src="frontend/public/og-preview.jpg" alt="ExamSched Preview Banner" width="100%" />
</div>

---

## 📖 ExamSched làm được gì?

Xếp lịch thi bằng tay rất dễ gặp lỗi: sinh viên bị **trùng giờ hai môn**, phòng thi **thiếu ghế**, giảng viên bị **gác trùng lịch bận** hoặc gác đúng môn mình dạy.

**ExamSched** giúp bạn làm toàn bộ việc đó tự động chỉ trong vài giây:
- **Xếp ca thi không trùng giờ:** tách các môn có chung sinh viên sang khác ca, đồng thời giãn đều để không phải thi dồn dập.
- **Tôn trọng yêu cầu đặc biệt:** hỗ trợ khóa cứng ca thi cố định, phòng riêng/thêm giờ cho thí sinh có nhu cầu đặc biệt, và các ràng buộc `AFTER` / `COINCIDENCE` / `EXCLUSION` của chuẩn quốc tế.
- **Chia phòng &amp; báo thiếu ghế rõ ràng:** nếu ca thi nào thiếu chỗ, hệ thống chỉ rõ **thiếu bao nhiêu ghế** và **nhóm môn nào cần dời**.
- **Phân công giám thị công bằng:** chia đều số ca gác, tránh lịch bận và tránh xếp giảng viên gác môn chính mình dạy.
- **Xem phòng thi 3D &amp; sơ đồ tránh trùng lịch:** xoay 360° xem từng bàn ghế, định vị số báo danh (SBD), có chế độ 2D dự phòng cho máy yếu.
- **Tra cứu &amp; xuất file tiện lợi:** nhập mã SV/GV để xem lịch ngay; tải về **Excel (`.xlsx`)**, **PDF (`.pdf`)** hoặc **lịch điện thoại (`.ics`)**.

---

## 🖼️ Hình ảnh giao diện

<table>
  <tr>
    <td width="50%" align="center">
      <img src="public/assets/readme/01-student-lookup.png" alt="Cổng tra cứu lịch thi cá nhân cho sinh viên" />
      <br /><sub><b>Cổng tra cứu lịch thi cá nhân (Sinh viên)</b></sub>
    </td>
    <td width="50%" align="center">
      <img src="public/assets/readme/02-teacher-allocate.png" alt="Không gian Giáo viên tải file Excel, CSV, Toronto, ITC 2007 và tự chia phòng" />
      <br /><sub><b>Tự phân phòng một bước (Excel, CSV, Toronto, ITC 2007, JSON)</b></sub>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center">
      <img src="public/assets/readme/03-schedule-math.png" alt="Bảng kiểm chứng chất lượng lịch thi và công thức toán học" />
      <br /><sub><b>Kiểm chứng chất lượng &amp; chi tiết toán học</b></sub>
    </td>
    <td width="33%" align="center">
      <img src="public/assets/readme/04-conflict-check.png" alt="Kiểm tra tự động trùng ca sinh viên, giám thị và sức chứa phòng thi" />
      <br /><sub><b>Kiểm tra tự động trùng lịch (SV / GV / Phòng)</b></sub>
    </td>
    <td width="33%" align="center">
      <img src="public/assets/readme/05-classroom-3d.png" alt="Sơ đồ chỗ ngồi lớp học 3D tương tác xoay 360 độ" />
      <br /><sub><b>Sơ đồ chỗ ngồi lớp học 3D (Three.js)</b></sub>
    </td>
  </tr>
</table>

---

## 🏗️ Sơ đồ kiến trúc

### 1. Kiến trúc 3 tầng &amp; ranh giới kiểm chứng
<p align="center">
  <img src="docs/diagrams/01-layered-architecture.svg" alt="Kiến trúc 3 tầng ExamSched" width="100%" />
</p>

### 2. Quy trình xử lý thuật toán (Raw Data → Parser → Model → Algorithm)
<p align="center">
  <img src="docs/diagrams/02-algorithm-pipeline.svg" alt="Pipeline thuật toán ExamSched" width="100%" />
</p>

### 3. Quy trình kiểm định chất lượng &amp; CI
<p align="center">
  <img src="docs/diagrams/03-github-ci-security-flow.svg" alt="Cổng kiểm định chất lượng ExamSched" width="100%" />
</p>

*(Bản HTML tương tác xem tại `docs/diagrams/01-layered-architecture.html`, `02-algorithm-pipeline.html`, `03-github-ci-security-flow.html`.)*

---

## 🚀 Chạy thử nhanh

### Cách 1: Chạy trực tiếp trên máy (khuyên dùng)
Tại thư mục gốc `ExamSched`:
```powershell
npm install
npm run dev
```
Mở trình duyệt tại **`http://localhost:3000`**. Ứng dụng tự nạp sẵn dữ liệu mẫu khi khởi động.

### Cách 2: Chạy bằng Docker (1 lệnh)
```bash
docker compose up --build
```
Mở trình duyệt tại **`http://localhost:5173`**.

*(Lưu ý: `npm run dev` chạy máy chủ tích hợp `server.ts` + giao diện React cùng một cổng `3000`. Thư mục `backend/` là API FastAPI Python độc lập dùng cho kiểm thử lõi & đóng gói học thuật.)*

---

## 👥 Cách dùng theo vai trò

1. **Học sinh / Sinh viên:** Vào tab **Tra cứu lịch** → chọn **Học sinh / Sinh viên** → nhập mã (ví dụ `S000000` ở bản thử) → xem ngày giờ, SBD, phòng thi, mở **3D** hoặc tải **PDF / `.ics`**.
2. **Giáo viên coi thi:** Chọn **Giáo viên coi thi** → nhập mã (ví dụ `LEC_00`) → xem các ca gác, phòng thi và lọc theo từng ngày.
3. **Phòng Khảo thí / Quản trị:** Đăng nhập cổng giáo viên đã xác thực → **Tải dữ liệu** → **Xếp lịch** → **Chia phòng &amp; phân công giám thị** → **Phát hành &amp; xuất Excel/PDF**.

---

## 📁 Cấu trúc thư mục theo tính năng

Dự án đã được dọn gọn: gỡ file cũ không dùng (`server/adminAuth.ts`, `AdminOtpModal.tsx`, ảnh cũ trong `public/assets/aistudio/`), và không đẩy file cache sinh tự động (`data/intermediate/`, `data/processed/`, `data/results/`, `.playwright-cli/`) lên GitHub.

| Thư mục / File | Chứa gì &amp; để làm gì? |
|---|---|
| **`core/`** | **Lõi thuật toán tự cài đặt (Python)** — không dùng thư viện giải sẵn (trừ `core/exact/` để đối chứng): |
| ├─ `core/models/` | Kiểu dữ liệu chung: môn thi, phòng thi, sinh viên, đồ thị trùng lịch, kết quả đầu ra. |
| ├─ `core/parsers/` | Đọc file CSV, Excel (`.xlsx`, tùy chọn `openpyxl`), bộ chuẩn **Toronto** (`.crs`/`.stu`) và **ITC 2007** (`.exam`), có ẩn danh mã SV/GV. |
| ├─ `core/coloring/` | Thuật toán xếp ca không trùng giờ: `Welsh–Powell`, `DSATUR` (hỗ trợ `AFTER`/`COINCIDENCE`), `Bron–Kerbosch`, `Branch & Bound`. |
| ├─ `core/metaheuristic/` | Tinh chỉnh giảm thi dồn dập (chuỗi Kempe + Simulated Annealing) và xếp lại lịch khi có sự cố đột xuất. |
| ├─ `core/constraints/` | Khóa cứng ca thi, nhu cầu đặc biệt SV, và cân bằng lại tải phòng thi (`rebalance_slots_for_rooms`). |
| ├─ `core/network_flow/` | Chia phòng bằng **Edmonds–Karp Max-Flow** &amp; chỉ ra nhóm môn/phòng bị thiếu ghế (**Min-Cut**). |
| ├─ `core/matching/` | Phân công giám thị cân bằng tải bằng **Hopcroft–Karp** &amp; **Circulation**. |
| ├─ `core/fast_ext/` | Tăng tốc Simulated Annealing bằng Numba + CSR cho dữ liệu lớn (hàng chục nghìn SV). |
| └─ `core/exact/` | Bộ giải đối chứng (ILP/CP-SAT, Column Generation, Lovász Theta) để kiểm định chất lượng lời giải. |
| **`backend/`** | **API Python FastAPI** kết nối lõi `core/` với các chức năng upload, xếp lịch, phân phòng, coi thi, tra cứu và xuất Excel/PDF (`backend/reporting/`). |
| **`server.ts` &amp; `server/`** | **Máy chủ Node/Express tích hợp** chạy cùng giao diện React trên cổng `3000`: xác thực giáo viên, lưu phiên chạy, và bản TS của các thuật toán lõi. |
| **`frontend/`** | **Giao diện React + TypeScript + Tailwind + Three.js**: bảng lịch thi (chỉ số toán học tiếng Việt), phòng thi 3D, sơ đồ luồng tránh trùng, tra cứu cá nhân và xuất `.ics`. |
| **`tests/`** | **Bộ kiểm thử 4 tầng**: unit test, oracle đối chứng với `NetworkX`/`OR-Tools`, property-based (`Hypothesis`) và test hồi quy trên dữ liệu thật Toronto &amp; ITC 2007. |
| **`benchmarks/`** | Tải dữ liệu chuẩn, chạy toàn bộ pipeline `Raw → Parser → Model → Algorithm`, đo tốc độ và tạo file mẫu nhỏ cho ứng dụng. |
| **`data/app_samples/`** | **2 bộ dữ liệu nhỏ đã xử lý sẵn** (`toronto_hec92` và `itc2007_set9`) để upload kiểm định trực tiếp trên app. |
| **`lean/`** | Chứng minh toán học tự động bằng **Lean 4** cho định lý bảo toàn tính hợp lệ của chuỗi Kempe (`0 sorry`). |
| **`reports/` &amp; `docs/`** | Báo cáo thực nghiệm Toronto/ITC 2007, mô tả nguồn dữ liệu, trích đoạn code lõi, phân công nhóm và nhật ký sử dụng AI. |
| **`public/assets/`** | 5 ảnh chụp giao diện thực tế (`public/assets/readme/`) dùng minh họa trong `README.md`. |

---

## 🧪 Dữ liệu kiểm thử sẵn

Trong `data/app_samples/` có sẵn 2 bộ file nhỏ để đưa thẳng vào app:
- **ITC 2007 (`set9` — 169 môn, 624 SV, 25 ca, 3 phòng):** `set9.exam` (`13.7 KB`), `set9_app.json` (`80.5 KB`), `set9_enrollments.csv` + `set9_rooms.csv`.
- **Toronto (`hec-s-92` — 81 môn, 2.823 SV, kèm 20 phòng &amp; 30 giám thị):** `hec-s-92.crs` + `hec-s-92.stu`, `hec-s-92_app.json` (`232.6 KB`), `hec-s-92_enrollments.csv` + `hec-s-92_rooms.csv`.

Chạy kiểm tra tự động &amp; tái tạo kết quả trên máy local:
```powershell
# Chạy toàn bộ test dữ liệu thật (Toronto 13/13 & ITC 2007 12/12)
.venv\Scripts\pytest.exe tests/unit/test_parsers.py tests/unit/test_real_benchmarks.py -o addopts= -v

# Chạy lại pipeline benchmark đầy đủ (tạo lại data/processed, intermediate, results)
.venv\Scripts\python.exe -m benchmarks.run_pipeline

# Build kiểm tra giao diện frontend
npm run build
```

**Kết quả đã kiểm chứng:**
- **Toronto Version I (`N1`):** **13/13** bộ đạt `≤ 15%` so với nghiệm tham chiếu tốt nhất và `0` vi phạm xung đột cứng.
- **ITC 2007 Track 1 (`N2`):** **12/12** bộ đạt `0` vi phạm cứng và đủ sức chứa phòng thi (vượt mục tiêu `≥ 8/12`).
- **Đối chứng Solver (`N3`):** `gap = 0.0` ($\omega = \lceil\chi_f\rceil = LB = \text{ILP}$).
- **Quy mô trường học 12.000 SV / 450 môn (`N4`):** phân phòng trung vị **`35.88 ms`** (yêu cầu `< 5s`).

---

## 📚 Tài liệu liên quan

| Tài liệu | Nội dung |
|---|---|
| [reports/toronto_itc2007_report.md](reports/toronto_itc2007_report.md) | Bảng kết quả chi tiết Toronto (13 bộ) &amp; ITC 2007 (12 bộ) |
| [docs/DATASETS.md](docs/DATASETS.md) | Nguồn gốc chính thức, giấy phép và cách ẩn danh dữ liệu |
| [docs/CORE_ALGORITHMS.md](docs/CORE_ALGORITHMS.md) | Trích đoạn mã nguồn các thuật toán lõi |
| [docs/PROJECT_REPORT.md](docs/PROJECT_REPORT.md) | Báo cáo tổng kết dự án &amp; tự đánh giá UI/UX |
| [docs/TEAM_ASSIGNMENT.md](docs/TEAM_ASSIGNMENT.md) | Bảng phân công nhiệm vụ thành viên |
| [docs/AI_USAGE_LOG.md](docs/AI_USAGE_LOG.md) | Nhật ký minh bạch các phiên có AI hỗ trợ |

---

## 👥 Thành viên nhóm

| Thành viên | Mã sinh viên | Vai trò | Nhiệm vụ &amp; đóng góp chính | Chữ ký số |
|---|---|---|---|---|
| **Hoàng Hải** | 25112038 | Nhóm trưởng | Lập kế hoạch ban đầu, phân công công việc và kiểm soát luồng GitHub; cùng xử lý và hoàn thiện phần thuật toán, định hướng chứng minh **Lean 4**; thiết lập quy tắc và điều phối AI; duyệt ý tưởng thiết kế giao diện, báo cáo, slide và bản báo cáo cuối; trực tiếp kiểm thử bộ dữ liệu mẫu. | |
| **Hà Nguyên** | 25112091 |Thuật toán, API &amp; Duyệt phụ | Cùng Hoàng Hải xử lý, cài đặt phần thuật toán và chứng minh toán học; xây dựng API kết nối giữa `frontend/` và lõi `core/`; thu thập và xử lý dữ liệu ban đầu; giữ quyền duyệt thứ 2 đối với luồng làm việc của nhóm và AI. | |
| **Triều Nguyên** | 25112092 |Thiết kế, Nội dung &amp; Kiểm thử luồng | Viết khung báo cáo ban đầu, lên ý tưởng slide và kịch bản (script) video báo cáo; đóng góp thiết kế giao diện frontend và thiết kế logo `ExamSched`; chạy kiểm thử luồng hoạt động của nhóm. | |
| **Trần Đức Anh Minh** | 25112085 | Báo cáo, Slide, Frontend &amp; Lean 4 | Hoàn thiện khung báo cáo, slide trình bày và kịch bản (script) video hoàn chỉnh; cùng Triều Nguyên thiết kế frontend và đóng góp ý tưởng thiết kế; tham gia chứng minh **Lean 4**. | |

---

<div align="center">
  <sub>ExamSched · Đồ án học phần Toán rời rạc</sub>
</div>
