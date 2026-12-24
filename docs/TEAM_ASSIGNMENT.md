# Bảng Phân Công Nhiệm Vụ (ExamSched — Đề tài 20)

> Áp dụng cho quy mô nhóm **3–4 sinh viên** theo cấu trúc phân lớp R2, quy ước Git R9 (`<type>/<member-id>-<short-description>`), và cơ chế chấm điểm cá nhân $\alpha \in [0.5;\, 1.1]$.

## 1. Mô hình 4 Thành viên (Chuẩn đề cương)

| Thành viên | Vai trò chính | Thư mục phụ trách | Nhiệm vụ chính (TASK-01 → TASK-42) | Căn cứ vấn đáp cá nhân | Trạng thái mã nguồn |
|---|---|---|---|---|---|
| **TV1** | Trưởng nhóm Toán học, Chứng minh & Lean 4 | `lean/`, `core/exact/`, `core/constraints/` | `TASK-07` (M1), `TASK-11` (ILP), `TASK-12` (Sinh cột $\chi_f$), `TASK-17` (M2/M3/M7), `TASK-18` (Lean 4 M6), `TASK-26` (F2/F6), `TASK-36` (N3 600s), `TASK-38` (Báo cáo PDF) | Chứng minh Lean 4, bất đẳng thức clique, công thức sinh cột, khoảng cách `gap`, Lovász Theta | Đã hoàn thiện code & Lean 4 (0 `sorry`); chờ tải N3 thực tế |
| **TV2** | Kỹ sư Thuật toán Lõi & Tối ưu Hiệu năng | `core/parsers/`, `core/coloring/`, `core/metaheuristic/`, `core/network_flow/`, `core/matching/`, `core/fast_ext/` | `TASK-05` (Parsers 25 bộ), `TASK-09`/`10` (WP, DSATUR, BK, B&B), `TASK-13`/`14` (Kempe, $\Delta\Pi$, SA), `TASK-15` (Edmonds–Karp & Min-Cut), `TASK-16` (Hopcroft–Karp & Circulation), `TASK-31`/`32` (Profiling R8, Numba CSR `<5s`) | Cập nhật gia tăng $\Delta\Pi$, trích xuất Min-Cut $S^*$, speedup 20,96× & VJU 35,88 ms | Đã hoàn thiện 100% lõi + `profiling_report.json` |
| **TV3** | Kỹ sư Backend, QA & Thực nghiệm | `backend/app/`, `tests/`, `benchmarks/`, `.github/` | `TASK-01`→`04` (Monorepo, CI, Docker), `TASK-06` (Ẩn danh R5 & `generator.py`), `TASK-19`→`22` (Unit $\ge 85\%$, Oracle, Hypothesis, `mutmut`), `TASK-23`→`25`/`27` (FastAPI routers), `TASK-34`/`35`/`37` (`run_all_experiments.sh` N1–N4) | Kiến trúc API, bất biến Hypothesis, `mutmut` (89,1% `greedy.py`, 84,0% `edmonds_karp.py`), quy trình tái lập | Đã hoàn thiện API & 4 tầng test; chờ chạy N1/N2 khi có mạng |
| **TV4** | Kỹ sư Giao diện, Báo cáo Hành chính & Demo | `frontend/`, `backend/reporting/`, `server.ts`, `server/` | `TASK-08` (Đề cương), `TASK-28`→`30` (Dashboard, Min-Cut UI, Lookup & Excel/PDF), `TASK-33` (Beta), `TASK-39`→`42` (Demo, Video $\le 5$ phút, Slide 15 phút, Tập dượt bảo vệ) | Luồng demo trực tiếp (Studio Glass, 3D Classroom, OTP Admin, Flow Diagrams), xử lý lỗi R6 trên UI | Đã hoàn thiện UI, 3D, OTP & build độc lập; chờ quay video/slide |

## 2. Phương án rút gọn nếu nhóm 3 Thành viên

| Thành viên | Vai trò gộp | Nhiệm vụ tiếp nhận |
|---|---|---|
| **Thành viên A** | Toán học, Chứng minh, Lean 4 & Đối chứng | Toàn bộ **TV1** + hỗ trợ Đề cương (`TASK-08`) & Slide toán (`TASK-41`). |
| **Thành viên B** | Thuật toán Lõi, Tối ưu & Thực nghiệm | Toàn bộ **TV2** + chạy benchmark N1–N4 (`TASK-34`, `35`, `37`). |
| **Thành viên C** | Full-stack Web (FastAPI + React), QA & Demo | Hạ tầng/QA/API của **TV3** + Giao diện/Báo cáo/Demo của **TV4**. |

## 3. Xác nhận phân công & Chữ ký thành viên

| STT | Họ và tên | Mã sinh viên | Vai trò | Chữ ký |
|---|---|---|---|---|
| 1 | *(Điền tên)* | *(MSSV)* | TV1 / A | |
| 2 | *(Điền tên)* | *(MSSV)* | TV2 / B | |
| 3 | *(Điền tên)* | *(MSSV)* | TV3 / C | |
| 4 | *(Điền tên)* | *(MSSV)* | TV4 (nếu có) | |
