# ExamSched (Đề tài 20 — VJU-VNU)

Hệ thống Lập lịch thi, Phân phòng thi và Phân công Giám thị (**Exam Timetabling, Room Allocation & Invigilator Scheduling**) với lõi thuật toán tự cài đặt 100%, kiểm chứng Oracle/Exact, chứng minh hình thức Lean 4 (0 `sorry`), và giao diện phân tích đồ thị xung đột + Min-Cut.

## Kiến trúc 3 tầng (R2)
- `core/`: Thuật toán tự cài đặt 100% (`coloring/`, `metaheuristic/`, `network_flow/`, `matching/`, `constraints/`, `parsers/`, `fast_ext/` Numba+CSR, và `exact/` đối chứng ILP/Column Gen/Lovász Theta).
- `backend/`: FastAPI REST API (`upload`, `schedule`, `rooms`, `invigilators`, `lookup`, `reschedule-mpp`) và xuất báo cáo hành chính `.xlsx` (`OpenPyXL`) / `.pdf` (`ReportLab`).
- `frontend/`: React + TypeScript (`strict: true`) + TailwindCSS (`DESIGN.md`).
- `lean/`: Chứng minh hình thức Lean 4 định lý hoán đổi chuỗi Kempe (`0 sorry`).
- `tests/`: Unit ($\ge 85\%$ branch coverage trên `core/`), Oracle (`NetworkX`/`OR-Tools`), Property (`Hypothesis`), Mutation (`mutmut`).
- `benchmarks/`: Bộ sinh dữ liệu cố định `seed=42`, tải 25 bộ chuẩn Toronto/ITC 2007, profiling R8 và chạy thực nghiệm N1–N4.

## Khởi chạy bằng 1 lệnh (Docker — R4, R7)
```bash
docker compose up --build
```
- Frontend Dashboard: `http://localhost:5173`
- Backend API Docs: `http://localhost:8000/docs`

## Chạy cục bộ (Local Dev)
```powershell
# Terminal 1: Backend API
.venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --port 8000

# Terminal 2: Frontend UI
cd frontend
npm run dev
```

## Kiểm thử & Xác minh chất lượng (R3, R9, M6)
```powershell
.venv\Scripts\python.exe -m pytest
.venv\Scripts\python.exe -m ruff check core backend tests benchmarks
.venv\Scripts\python.exe -m mypy --strict core backend
.venv\Scripts\python.exe -m bandit -c pyproject.toml -r core backend
cd frontend; npm run build
cd ..\lean; lake build
```

## Tái lập thực nghiệm N1–N4 & Profiling (R4, R8)
```bash
EXAMSCHED_DOWNLOAD=1 bash benchmarks/run_all_experiments.sh
```
Hoặc chạy nhanh không tải mạng (kiểm thử N3/N4):
```powershell
.venv\Scripts\python.exe -m benchmarks.run_n1_n4 --quick
```
