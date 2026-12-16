## Summary
<!-- Describe what this PR changes and why -->

## ExamSched Compliance Checklist (R1–R9 & M6)
- [ ] **R1:** Zero `NetworkX`/`OR-Tools`/`HiGHS`/`PuLP` calls inside `core/` (except `core/exact/`).
- [ ] **R2:** No reverse imports from `backend/` or `frontend/` into `core/`.
- [ ] **R3:** `pytest` passes with $\ge 85\%$ branch coverage on `core/`.
- [ ] **R4 & R5:** Fixed `random seed`; no raw student/lecturer PII or secrets committed.
- [ ] **R8 & R9:** `ruff`, `mypy --strict`, `tsc --noEmit`, `vite build` pass.
- [ ] **M6:** `lake build` passes with `0 sorry` (if `lean/` was modified).
- [ ] **1.8:** Major AI-assisted changes logged in `docs/AI_USAGE_LOG.md`.
