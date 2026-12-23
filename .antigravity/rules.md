# ExamSched (Đề tài 20) — Mandatory System Rules

> **Scope:** Applies to every session, subagent, and contributor working on `ExamSched — Hệ thống Lập lịch thi và Phân phòng thi (Toán rời rạc VJU-VNU)`. Violations block PR merge.

## R1 — 100% Self-Implemented Core Algorithms
- **FORBIDDEN in `core/` (except `core/exact/`):** Calling `NetworkX`, `SymPy`, `PySAT`, `OR-Tools`, `PuLP`, `HiGHS`, `scikit-learn`, or any external graph/optimization/matching solver in place of self-implemented algorithms.
- External solvers (`NetworkX`, `OR-Tools`, `HiGHS`) are **strictly restricted** to `core/exact/` (reference/oracle solvers) and `tests/oracle/` (differential verification).

## R2 — Strict 3-Layer Monorepo Architecture
- Strict separation: `core/` (pure algorithmic engine) $\leftarrow$ `backend/` (FastAPI, services, reporting) $\leftarrow$ `frontend/` (Vite + React + TypeScript).
- **Zero reverse imports:** `core/` MUST NEVER import from `backend/` or `frontend/`. `lean/` holds formal Lean 4 proofs.

## R3 — 4-Tier Testing Standard
1. **Unit tests (`tests/unit/`):** Branch coverage $\ge 85\%$ on `core/` (`pytest --cov=core --cov-branch --cov-fail-under=85`).
2. **Oracle tests (`tests/oracle/`):** Differential testing against brute-force / `NetworkX` / `OR-Tools` with **zero error** on small/medium instances.
3. **Property-based tests (`tests/property/`):** Using `Hypothesis` for all mathematical invariants (valid coloring, Kempe-chain involution & validity, flow conservation, max-flow = min-cut, bipartite matching optimality).
4. **Mutation tests:** Run `mutmut` on at least 1 core module to verify test suite fault detection.

## R4 — Full Reproducibility
- Fix `random seed` for every synthetic dataset generator and randomized metaheuristic (SA, Tabu Search).
- Maintain `README.md`, pinned dependency versions (`pyproject.toml`, `package.json`), `Dockerfile` + `docker-compose.yml`, and `benchmarks/run_all_experiments.sh`.

## R5 — Data Privacy & Provenance
- Document data source, license, and access date for all external datasets (Toronto, ITC 2007, VJU).
- Strictly anonymize all real student/lecturer PII before any commit or log. Never commit raw un-anonymized data or secrets.

## R6 & R7 — Robustness, Explainability & One-Command Run
- Gracefully handle malformed input files without crashing (typed validation errors at trust boundaries).
- Expose step-by-step computation traces, optimality certificates ($LB, UB, \text{gap}$), conflict graph $G=(M,E)$, and Edmonds-Karp Min-Cut bottlenecks in UI/reports.
- Entire system must run via one command (`docker compose up --build` or documented CLI).

## R8 — Performance & Profiling
- Benchmark with 30 repeated runs; report **median** and **IQR** alongside machine specs.
- Profile hot paths with `cProfile` / `py-spy`; optimize via CSR sparse arrays / Numba / C++ (`core/fast_ext/`) with before/after measurements. Target: real-world room allocation $< 5$ seconds.

## R9 — Git & CI/CD Governance
- CI/CD automatically enforces `pytest` ($\ge 85\%$ branch cov), `mypy --strict`, `ruff`, `tsc --noEmit`, `vite build`, and `lake build`.
- **No direct pushes to `main`:** All changes must go through a Pull Request with $\ge 1$ reviewer approval and green CI + security checks.

## M1–M7 — Mathematical Rigor & Lean 4 Formal Verification
- **M1:** Complete formal notation for $G=(M,E)$, time slots, room capacities, and penalties.
- **M2:** Correctness proofs for constructive coloring, Kempe-chain swaps, Edmonds-Karp Min-Cut, and Hopcroft-Karp matching.
- **M3:** Time/space complexity analysis and NP-hardness reductions.
- **M4:** Always report Lower Bound ($LB$), Upper Bound ($UB$), and optimality $\text{gap} = (UB - LB)/UB$.
- **M5:** Explicitly classify every result into 3 conclusion tiers: `Exact`, `Certified Heuristic`, or `Empirical`.
- **M6:** Formalize and prove Kempe-chain validity/color-preservation in **Lean 4** (`lean/`), compiling cleanly via `lake build` with **zero `sorry`**.
- **M7:** Compute and verify the lower-bound chain $\omega(G) \le \chi_f(G) \le \chi(G)$ via clique bounds and Column Generation.

## F1–F6, T1–T6 & N1–N4 — Functional, Algorithmic & Acceptance Targets
- **F1–F6:** Full timetabling & room allocation pipeline, including special-needs exam constraints (**F6**).
- **T1–T6:** All 6 algorithm clusters: Conflict Graph & Parsers, Welsh-Powell/DSATUR, Kempe Chain + SA/Tabu ($\Delta\Pi$), Edmonds-Karp (Min-Cut), Hopcroft-Karp, and Clique/Column Generation/ILP exact oracle.
- **N1–N4:** 13 Toronto benchmark instances within $\le 15\%$ of best-known; 12 ITC 2007 instances achieving $\ge 8/12$ competitive/feasible targets; 600s exact solver comparison.

## Section 1.8 — AI Academic Integrity
- Automatically log every major code-generation or formal-proof session to `docs/AI_USAGE_LOG.md` (date, scope, prompt summary, human verification/edits) for the final report appendix.

## R10 — Code Leanliness & Optimization Gate (`shrink-anything`)
- Before shipping major milestones, audit dead code, unused imports/dependencies, duplicated logic (especially parity between `server/` and `backend/`), and bundle size using `.agent/skills/shrink-anything/SKILL.md`.
- Every cut must pass the full verification suite (`pytest` $\ge 85\%$ branch cov, `mypy --strict`, `ruff`, `tsc --noEmit`, `vite build`). Never delete/weaken tests to pass a cut.

## R11 — Frontend Craft & Anti-Slop Gate (`hallmark` + `taste-skill` + `impeccable`)
- All UI work follows `.agent/skills/hallmark/SKILL.md`, `.agent/skills/taste-skill/SKILL.md`, and `.agent/skills/impeccable/SKILL.md` (Mode: **Operate** for workspaces/dashboards, **Read** for docs/guides).
- Enforce token-only colours/fonts at `:root`, `overflow-x: clip`, no `transition: all`, instant `:focus-visible`, `prefers-reduced-motion: reduce`, no eyebrows / tracked uppercase labels / middle-dot meta strings / emoji-as-icons / nested cards / decorative status dots, plain Vietnamese copy, and live desktop + mobile verification.
