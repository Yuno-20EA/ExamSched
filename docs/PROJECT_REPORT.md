# Báo cáo Tổng kết Dự án theo Từng Ngày — ExamSched (Đề tài 20)

- **Ngày cập nhật:** `25/12/2026`
- **Phạm vi tài liệu:** Tổng hợp tiến độ phát triển **ExamSched** theo từng ngày từ `16/12/2026` đến `25/12/2026`, kết quả thực nghiệm đã xác minh, trạng thái kiến trúc/bảo mật hiện tại và danh sách việc còn chờ hoàn tất trên máy cục bộ trước khi xuất báo cáo học phần.
- **Lưu ý nguồn lịch sử (minh bạch):** Môi trường hiện tại **không chứa thư mục `.git` và chưa gắn URL/token GitHub**, do đó chưa đọc được trực tiếp `git log` (mã SHA, tên tác giả từng commit). Toàn bộ mốc ngày bên dưới được đối chiếu trung thực từ `docs/AI_USAGE_LOG.md`, `reports/toronto_itc2007_report.md`, `benchmarks/results/profiling_report.json`, `benchmarks/results/experiments_summary.json`, `README.md` và mã nguồn đang có trên đĩa. Mã commit duy nhất xuất hiện trong nhật ký dự án là `83ae4df` (ngày `24/12/2026`). Nếu bạn gửi thêm kết quả `git log --date=short --stat` hoặc link repo công khai, có thể chèn chính xác mã SHA/tác giả vào từng dòng.

---

## 1. Tổng quan dự án

**ExamSched** là hệ thống lập lịch thi, phân phòng thi, phân công giám thị và tra cứu lịch cá nhân cho học phần Toán rời rạc (VJU–VNU), giải quyết 4 mục tiêu cốt lõi:

- **Không trùng ca thi (ràng buộc cứng):** hai môn có chung sinh viên phải xếp ở hai ca khác nhau; hỗ trợ khóa ca cố định (`F2`), nhu cầu đặc biệt (`F6`) và `AFTER` / `COINCIDENCE` / `EXCLUSION` của chuẩn ITC 2007.
- **Giảm thi dồn dập (hàm mục tiêu mềm Toronto):** tối thiểu hóa hàm phạt lân cận $\Pi(c)$ bằng **Chuỗi Kempe + Simulated Annealing**.
- **Phân phòng đủ chỗ & chẩn đoán nghẽn:** dùng **Edmonds–Karp Max-Flow** và trích xuất **Lát cắt cực tiểu (Min-Cut)** khi thiếu ghế.
- **Phân công giám thị công bằng & tra cứu dễ dùng:** ghép cặp **Hopcroft–Karp / Circulation**, xem phòng thi **3D** (Three.js), sơ đồ luồng tránh trùng, xuất **Excel/PDF/.ics**.

---

## 2. Nhật ký tiến độ theo từng ngày (`16/12` → `25/12/2026`)

> Bảng tóm tắt mốc chính; chi tiết từng ngày nằm ở các tiểu mục `2.1`–`2.5`.

| Ngày | Trọng tâm chính | Kết quả kiểm chứng ghi nhận |
|---|---|---|
| **16/12/2026** | Dựng nền 3 lớp, toàn bộ lõi thuật toán, Lean 4, kiểm thử 4 tầng, FastAPI, React UI & chuyển sang Express/Vite + Studio Glass | `pytest` 36/36 pass (`>= 93%`–`94.4%` branch cov), `mypy --strict`, `ruff`, `bandit` 0 lỗi, `lake build` 0 `sorry`, `mutmut` trên `greedy.py` (90/101) |
| **19/12/2026** | Tách vai trò công khai/giáo viên, phòng thi 3D (Three.js), sơ đồ luồng tránh trùng, OTP Admin bản đầu & sửa lỗi P1/P2 | `compile_applet`, `lint_applet`, kiểm tra HTTP API trực tiếp; xuất bản `docs/PROJECT_REPORT.md` v1 |
| **23/12/2026** | Cài bộ công cụ tối ưu/UI (`shrink-anything`, `hallmark`, `taste-skill`, `impeccable`), cắt bundle JS & dọn quy tắc Floor | JS khởi tạo giảm `997.73 kB` → `241.61 kB` (**-75,8%**); `pytest` 36/36 (`94.29%` branch cov), `lake build` 0 `sorry`, `sloplint.mjs` 0 FAIL |
| **24/12/2026** | Đồng bộ profiling 30 lượt, `mutmut` trên `edmonds_karp.py`, tài liệu `README`/core/phân công, pipeline tải dữ liệu thật Toronto & ITC 2007 | VJU 12k/450: **`35.878 ms`** median (`all_feasible: true`), Numba CSR nhanh hơn **`20.96×`**; `mutmut` `edmonds_karp.py` 281+8/344 (`84.0%`); chạy 25/25 bộ thật |
| **25/12/2026** | Ép cứng `AFTER`/`COINCIDENCE` + rebalance phòng (`N2` **12/12**), scaled-cooling SA (`N1` **13/13**), dọn file cũ, nâng cấp upload Toronto/ITC/CSV lớn & làm mượt ký hiệu toán `STIX Two Text` | `N1`: **13/13** (`<= 15%` $\Pi_{\text{best}}$); `N2`: **12/12** (`0` vi phạm cứng, đủ phòng); `pytest` **39/39** (`91.27%` branch cov); build & lint `0` lỗi; kiểm thử trực quan Playwright `1440×900` & `390×844` |

---

### 2.1. Ngày `16/12/2026` — Khởi tạo toàn bộ nền tảng lõi, Lean 4, Backend/Frontend & Studio Glass

1. **Thiết lập hạ tầng & quy tắc học thuật (Phase 1–5):** Khởi tạo monorepo 3 lớp (`core/` ← `backend/` ← `frontend/`), `.antigravity/rules.md`, `AGENTS.md`, cấu hình CI/pre-commit (`ruff`, `mypy`, `pytest`, `bandit`, `gitleaks`), khung `lean/` và `docker-compose.yml`.
2. **Sprint 1 — Mô hình dữ liệu, parser & UI mẫu:** Hoàn thiện `core/models/` (`domain.py`, `graph.py`, `solution.py`), `core/parsers/` (`toronto.py`, `itc2007.py`, `tabular.py`), `benchmarks/generator.py`, `docs/DATASETS.md`, `backend/app/schemas.py` và bộ unit test đầu tiên (`11` test pass, `94.47%` branch coverage).
3. **Sprint 2 — Tô màu, Chuỗi Kempe + SA, ILP, Column Generation & Lean 4:** Cài đặt `Welsh–Powell`, `DSATUR`, `Bron–Kerbosch`, `Branch & Bound`, `Kempe + SA`, `ILP` và `Column Generation`; hoàn thiện chứng minh `kempe_swap_preserves_proper` tại `lean/ExamSched/Kempe.lean` (`0 sorry`); kiểm chứng oracle trên 50 đồ thị (`19` test pass, `93.22%` branch coverage).
4. **Sprint 3 — Luồng cực đại, ghép cặp, tiền xử lý ràng buộc & kiểm thử 4 tầng:** Cài đặt `core/network_flow/edmonds_karp.py` (kèm trích xuất Min-Cut), `core/matching/` (`hopcroft_karp.py`, `circulation.py`), `core/constraints/preprocessor.py` (F2/F6/ITC), `core/metaheuristic/mpp.py`; oracle 100 đồ thị, kiểm thử thuộc tính `Hypothesis`, và `mutmut` trên `core/coloring/greedy.py` (90/101 killed+timeout).
5. **Sprint 4 — Tăng tốc Numba CSR, Lovász Theta & FastAPI:** Cài đặt `core/fast_ext/csr_sa.py`, `core/exact/lovasz_theta.py`, `backend/app/services/run_store.py`, các router FastAPI (`upload`, `schedule`, `rooms`, `invigilators`, `lookup`), xuất Excel/PDF (`backend/reporting/`) và script `benchmarks/profile_and_compare.py` (`35` test pass, `94.41%` branch coverage).
6. **Sprint 5 — React UI, bộ script N1–N4 & Docker/CI:** Kết nối frontend với API, thêm `benchmarks/download_datasets.py`, `benchmarks/run_n1_n4.py`, `benchmarks/run_all_experiments.sh`, `nginx.conf`, Dockerfile và xóa toàn bộ cảnh báo `bandit` (`36` test pass).
7. **Chuyển đổi runtime tích hợp & thiết kế giao diện:** Di trú sang runtime thống nhất Node.js/Express + Vite (`server.ts`, `server/*.ts`) trên cổng `3000`, trải qua các bước tinh chỉnh giao diện (*Warm Academic* → *Obsidian-Emerald* → **Studio Glass** 5 chế độ ánh sáng + thanh trượt độ sáng `10%–100%` + tra cứu theo vai trò).

---

### 2.2. Ngày `19/12/2026` — Phân quyền, Phòng thi 3D (Three.js), Sơ đồ luồng & Sửa lỗi P1/P2

- **Xác thực & phân quyền máy chủ (bản đầu):** Triển khai OTP băm SHA-256 (hạn 5 phút, tối đa 5 lần thử, chờ gửi lại 60 giây), Bearer token lưu trong bộ nhớ và bảo vệ các API thay đổi dữ liệu / xuất file tổng / đồ thị tròn `/graph`. *(Lưu ý: đến `25/12/2026`, module đã chuyển sang `server/teacherAuth.ts` + `TeacherAuthModal.tsx`, và các file cũ `server/adminAuth.ts`, `AdminOtpModal.tsx` đã được gỡ bỏ.)*
- **Sơ đồ phòng thi 3D (`Classroom3DView.tsx`):** Dựng lớp học 3D tương tác xoay 360° bằng Three.js đồng bộ theo 5 chế độ ánh sáng Studio Glass, 4 góc nhìn nhanh, render theo yêu cầu và dự phòng 2D khi thiết bị thiếu WebGL.
- **Tinh gọn sơ đồ trùng lịch (`FlowDiagramBoard.tsx`):** Ẩn đồ thị tròn khỏi chế độ công khai, chuyển sang lưới hộp responsive 2 cột kèm bộ lọc *Tất cả* / *Chỉ hiện cặp bị trùng* và các thanh tiến độ sức chứa phòng.
- **Sửa lỗi P1/P2:** Thêm cảnh báo `exceeded_max_slots` / `warning_message`, đổi nhãn ngày `(Hôm nay)` → `(Ngày đầu)`, bỏ mã giả `SBD-001` khi thiếu dữ liệu, sửa tràn chữ ô chọn/ô số và gộp thanh chọn vai trò.
- **Tài liệu:** Viết bản đầu tiên của `docs/PROJECT_REPORT.md`.

---

### 2.3. Ngày `23/12/2026` — Cắt giảm bundle & Rà soát thiết kế (`shrink-anything` + UI Trio)

- Cài đặt bộ quy chuẩn nội bộ `shrink-anything`, `hallmark`, `taste-skill`, `impeccable` và cập nhật `AGENTS.md`, `.antigravity/rules.md`, `setting_env/DESIGN.md`.
- **Tối ưu bundle frontend:** Lazy-load `Classroom3DView` và hộp thoại xác thực cùng cấu hình Rollup `manualChunks`, giảm kích thước JS tải ban đầu từ **`997.73 kB`** xuống **`241.61 kB`** (**-75,8%**).
- **Dọn mã & tuân thủ UI Floor:** Sửa null narrowing, loại bỏ export thừa (`UserRoleMode`), bỏ `transition-all` / animation `width`/`height` / dấu giữa dòng thừa / CSS literal ngoài biến gốc và bật `overflow-x: clip`.
- **Kiểm tra ghi nhận:** `pytest` (`36` pass, `94.29%` branch coverage), `mypy --strict`, `ruff`, `bandit` (`0` lỗi), `lake build` (`0 sorry`), `sloplint.mjs` (`0 FAIL` trên `index.css`).

---

### 2.4. Ngày `24/12/2026` — Profiling chuẩn R8, Mutation Testing & Pipeline Dữ liệu thật (25 bộ)

- **Đồng bộ `benchmarks/results/profiling_report.json` (30 lượt chạy):**
  - Phần cứng ghi nhận: `Windows 11`, `Intel64 Family 6 Model 183 Stepping 1` (`24` luồng CPU), `Python 3.12.16`.
  - Bộ kiểm tra ứng suất `rand_2419e_30032s_seed42` (`2.419` môn, `30.032` SV, `174.904` cạnh): Python thuần **`6.972,095 ms`** median (IQR `3.933,797 ms`) → Numba CSR **`332,581 ms`** median (IQR `155,609 ms`), tăng tốc **`20,96×`**.
  - Phân phòng quy mô lớn VJU (`12.000` SV / `450` môn): **`35,878 ms`** median (IQR `5,329 ms`), `all_feasible: true` (dưới ngưỡng `5s` của `N4`).
- **Mutation Testing:** Chạy `mutmut` trên `core/network_flow/edmonds_karp.py` và củng cố `tests/unit/test_flow_matching.py` (`267+7` → **`281+8`** killed+timeout / `344`, **`84,0%`**). *(Ghi nhận `sloplint.mjs` bị thiếu sau commit `83ae4df` xóa 5 thư mục `.agent/skills/*`.)*
- **Cập nhật tài liệu & chạy local:** Viết lại `README.md`, thêm `docs/CORE_ALGORITHMS.md`, `docs/TEAM_ASSIGNMENT.md`, chỉnh hướng dẫn chạy cục bộ Windows (`npm run dev` tại cổng `3000`).
- **Pipeline tải & kiểm thử 25 bộ chuẩn quốc tế:**
  - Tải chính thức **Toronto vI/vII/vIIc** (University of Nottingham, đối chiếu CRC-32 khi giải nén PKZIP method 6) và **ITC 2007 Track 1** (`set1..12.exam` từ `davidvanbulck/ITC-2007-CETT`).
  - Bắt & sửa 2 đặc thù dữ liệu thật trong `core/parsers/itc2007.py` và `server/parsers.ts`: chuẩn hóa `EXAM_COINCIDENCE` → `COINCIDENCE` và hỗ trợ `allow_zero_duration=True` (`set6.exam` dòng 95).
  - Thêm `benchmarks/run_pipeline.py`, `benchmarks/build_app_samples.py`, `tests/unit/test_real_benchmarks.py`, `reports/toronto_itc2007_report.md` và 2 bộ mẫu kiểm định trực tiếp trên app (`data/app_samples/toronto_hec92/`, `data/app_samples/itc2007_set9/`).
  - Lượt chạy nhanh ban đầu (`15k` vòng SA) đạt `0` vi phạm cứng trên 13/13 bộ Toronto (`3/13` bộ `<= 15%`) và phát hiện thiếu bước ép `AFTER`/`COINCIDENCE` trong lúc tô màu ITC 2007.

---

### 2.5. Ngày `25/12/2026` — Đạt N1 (13/13), N2 (12/12), Tải file Toronto/ITC trên App & Chuẩn hóa Hiển thị Toán

1. **Ràng buộc cứng ITC 2007 & Cân bằng tải phòng (`N2` — 12/12 ĐẠT):**
   - Bổ sung rút gọn siêu đỉnh `_contract_coincidence` (Union-Find) và thứ tự tô-pô DAG `AFTER` trong `core/coloring/greedy.py::dsatur` và kernel Numba `core/fast_ext/csr_sa.py`.
   - Nâng cấp `rebalance_slots_for_rooms()` trong `core/constraints/preprocessor.py` (moves + pairwise swaps + Kempe-chain có `COINCIDENCE` + multi-start theo seed).
   - Kết quả trong `reports/toronto_itc2007_report.md` & `benchmarks/results/experiments_summary.json`: **12/12** bộ ITC 2007 đạt `0` vi phạm cứng và `RoomsFeasible: true` (vượt mục tiêu `>= 8/12`). `pytest` đạt **39/39 pass** (`91.27%` branch coverage).
2. **Scaled-cooling SA+Kempe (`N1` — 13/13 ĐẠT):**
   - Áp dụng lịch làm nguội tỷ lệ `cr = (tmin/t0)^(1/iters)` (`t0=1.5`, `tmin=1e-4`), đạt **13/13** bộ Toronto Version I có `SA Best Π <= 15%` so với $\Pi_{\text{best}}$ tham chiếu và `0` vi phạm cứng (`pur-s-93`: `5.04`, `car-s-91`: `5.10`, `car-f-92`: `4.20`, `tre-s-92`: `8.25`, `uta-s-92`: `3.58`, `ear-f-83`: `33.57`, ...).
   - Đồng bộ toàn bộ 13 dòng nâng cao vào `benchmarks/results/experiments_summary.json`, đồng thời vẫn bảo toàn baseline nhanh 15k ở khóa `n1_toronto_fast_baseline`.
3. **Dọn mã thừa & bảo trì kiến trúc:**
   - Gỡ bỏ `frontend/src/components/AdminOtpModal.tsx` (không còn nơi gọi sau khi chuyển sang `TeacherAuthModal.tsx` + `server/teacherAuth.ts`).
   - Tách **lazy import** `openpyxl` bên trong `parse_excel_workbook()` tại `core/parsers/tabular.py` để các bộ parse thuần Python (`toronto.py`, `itc2007.py`) chạy độc lập 100% không cần thư viện ngoài.
   - Bổ sung `student_flows_total` / `student_conflicts_total` (`14/273 cặp hiển thị · 0 trùng ca`), bỏ gọi lặp API khi chuyển tab (`flow-diagrams`, `teacher/proofs`) và sửa lỗi lệch số lượng nghẽn phòng Min-Cut (bỏ cắt `.slice(0, 10)`).
4. **Hỗ trợ nhập trực tiếp Toronto / ITC 2007 / JSON / CSV lớn trên App:**
   - Nâng cấp `server/parsers.ts`, `server.ts` và `TeacherAllocationStudio.tsx`: kéo-thả nhiều tệp (`.xlsx,.xls,.csv,.crs,.stu,.exam,.json,.txt`), tự động nhận diện định dạng, tự ghép/đảo ngược cặp `.stu` + `.crs` theo nội dung, tự sinh phòng mặc định nếu tệp Toronto không có danh sách phòng, tùy chọn thêm phòng dự phòng cho ITC 2007/JSON và nâng giới hạn dòng CSV từ `5.001` → `50.001`.
   - Kiểm chứng thực tế trên app: cặp đảo `hec-s-92.stu` + `.crs` (81 môn, 5 phòng mặc định, 4.119 lượt xếp) và `set9.exam` + phòng dự phòng (169 môn, 8 phòng, 2.532 lượt xếp, đủ `100%`).
5. **Đơn giản hóa bảng Kiểm chứng chất lượng lịch thi & Ký hiệu toán (`ScheduleMatrix.tsx`):**
   - Nạp phông toán chuyên dụng **`STIX Two Text`** trong `frontend/index.html` & biến `--font-math` / `.math-expr` trong `frontend/src/index.css` để không còn vỡ nét các ký hiệu `ω`, `χ`, `Π`, `δ`, `∑`, `≤`, `−`, `×`.
   - Thay chuỗi thô `chi_f`/`w_uv`/`N_S`/`2^` bằng phân số `1 / Nₛ` và chỉ số trên/dưới chuẩn; thêm giải nghĩa tiếng Việt đi trước, bảng quy đổi điểm phạt Toronto 6 mức (`1 ca: 16đ → 6+ ca: 0đ`), gắn số thực tế ngay dưới `ω(G)` và `UB`.
   - Đồng bộ công thức hiển thị chênh lệch về **`(UB − LB) ÷ UB`** cho khớp với backend (`server/metaheuristic.ts` và `core/metaheuristic/simulated_annealing.py`).
   - Đã biên dịch (`compile_applet`), kiểm tra kiểu (`lint_applet`, `0` lỗi) và kiểm tra trực quan trong Chromium (`playwright-cli`) trên cả mẫu 24 môn (`UB = LB = 21`, `0.0%`), mẫu 450 môn (`UB = 30`, `LB = 25`, `16.7%`, giảm phạt `34.7%`) và màn hình di động `390×844` (`0` lỗi/cảnh báo console, không tràn ngang).

---

## 3. Tổng hợp kết quả nghiệm thu hiện tại (`M1`–`M7`, `N1`–`N4`)

| Tiêu chí | Trạng thái | Căn cứ xác minh thực tế |
|---|---|---|
| **R1** (Lõi tự cài đặt 100%) | Đạt | `core/` thuần Python (lazy-import `openpyxl` ở tầng parse Excel); thư viện ngoài chỉ ở `core/exact/` & `tests/oracle/` |
| **M6** (Lean 4 Kempe-chain) | Đạt | `lean/ExamSched/Kempe.lean` hiện diện; nhật ký ghi nhận `lake build` đạt `0 sorry` |
| **N1** (13 bộ Toronto `<= 15%`) | **13/13 Đạt** | `reports/toronto_itc2007_report.md` (*Bổ sung 2*) & `benchmarks/results/experiments_summary.json` |
| **N2** (12 bộ ITC 2007 Track 1) | **12/12 Đạt** | `0` vi phạm cứng và đủ phòng trên cả 12 bộ (mục tiêu `>= 8/12`) |
| **N3** (Đối chứng Solver `600s`) | **Thiếu file trong container** | `docs/AI_USAGE_LOG.md` (25/12) và `README.md` có ghi nhận `gap = 0.0`, nhưng **`data/results/comparison/n3_solver_comparison.json` không có trong môi trường này** — cần bổ sung file từ máy cục bộ trước khi trích bảng chi tiết vào báo cáo cuối |
| **N4** (Quy mô trường `12k/450`, `<5s`) | Đạt (dữ liệu tổng hợp) | `benchmarks/results/profiling_report.json`: **`35,878 ms`** median (`all_feasible: true`). Chưa kèm dữ liệu thực tế ẩn danh của trường trong container |

---

## 4. Điểm còn thiếu / cần xử lý trước khi viết báo cáo học phần chính thức

1. **Đồng bộ lịch sử GitHub thật (nếu cần trích dẫn commit/PR):** Container hiện không có `.git`; cần xuất `git log --all --date=short --stat` từ máy cục bộ hoặc repo GitHub nếu báo cáo cần bảng commit/PR từng thành viên (`R9`).
2. **Đính kèm tệp đối chứng `n3_solver_comparison.json`:** Cần lấy lại từ máy đã chạy OR-Tools/HiGHS `600s` (hoặc chạy lại cục bộ) để đảm bảo số liệu bảng `N3` trong báo cáo học phần hoàn toàn truy vết được (`R4`).
3. **Thống nhất công thức `gap` (`M4`):** Trong mã nguồn `core/metaheuristic/simulated_annealing.py`, `core/exact/ilp_coloring.py` và `server/metaheuristic.ts` đang dùng mẫu số `UB` (`(UB - LB) / UB`), khác với quy ước ghi trong đề bài (`(UB - LB) / |LB|`). Giao diện đã hiển thị đúng công thức thực tế `(UB − LB) ÷ UB`; cần thống nhất một quy ước duy nhất khi viết báo cáo toán học (nếu đổi sang `|LB|` cần sửa kèm test).
4. **Thông tin hành chính & minh họa:** Cần tên + MSSV nhóm (3–4 thành viên), tên giảng viên hướng dẫn, và ảnh chụp màn hình mới nhất (nếu đưa thêm giao diện bảng toán `STIX Two Text` và luồng tải Toronto/ITC vào báo cáo).
5. **Điểm nhỏ UI/UX còn tồn đọng:** Trên màn hình điện thoại rất hẹp (`390px`), nút điều hướng trên header có hiện tượng cắt chữ nhẹ (`Tự p`); `GuideDrawer.tsx` vẫn nên tách nội dung theo vai trò người xem; lưu trữ `runStore` trên Node runtime hiện nằm trong RAM (khởi động lại sẽ về dữ liệu mẫu).
