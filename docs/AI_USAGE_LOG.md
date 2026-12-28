# Nhật ký sử dụng AI

Ghi lại ngắn gọn các buổi nhóm có dùng AI hỗ trợ để tiện rà soát và đảm bảo minh bạch khi nộp bài.

![Quy trình kiểm tra chất lượng và bảo mật](./diagrams/03-github-ci-security-flow.svg)

| Ngày | Buổi làm việc | AI hỗ trợ phần nào | Nhóm đã kiểm tra lại |
|---|---|---|---|
| **16/12/2026** | Khởi tạo & dựng chức năng chính | Dựng cấu trúc 3 lớp, viết các thuật toán lõi (`core/`), chứng minh Lean 4 (`Kempe.lean`), bộ test tự động, API FastAPI, chuyển sang Express/Vite và làm giao diện Studio Glass. | `pytest` 36/36 pass (`>= 93%` branch cov), `mypy --strict`, `ruff`, `bandit` 0 lỗi, `lake build` **0 `sorry`**, `mutmut` trên `greedy.py` (90/101). |
| **19/12/2026** | Phân quyền, phòng 3D & sửa lỗi | Làm xác thực giáo viên, phòng học 3D (Three.js), gọn sơ đồ trùng lịch dạng hộp và sửa các lỗi cảnh báo `max_slots`/SBD. | Biên dịch, kiểm tra kiểu và test HTTP API trực tiếp. |
| **23/12/2026** | Tối ưu dung lượng & giao diện | Tách lazy-load phòng 3D & hộp đăng nhập, dọn export thừa và chuẩn hóa CSS. | JS đầu trang giảm **-75,8%** (`997.73` → `241.61 kB`); `pytest` 36/36, `lake build` 0 `sorry`. |
| **24/12/2026** | Đo tốc độ & tải 25 bộ đề thật | Chạy lại profiling 30 lượt, bổ sung test `mutmut` cho `edmonds_karp.py`, viết pipeline tải Toronto/ITC 2007 và sửa 2 lỗi dữ liệu gốc trong `.exam`. | VJU **35.88 ms** trung vị (`20,96×` Numba); `mutmut` `edmonds_karp.py` **84,0%**; `pytest` & `mypy` pass. |
| **25/12/2026** | Hoàn thiện N1/N2, upload đa định dạng & phông toán | Ép cứng `AFTER`/`COINCIDENCE`, cân bằng tải phòng, chỉnh lịch làm nguội SA; hỗ trợ tải trực tiếp Toronto/ITC/JSON/CSV lớn; thêm phông `STIX Two Text`, làm gọn bảng toán và sửa công thức `gap` khớp backend. | Toronto **13/13**, ITC **12/12**; `pytest` 39/39; build/lint 0 lỗi; kiểm tra trực quan mẫu 24 & 450 môn trên trình duyệt. |
| **26/12/2026** | Chụp ảnh thực tế & dọn kho | Chụp 5 ảnh mới trong `public/assets/readme/`, thêm bảng 4 thành viên, xóa 5 ảnh cũ không dùng trong `public/assets/aistudio/` và bỏ `.playwright-cli/` vào `.gitignore`. | Kiểm tra lại toàn bộ đường dẫn ảnh và build/lint 0 lỗi. |
| **27/12/2026** | Viết lại tài liệu dễ đọc hơn | Rút gọn `README.md` và 5 file trong `docs/` theo lối viết tự nhiên, ưu tiên hình ảnh và sơ đồ. | Kiểm tra đủ link ảnh/sơ đồ, giữ nguyên MSSV (`25112038`, `25112091`, `25112092`, `25112085`) và cột chữ ký số. |
| **28/12/2026** | Mở rộng chứng minh Lean 4 (T1–T6, F6/MPP) | Viết 6 mô-đun Lean 4 thuần (không thêm Mathlib): `ColoringBounds`, `NetworkFlow`, `BipartiteMatching`, `ILPColoring`, `FractionalBound`, `ConstraintsMPP`; cập nhật `ExamSched.lean` và `docs/CORE_ALGORITHMS.md`. | Quét tĩnh sạch **0 `sorry`/`admit`/`axiom`/`unsafe`** theo rule CI; *chưa chạy `lake build` trong môi trường không có Lean 4 — cần xác nhận lại local hoặc trên GitHub Actions `lean-proofs`*. |
