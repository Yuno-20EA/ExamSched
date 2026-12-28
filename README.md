<div align="center">
  <img src="frontend/public/favicon.svg" alt="ExamSched Logo" width="76" height="76" />
  <h1>ExamSched</h1>
  <p>Ứng dụng tự động xếp lịch thi, chia phòng 3D và phân công giám thị</p>
  <p>
    <a href="#giao-dien">Giao diện</a> ·
    <a href="#so-do">Sơ đồ</a> ·
    <a href="#chay-thu">Chạy thử</a> ·
    <a href="#cau-truc-ma-nguon">Cấu trúc</a> ·
    <a href="#tai-lieu">Tài liệu</a> ·
    <a href="#thanh-vien">Thành viên</a>
  </p>
  <img src="frontend/public/og-preview.jpg" alt="ExamSched Banner" width="100%" />
</div>

---

## Dự án này làm gì?

Thay vì xếp lịch thi bằng tay rất dễ trùng giờ hoặc thiếu ghế, **ExamSched** tự làm hết trong vài giây:

- **Xếp ca thi không trùng:** tách các môn có chung sinh viên và giãn đều để không thi sát nhau.
- **Chia phòng thi:** tự xếp chỗ đủ sức chứa; nếu thiếu ghế sẽ báo rõ thiếu ở ca nào và cần dời môn nào.
- **Chia giám thị:** cân bằng số buổi gác, né lịch bận và không xếp giảng viên coi môn mình dạy.
- **Xem trực quan & xuất file:** xem phòng thi 3D, tra cứu theo mã SV/GV, xuất Excel (`.xlsx`), PDF (`.pdf`) và lịch điện thoại (`.ics`).

---

<a id="giao-dien"></a>
## Giao diện

<table>
  <tr>
    <td width="50%" align="center">
      <img src="public/assets/readme/01-student-lookup.png" alt="Trang tra cứu cá nhân cho sinh viên" />
      <br /><sub>Sinh viên nhập mã để xem giờ thi, SBD và phòng thi riêng</sub>
    </td>
    <td width="50%" align="center">
      <img src="public/assets/readme/02-teacher-allocate.png" alt="Tải file lịch thi và tự chia phòng" />
      <br /><sub>Tải Excel / CSV / Toronto / ITC 2007 / JSON để tự xếp và chia phòng</sub>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center">
      <img src="public/assets/readme/03-schedule-math.png" alt="Đánh giá chất lượng lịch và công thức toán" />
      <br /><sub>Đánh giá lịch đã gọn chưa & biểu đồ giảm điểm phạt</sub>
    </td>
    <td width="33%" align="center">
      <img src="public/assets/readme/04-conflict-check.png" alt="Kiểm tra trùng lịch tự động" />
      <br /><sub>Tự kiểm tra trùng ca cho sinh viên, giám thị và phòng thi</sub>
    </td>
    <td width="33%" align="center">
      <img src="public/assets/readme/05-classroom-3d.png" alt="Phòng thi 3D" />
      <br /><sub>Xem sơ đồ chỗ ngồi 3D xoay 360° (có bản 2D cho máy yếu)</sub>
    </td>
  </tr>
</table>

---

<a id="so-do"></a>
## Sơ đồ cách hoạt động

Nhóm để phần giải thích kỹ thuật chủ yếu ở 3 sơ đồ dưới đây cho dễ nhìn:

**1. Cách chia các lớp trong dự án**
<p align="center">
  <img src="docs/diagrams/01-layered-architecture.svg" alt="Kiến trúc 3 lớp của ExamSched" width="100%" />
</p>

**2. Từ file dữ liệu đầu vào đến kết quả lịch thi**
<p align="center">
  <img src="docs/diagrams/02-algorithm-pipeline.svg" alt="Luồng xử lý dữ liệu và thuật toán" width="100%" />
</p>

**3. Quy trình kiểm tra tự động trên GitHub**
<p align="center">
  <img src="docs/diagrams/03-github-ci-security-flow.svg" alt="Quy trình kiểm thử và bảo mật trên GitHub" width="100%" />
</p>

*(Nếu muốn xem bản phóng to có thể bấm chọn, mở các file `.html` cùng tên trong `docs/diagrams/`.)*

---

<a id="chay-thu"></a>
## Chạy thử nhanh

**Cách 1 — Chạy trực tiếp (khuyên dùng):**
```powershell
npm install
npm run dev
```
Mở `http://localhost:3000` trên trình duyệt. Có sẵn dữ liệu mẫu để thử ngay.

**Cách 2 — Chạy bằng Docker:**
```bash
docker compose up --build
```
Mở `http://localhost:5173`.

*Dùng thử nhanh:*
- **Sinh viên:** nhập mã `S000000` để xem lịch cá nhân và mở phòng 3D.
- **Giáo viên:** bấm **Cổng Giáo viên** → chọn mẫu nhỏ/lớn hoặc tải file lên (có sẵn 2 bộ mẫu nhỏ trong `data/app_samples/` là `toronto_hec92` và `itc2007_set9`).

---

<a id="cau-truc-ma-nguon"></a>
## Cấu trúc mã nguồn

| Thư mục | Dùng để làm gì |
|---|---|
| `core/` | Phần thuật toán Python nhóm tự viết: đọc file, xếp ca thi, chia phòng, chia giám thị và xếp lại khi có sự cố |
| `backend/` | API Python (FastAPI) nối phần thuật toán `core/` với giao diện và xuất Excel/PDF |
| `server.ts`, `server/` | Máy chủ web (Node/Express) chạy cùng giao diện ở cổng `3000` khi gõ `npm run dev` |
| `frontend/` | Giao diện web (React + Tailwind + Three.js cho phòng 3D) |
| `lean/` | File chứng minh bằng Lean 4 cho phép đổi ca chuỗi Kempe (không còn `sorry`) |
| `tests/` | Bộ kiểm thử tự động cho thuật toán và các bộ dữ liệu thật |
| `benchmarks/` | Script tải dữ liệu chuẩn và đo tốc độ chạy |
| `data/app_samples/` | 2 bộ dữ liệu nhỏ có sẵn để upload thử trực tiếp trên app |
| `reports/`, `docs/` | Báo cáo kết quả, tài liệu giải thích và sơ đồ |

**Kết quả chạy thử chính:**
- **Toronto (13 bộ):** 13/13 bộ không trùng ca, điểm phạt lệch không quá 15% so với mức tham chiếu.
- **ITC 2007 (12 bộ):** 12/12 bộ không vi phạm ràng buộc cứng và đủ chỗ ngồi.
- **Quy mô 12.000 SV / 450 môn:** chia phòng mất trung vị **35.88 ms** (dưới ngưỡng 5 giây).

Chạy lại test trên máy local:
```powershell
.venv\Scripts\pytest.exe tests/unit/test_parsers.py tests/unit/test_real_benchmarks.py -o addopts= -v
npm run build
```

---

<a id="tai-lieu"></a>
## Tài liệu liên quan

| Tài liệu | Xem gì trong file này |
|---|---|
| [reports/toronto_itc2007_report.md](reports/toronto_itc2007_report.md) | Bảng kết quả chi tiết khi chạy thử 13 bộ Toronto và 12 bộ ITC 2007 |
| [docs/DATASETS.md](docs/DATASETS.md) | Nguồn tải dữ liệu, giấy phép và cách ẩn danh thông tin sinh viên/giảng viên |
| [docs/CORE_ALGORITHMS.md](docs/CORE_ALGORITHMS.md) | Giải thích ngắn gọn kèm đoạn code chính của các thuật toán nhóm tự cài đặt |
| [docs/PROJECT_REPORT.md](docs/PROJECT_REPORT.md) | Nhật ký tiến độ từng ngày, tổng kết phần đã làm được và những việc còn lại |
| [docs/TEAM_ASSIGNMENT.md](docs/TEAM_ASSIGNMENT.md) | Bảng phân công công việc của 4 thành viên trong nhóm |
| [docs/AI_USAGE_LOG.md](docs/AI_USAGE_LOG.md) | Ghi chú các lần nhóm có dùng AI hỗ trợ để tiện kiểm tra và minh bạch |

---

<a id="thanh-vien"></a>
## Thành viên nhóm

| Thành viên | MSSV | Vai trò | Công việc chính | Chữ ký số |
|---|---|---|---|---|
| **Hoàng Hải** | 25112038 | Nhóm trưởng | Lên kế hoạch, chia việc và quản lý GitHub; cùng làm thuật toán và định hướng chứng minh Lean 4; đặt quy tắc dùng AI; duyệt giao diện, báo cáo, slide và tự kiểm thử dữ liệu mẫu. | Hải |
| **Hà Nguyên** | 25112091 | Thuật toán & API | Cùng Hải viết thuật toán và chứng minh; làm API nối giao diện với phần lõi; thu thập và xử lý dữ liệu ban đầu; duyệt thứ 2 cho luồng làm việc và AI. | Nguyên |
| **Triều Nguyên** | 25112092 | Thiết kế & Kiểm thử | Dựng khung báo cáo ban đầu, lên ý tưởng slide và kịch bản video; thiết kế logo và đóng góp giao diện; chạy kiểm thử luồng sử dụng. | Nguyên|
| **Minh** | 25112085 | Báo cáo, Slide & Frontend | Hoàn thiện báo cáo, slide và kịch bản video; cùng Triều Nguyên thiết kế giao diện; tham gia chứng minh Lean 4. |Minh |

---

<div align="center">
  <sub>ExamSched · Đồ án Toán rời rạc</sub>
</div>
