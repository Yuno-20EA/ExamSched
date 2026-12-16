# ExamSched (Đề tài 20 — VJU-VNU)

Hệ thống Lập lịch thi và Phân phòng thi (**Exam Timetabling & Room Allocation System**) với lõi thuật toán tự cài đặt 100%, kiểm chứng đối chứng Oracle/Exact, chứng minh hình thức Lean 4 và giao diện phân tích đồ thị xung đột.

## Architecture (3-Layer Monorepo)
- `core/`: 100% self-implemented graph coloring, Kempe-chain + SA/Tabu, Edmonds-Karp Min-Cut, Hopcroft-Karp matching, special-needs constraints (`F6`), CSR/Numba/C++ acceleration (`fast_ext/`), and exact reference (`exact/`).
- `backend/`: FastAPI routers, services, and PDF/Excel reporting (`ReportLab`, `OpenPyXL`).
- `frontend/`: Vite + React + TypeScript (`strict: true`) + TailwindCSS (`DESIGN.md` tokens).
- `lean/`: Lean 4 formal proofs for Kempe-chain invariants (`0 sorry`).
- `tests/`: Unit ($\ge 85\%$ branch coverage), Oracle (`NetworkX`/`OR-Tools`), Property (`Hypothesis`), and Mutation (`mutmut`).

## Quick Start (One Command)
```bash
docker compose up --build
```

## Local Development & Verification
```powershell
.venv\Scripts\python -m pytest
.venv\Scripts\python -m ruff check core backend tests
.venv\Scripts\python -m mypy --strict core backend
.venv\Scripts\python -m bandit -c pyproject.toml -r core backend
```
