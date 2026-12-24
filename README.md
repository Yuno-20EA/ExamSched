# ExamSched (Đề tài 20 — VJU-VNU)

Hệ thống **Lập lịch thi, Phân phòng thi và Phân công Giám thị** (*Exam Timetabling, Room Allocation & Invigilator Scheduling*) với **100% lõi thuật toán tự cài đặt (R1)**, kiến trúc **3 tầng nghiêm ngặt (R2)**, **kiểm thử 4 tầng (R3)**, **chứng minh hình thức Lean 4 không `sorry` (M6)**, **tăng tốc Numba + CSR (R8)** và giao diện **Studio Glass + Phòng thi 3D (Three.js)**.

---

## 1. Cây thư mục dự án (Đã tối ưu — 161 file được quản lý trên Git)

> Các thư mục cục bộ nặng/sinh tự động (`node_modules/`, `.venv/`, `graphify-out/`, `.agent/skills/`, `mutants/`, `data/runs/`) đã được đưa vào `.gitignore` để kho GitHub luôn gọn sạch.

```text
ExamSched/
├── core/                      # Tầng 1: 100% thuật toán tự cài đặt (R1, R2)
│   ├── models/                # domain.py, graph.py (CSR export), solution.py
│   ├── parsers/               # toronto.py (.crs/.stu), itc2007.py (.exam), tabular.py (.csv/.xlsx + SHA-256 R5)
│   ├── coloring/              # greedy.py (Welsh-Powell, DSATUR), clique.py (Bron-Kerbosch), exact_bnb.py
│   ├── metaheuristic/         # kempe.py (Chuỗi Kempe + ΔΠ), simulated_annealing.py, mpp.py
│   ├── network_flow/          # edmonds_karp.py (Max-Flow & Min-Cut S*)
│   ├── matching/              # hopcroft_karp.py, circulation.py (Luồng có cận dưới F4)
│   ├── constraints/           # preprocessor.py (F2 pre-assignment, F6 nhu cầu đặc biệt, ITC H1–H5)
│   ├── fast_ext/              # csr_sa.py (Numba @njit + CSR kernel — 20.96× speedup)
│   └── exact/                 # Chỉ nơi này dùng solver ngoài: ilp_coloring.py, column_generation.py, lovasz_theta.py
├── backend/                   # Tầng 2: FastAPI REST API & Xuất báo cáo hành chính
│   ├── app/
│   │   ├── main.py, schemas.py
│   │   ├── routers/           # upload.py, schedule.py, rooms.py, invigilators.py, lookup.py
│   │   └── services/          # run_store.py (In-memory + JSON snapshot)
│   └── reporting/             # excel_export.py (OpenPyXL), pdf_export.py (ReportLab)
├── frontend/                  # Tầng 3: React + TypeScript (strict) + TailwindCSS + Three.js
│   ├── src/
│   │   ├── api/client.ts      # HTTP client + Bearer Admin auth header
│   │   ├── types/api.ts       # Khớp 1–1 với backend/app/schemas.py
│   │   ├── lib/               # gmailAuth.ts (Firebase OAuth), calendarIcs.ts (xuất .ics)
│   │   ├── components/        # Classroom3DView, ConflictGraphView, FlowDiagramBoard, ScheduleMatrix,
│   │   │                      # MinCutAlertPanel, InvigilatorTable, RolePortal, AdminOtpModal,
│   │   │                      # StudioAtmosphere, StudioLightingPanel, GuideDrawer, BrandLogo, ExamScheduleShowcase
│   │   └── pages/LookupPortal.tsx
│   ├── Dockerfile & nginx.conf
├── server.ts & server/        # Runtime preview Node/Express tích hợp OTP Admin (Gmail/SMTP)
├── lean/                      # Chứng minh hình thức Lean 4 (Kempe.lean — 0 sorry)
├── tests/                     # 4 tầng kiểm thử (R3)
│   ├── unit/                  # Unit tests (94.36% branch coverage trên core/)
│   ├── oracle/                # Đối chứng 0 sai số vs OR-Tools / NetworkX
│   └── property/              # Property-based tests (Hypothesis)
├── benchmarks/                # generator.py (seed=42), download_datasets.py, run_n1_n4.py, profile_and_compare.py
│   └── results/               # profiling_report.json, experiments_summary.json
├── docs/                      # AI_USAGE_LOG.md, CORE_ALGORITHMS.md, TEAM_ASSIGNMENT.md, DATASETS.md, PROJECT_REPORT.md
├── .github/workflows/         # CI (pytest, mypy, ruff, tsc, lake build) & Security (CodeQL, Bandit, gitleaks)
├── AGENTS.md & .antigravity/  # Bộ quy tắc bắt buộc R1–R11, M1–M7, F1–F6
├── docker-compose.yml         # Khởi chạy 1 lệnh (backend + frontend nginx proxy)
└── pyproject.toml             # Khóa phiên bản & cấu hình pytest/mypy/ruff/bandit/mutmut
```

---

## 2. Đánh giá những điểm đã đạt so với yêu cầu dự án

| Nhóm yêu cầu | Nội dung chính | Trạng thái | Bằng chứng xác minh |
|---|---|---|---|
| **R1 & R2** | Tự cài đặt 100% lõi thuật toán; tách lớp 3 tầng không import ngược | **Đạt** | Quét import: **0 vi phạm** ngoài `core/exact/` |
| **R3** | Kiểm thử 4 tầng (Unit $\ge 85\%$, Oracle, Hypothesis, Mutmut) | **Đạt** | `pytest`: **36 passed**, branch cov **`94.36%`**; Oracle **50 Coloring + 50 Flow + 50 Matching (0 sai số)**; `mutmut`: **`greedy.py` 90/101 (89.1%)**, **`edmonds_karp.py` 281+8/344 (84.0%)** |
| **R4 & R7** | Tái lập cố định `seed=42`, Docker 1 lệnh, giải thích kết quả | **Đạt** | `docker compose config` OK; `generator.py` & `run_all_experiments.sh` sẵn sàng *(Docker daemon cần bật khi chạy `up --build`)* |
| **R5** | Nguồn dữ liệu, ẩn danh PII (SHA-256), bảo vệ bí mật | **Đạt** | [DATASETS.md](docs/DATASETS.md), `anonymize_identifier()`, `bandit`: **0 lỗi** |
| **R6** | Bắt lỗi định dạng an toàn HTTP 422, không crash | **Đạt** | Kiểm chứng qua `test_backend_api.py` & `test_parsers.py` |
| **R8** | Đo 30 lần (median + IQR + hardware), `cProfile` + Numba CSR `< 5s` | **Đạt** | [profiling_report.json](benchmarks/results/profiling_report.json): SA Numba **`332.58 ms`** vs Python **`6,972.10 ms`** (**20.96× speedup**); VJU 12k/450 phân phòng **`35.88 ms`** (`all_feasible: true`) |
| **R9** | CI tự động (`pytest`, `mypy --strict`, `ruff`, `tsc`, `lake build`) | **Đạt** | `mypy --strict` (**0 lỗi**, 46 tệp), `ruff` (**0 lỗi**), `frontend` build **2.292 modules** |
| **M1–M7** | Ký hiệu hình thức, chứng minh, $LB/UB/\text{gap}$, Lean 4 Kempe | **Đạt** | `cd lean && lake build`: **4 jobs OK, 0 `sorry`**; kiểm chứng $\omega(G) \le \chi_f(G) \le \chi(G)$ |
| **F1–F6 & T1–T6** | Đủ 6 chức năng (gồm F6 nhu cầu đặc biệt) & 6 cụm thuật toán | **Đạt** | Toàn bộ `core/`, `backend/`, `frontend/` |
| **N1–N4** | N4 (VJU 12k/450 `<5s`) đã đạt; N1 (13 Toronto) & N2 (12 ITC 2007) | **Một phần** | N4 đạt **`35.88 ms`**; N1–N2 **cần chạy tải mạng** (`EXAMSCHED_DOWNLOAD=1`) để xuất bảng cuối |

---

## 3. Những phần thêm vào (Vượt yêu cầu cơ bản)

- **Hướng mở rộng 1 — Hàm Theta Lovász $\vartheta(\overline{G})$:** [`core/exact/lovasz_theta.py`](core/exact/lovasz_theta.py) kiểm chứng Định lý Kẹp Sandwich $\omega(G) \le \vartheta(\overline{G}) \le \chi_f(G) \le \chi(G)$.
- **Hướng mở rộng 2 — Lập lịch lại động (MPP):** [`core/metaheuristic/mpp.py`](core/metaheuristic/mpp.py) tối thiểu hóa số sinh viên bị đổi lịch khi có sự cố ca/phòng.
- **Sơ đồ phòng thi 3D tương tác (Three.js):** [`Classroom3DView.tsx`](frontend/src/components/Classroom3DView.tsx) xoay 360°, chỉnh hàng/cột bàn ghế, định vị ghế thí sinh (`Xem 3D`) và dự phòng 2D.
- **Studio Glass 5 chế độ ánh sáng & Lucide Icons:** 5 preset (*Ban mai, Cơn mưa, Buổi trưa, Hoàng hôn, Đêm khuya*), chỉnh độ sáng 10–100%, lazy-load tách chunk (`Classroom3DView`, `AdminOtpModal`).
- **Bảo mật Quản trị viên ẩn (OTP Gmail/SMTP):** `server/adminAuth.ts` + `AdminOtpModal.tsx` (băm SHA-256 OTP 6 số, TTL 5 phút, Bearer token trong bộ nhớ, mở qua gõ `examadmin` hoặc bấm 5× logo).
- **Sơ đồ trùng lịch dạng hộp & Xuất lịch `.ics`:** [`FlowDiagramBoard.tsx`](frontend/src/components/FlowDiagramBoard.tsx) & [`calendarIcs.ts`](frontend/src/lib/calendarIcs.ts).

---

## 4. Trích đoạn code lõi của thuật toán

Xem đầy đủ các đoạn code lõi đã trích xuất và kiểm chứng tại **[`docs/CORE_ALGORITHMS.md`](docs/CORE_ALGORITHMS.md)**:
- **T1:** `dsatur()` (`core/coloring/greedy.py`) & `bron_kerbosch_pivot()` (`core/coloring/clique.py`)
- **T4:** `compute_delta_penalty()` (`core/metaheuristic/kempe.py`) & Numba CSR kernel (`core/fast_ext/csr_sa.py`)
- **T2:** `FlowNetwork.edmonds_karp()` + trích xuất Min-Cut $S^*$ (`core/network_flow/edmonds_karp.py`)
- **T3:** `hopcroft_karp()` (`core/matching/hopcroft_karp.py`) & `CirculationSolver` (`core/matching/circulation.py`)
- **M6:** Định lý Lean 4 `kempe_swap_preserves_proper` (`lean/ExamSched/Kempe.lean`)

---

## 5. Bảng phân công công việc

Xem chi tiết phân công 42 nhiệm vụ (cả mô hình 4 thành viên và rút gọn 3 thành viên) cùng ô chữ ký xác nhận tại **[`docs/TEAM_ASSIGNMENT.md`](docs/TEAM_ASSIGNMENT.md)**.

| Thành viên | Vai trò | Thư mục chính | Trọng tâm |
|---|---|---|---|
| **TV1** | Toán học, Chứng minh & Lean 4 | `lean/`, `core/exact/`, `core/constraints/` | M1–M7, Lean 4 (0 `sorry`), ILP, $\chi_f(G)$, F2/F6, Báo cáo PDF |
| **TV2** | Thuật toán Lõi & Tối ưu tốc độ | `core/parsers/`, `coloring/`, `metaheuristic/`, `network_flow/`, `matching/`, `fast_ext/` | T1–T4, Numba CSR, Profiling R8 `< 5s` |
| **TV3** | Backend, QA & Thực nghiệm | `backend/app/`, `tests/`, `benchmarks/`, `.github/` | FastAPI, Kiểm thử 4 tầng, CI/CD, Docker, N1–N4 |
| **TV4** | Giao diện, Báo cáo & Demo | `frontend/`, `backend/reporting/`, `server/` | React/TS Studio Glass, 3D Room, OTP Admin, Excel/PDF, Slide & Video |

---

## 6. Khả năng mở rộng trong tương lai

1. **Hoàn tất thực nghiệm chuẩn quốc tế N1–N2:** Chạy `EXAMSCHED_DOWNLOAD=1 bash benchmarks/run_all_experiments.sh` để sinh đầy đủ bảng kết quả 13 bộ Toronto & 12 bộ ITC 2007 và tinh chỉnh tham số SA/Reheating nếu cần.
2. **Hợp nhất Backend duy nhất:** Đồng bộ cơ chế xác thực OTP/Bearer từ `server/adminAuth.ts` sang FastAPI (`backend/`) để thống nhất 1 backend chuẩn cho triển khai thực tế.
3. **Cơ sở dữ liệu bền vững & Đa kỳ thi:** Thay JSON snapshot (`data/runs/`) bằng PostgreSQL/SQLite để lưu lịch sử nhiều học kỳ và phân quyền RBAC.
4. **Tối ưu đa mục tiêu (Pareto Front) & Lập lịch liên thông:** Hỗ trợ cân bằng đồng thời số ca, phạt lân cận, sức chứa phòng, khoảng cách di chuyển giữa tòa nhà và xếp lịch thi lại.
5. **Trải nghiệm di động (PWA) & Thông báo tự động:** Hỗ trợ cài ứng dụng tra cứu SBD/phòng thi trên điện thoại và gửi thông báo nhắc giờ/đổi phòng qua Email/Zalo.

---

## 7. Hướng dẫn chạy & Kiểm chứng nhanh

```bash
# Khởi chạy bằng Docker (1 lệnh — R4, R7)
docker compose up --build
# Frontend: http://localhost:5173 | Backend API Docs: http://localhost:8000/docs
```

```powershell
# Chạy cục bộ (Windows PowerShell)
.venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --port 8000
cd frontend; npm run dev

# Kiểm thử & xác minh toàn diện
.venv\Scripts\python.exe -m pytest
.venv\Scripts\python.exe -m mypy --strict core backend
.venv\Scripts\python.exe -m ruff check core backend tests benchmarks
.venv\Scripts\python.exe -m bandit -c pyproject.toml -r core backend
cd frontend; npm run build
cd ..\lean; lake build
```

```bash
# Tải 25 bộ benchmark chuẩn & tái lập N1–N4 (cần mạng Internet)
EXAMSCHED_DOWNLOAD=1 bash benchmarks/run_all_experiments.sh
```
