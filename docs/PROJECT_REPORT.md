# Tiến độ dự án — ExamSched

Cập nhật đến **`27/12/2026`**. File này ghi lại ngắn gọn nhóm đã làm gì qua từng ngày, kết quả chính và những chỗ còn chờ hoàn thiện trước khi nộp báo cáo cuối.

> **Lưu ý:** Môi trường preview không có `.git` nên mốc ngày được tổng hợp từ [`docs/AI_USAGE_LOG.md`](./AI_USAGE_LOG.md), [`reports/toronto_itc2007_report.md`](../reports/toronto_itc2007_report.md) và các file kết quả trong `benchmarks/results/`. Nếu cần gắn mã commit SHA/tác giả, bổ sung trực tiếp từ `git log` trên máy nhóm.

![Kiến trúc 3 lớp của ExamSched](./diagrams/01-layered-architecture.svg)

---

## Tóm tắt nhanh theo ngày

| Ngày | Việc chính đã làm | Kết quả nổi bật |
|---|---|---|
| **16/12/2026** | Dựng khung 3 lớp (`core/`, `backend/`, `frontend/`), viết toàn bộ thuật toán lõi, chứng minh Lean 4, bộ test và giao diện web bản đầu (Studio Glass). | `pytest` 36/36 pass (`>= 93%` branch cov), `lake build` **0 `sorry`**, `mutmut` trên `greedy.py` (90/101). |
| **19/12/2026** | Tách góc nhìn sinh viên/giáo viên, thêm phòng thi 3D (Three.js), gọn lại bảng kiểm tra trùng lịch dạng hộp, sửa các lỗi nhỏ về cảnh báo số ca và SBD. | Bản báo cáo đầu tiên; kiểm tra chạy thông suốt trên trình duyệt. |
| **23/12/2026** | Tách tải chậm (lazy-load) phòng 3D & hộp thoại đăng nhập, dọn mã thừa và CSS. | JS tải lần đầu giảm từ `997.73 kB` xuống `241.61 kB` (**-75,8%**); `pytest` 36/36 pass. |
| **24/12/2026** | Đo lại tốc độ 30 lượt, chạy `mutmut` cho Edmonds–Karp, tải 25 bộ đề thật Toronto + ITC 2007 và sửa lỗi đặc thù của file `.exam`. | VJU 12.000 SV / 450 môn: **35.88 ms** trung vị; Numba CSR nhanh hơn **20,96×**; `mutmut` `edmonds_karp.py` **84,0%**. |
| **25/12/2026** | Xử lý cứng `AFTER`/`COINCIDENCE` + cân bằng tải phòng, tinh chỉnh tốc độ làm nguội SA; hỗ trợ kéo-thả trực tiếp file Toronto/ITC/CSV lớn; đổi phông toán `STIX Two Text` và viết gọn phần giải thích công thức. | Toronto **13/13** (`<= 15%`), ITC 2007 **12/12** (`0` lỗi cứng, đủ phòng); `pytest` **39/39** (`91.27%` branch cov); build/lint `0` lỗi. |
| **26/12/2026** | Chụp mới 5 ảnh giao diện thật cho `README.md`, cập nhật bảng 4 thành viên, xóa 5 ảnh cũ trong `public/assets/aistudio/` và thêm `.playwright-cli/` vào `.gitignore`. | Kho mã nguồn sạch hơn; toàn bộ ảnh mới hiển thị rõ trên GitHub. |
| **27/12/2026** | Viết lại `README.md` và toàn bộ 5 file trong `docs/` theo hướng ngắn gọn, dễ đọc, ưu tiên hình ảnh và sơ đồ. | Tài liệu đồng bộ với mã nguồn, giữ nguyên MSSV và cột chữ ký số. |

---

## Giao diện thực tế hiện tại

<table>
  <tr>
    <td width="50%" align="center">
      <img src="../public/assets/readme/03-schedule-math.png" alt="Kiểm chứng chất lượng lịch và công thức toán" />
      <br /><sub>Bảng đánh giá lịch thi (phông toán STIX Two Text + bảng quy đổi điểm phạt)</sub>
    </td>
    <td width="50%" align="center">
      <img src="../public/assets/readme/05-classroom-3d.png" alt="Sơ đồ chỗ ngồi lớp học 3D" />
      <br /><sub>Phòng thi 3D xoay 360° (có chế độ 2D cho máy yếu)</sub>
    </td>
  </tr>
</table>

---

## Bảng trạng thái các yêu cầu chính

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Thuật toán tự viết (`R1`) | Đạt | `core/` thuần Python (`openpyxl` chỉ nạp khi đọc `.xlsx`). |
| Chứng minh Lean 4 (`M6`) | Đạt | `lean/ExamSched/Kempe.lean`, `lake build` **0 `sorry`**. |
| Toronto 13 bộ (`N1`) | **13/13 Đạt** | Chi tiết từng bộ ở [`reports/toronto_itc2007_report.md`](../reports/toronto_itc2007_report.md). |
| ITC 2007 12 bộ (`N2`) | **12/12 Đạt** | `0` vi phạm ràng buộc cứng, đủ chỗ ngồi (vượt mục tiêu `>= 8/12`). |
| Đối chứng Solver (`N3`) | Chờ file | `data/results/comparison/n3_solver_comparison.json` chưa có trong container này; cần chép lại từ máy chạy cục bộ trước khi đưa bảng N3 vào báo cáo cuối. |
| Quy mô trường học (`N4`) | Đạt (giả lập) | **35.88 ms** trung vị trên 12.000 SV / 450 môn (`profiling_report.json`). |

---

## Những việc nhỏ còn lại

1. Đưa thêm `n3_solver_comparison.json` (nếu trích bảng đối chứng 600s trong báo cáo cuối).
2. Chốt 1 cách viết công thức `gap` duy nhất trong báo cáo: code hiện tính `(UB - LB) / UB` (giao diện đã hiện đúng công thức này).
3. Chỉnh nhẹ nút điều hướng trên màn hình điện thoại rất nhỏ (`390px`) và tách nội dung `GuideDrawer.tsx` cho sinh viên / giáo viên.
4. Nếu cần lưu lịch lâu dài khi khởi động lại server Node (`server.ts`), chuyển `runStore` từ RAM sang cơ sở dữ liệu.
