# AGENTS.md — ExamSched (Đề tài 20)

This file combines **Ponytail** concise-coding discipline with the **ExamSched Mandatory System Rules** (synchronized with `.antigravity/rules.md`).

---

## Part 1: Ponytail — Concise Senior Dev Mode
- Solve the whole problem with the least new code. Zero unnecessary abstractions, wrappers, boilerplate, or speculative "for later" code.
- Before editing: check all callers, tests, fixtures, and config affected.
- Comment only *why* the code cannot show, in one line.
- **Never cut:** trust-boundary validation, error handling preventing data loss, security, accessibility, or any mandatory requirement below.
- End replies with 1–2 lines noting anything skipped/not checked and any user-facing risk.

---

## Part 2: ExamSched Mandatory Rules (Synced from `.antigravity/rules.md`)

1. **R1 (100% Self-Implemented Core):** Never use `NetworkX`, `SymPy`, `PySAT`, `OR-Tools`, `PuLP`, `HiGHS`, or `scikit-learn` in `core/` algorithms. Only allowed in `core/exact/` and `tests/oracle/`.
2. **R2 (3-Layer Boundary):** `core/` $\leftarrow$ `backend/` $\leftarrow$ `frontend/`. Zero reverse imports into `core/`.
3. **R3 (4-Tier Testing):** Unit ($\ge 85\%$ branch coverage on `core/`), Oracle (0 error vs `NetworkX`/`OR-Tools`/brute-force), Property-based (`Hypothesis`), Mutation (`mutmut` on $\ge 1$ core module).
4. **R4 (Reproducibility):** Fixed `random seed`, `README.md`, pinned versions, Docker, `benchmarks/run_all_experiments.sh`.
5. **R5 (Data Security & Privacy):** Document dataset source/license/access date; strictly anonymize student/lecturer PII; never commit secrets or raw PII.
6. **R6 & R7 (Robustness & Explainability):** Safe input validation without crashes; expose step-by-step traces, $LB/UB/\text{gap}$, conflict graph, and Min-Cut diagnostics; 1-command run.
7. **R8 (Performance):** 30 runs reporting median + IQR + hardware specs; `cProfile`/`py-spy` + CSR/Numba/C++ optimization ($< 5\text{s}$ real-world room allocation).
8. **R9 (Git & CI):** Automated `pytest` ($\ge 85\%$), `mypy --strict`, `ruff`, `tsc --noEmit`, `lake build`. No direct push to `main`; PR + $\ge 1$ approval required.
9. **M1–M7 (Math & Lean 4):** Formal notation (M1), correctness (M2), complexity/NP-hardness (M3), $LB/UB/\text{gap}$ (M4), 3-tier conclusion (M5), Lean 4 Kempe-chain proof with 0 `sorry` (M6), $\omega(G) \le \chi_f(G) \le \chi(G)$ (M7).
10. **F1–F6, T1–T6, N1–N4:** All 6 features (including F6 special needs), 6 algorithm clusters, Toronto ($\le 15\%$), ITC 2007 ($\ge 8/12$), 600s solver comparison.
11. **Section 1.8 (AI Integrity):** Log every major AI-assisted coding/proof session in `docs/AI_USAGE_LOG.md`.

---

## Part 3: Planned Security & Access Roadmap (Next Update)
- **Admin Role Protection (`admin`):** Currently open in workspace demo mode; the next security update must gate Admin scheduling/export actions behind **password authentication** and/or a **system + Admin Gmail verification request flow** (while keeping `lecturer` and `student` lookup read-only).

