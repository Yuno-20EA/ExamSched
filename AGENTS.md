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

## Part 3: Security & Architecture Status
- **Admin Role Protection (`admin`):** Implemented on `server.ts` + `server/adminAuth.ts` + `AdminOtpModal.tsx`. Admin UI is hidden from public view (unlocked via 5× logo click or typing `examadmin` outside inputs) and requires a real 6-digit OTP sent to `ADMIN_EMAIL` (Gmail OAuth `gmail.send` or server-side SMTP fallback). Mutating routes and master exports enforce in-memory `Authorization: Bearer` tokens.
- **Parallel Backend Note:** `server.ts` serves the live AI Studio preview runtime; keep API contracts aligned with `backend/` (Python FastAPI) for final academic submission (R1/R2).
- **Local-Only Pending Benchmarks:** On a machine with network + Python/Docker, run `EXAMSCHED_DOWNLOAD=1 bash benchmarks/run_all_experiments.sh`, `python -m benchmarks.profile_and_compare` (sync `profiling_report.json`), `mutmut` on `edmonds_karp.py`, and `docker compose up --build`.

---

## Part 4: Installed Optimization & Frontend Design Skills (`.agent/skills/`)
- **`shrink-anything` (`.agent/skills/shrink-anything/SKILL.md`):** Use for code evaluation, dead-code/unused-dependency/duplicate cleanup, and bundle shrinking. Every cut MUST be verified against the full test & build suite (`pytest`, `mypy --strict`, `ruff`, `npm run build`). Never skip/edit tests to pass a cut; never remove `core/exact/` or public API routes without proof they are unreachable.
- **UI/UX Redesign Trio (Mode: `Operate` for dashboards/admin/tools, `Read` for docs/guides):**
  - **`hallmark` (`.agent/skills/hallmark/SKILL.md`):** Enforces the 16 non-waivable Floor rules (all colours/fonts via `:root` tokens; no `transition: all` or animating `width`/`height`/`top`/`left`; `overflow-x: clip`; `:focus-visible` instant; `prefers-reduced-motion: reduce`; no invented metrics; no eyebrows / tracked uppercase labels / middle dots / arrows glued to text / decorative status dots / nested cards / emoji icons; capped centred container; run `sloplint.mjs --render`).
  - **`taste-skill` (`.agent/skills/taste-skill/SKILL.md`):** Dashboard starts inside the task, pairs answers with evidence, reconciles totals after filtering, plain Vietnamese copy, zero card trios / badges / glow / decorative rules, single-color icons, responsive mobile + desktop browser check (`look.mjs`).
  - **`impeccable` (`.agent/skills/impeccable/SKILL.md`):** Full lifecycle commands (`critique`, `audit`, `polish`, `distill`, `harden`, `typeset`, `layout`, `optimize`, `adapt`, `document`). Always read `reference/craft-floor.md` before any UI edit and verify rendered pages at shipped sizes.



