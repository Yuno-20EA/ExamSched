# ExamSched — Idle Task Queue (`TODO.md`)

- [ ] Run `pytest --cov=core --cov-branch` and summarize uncovered branches in `docs/COVERAGE_NOTES.md`
- [ ] Run `ruff check core backend tests` and `mypy --strict core backend`
- [ ] Verify Lean 4 proofs (`cd lean && lake build`) contain zero `sorry`
- [ ] Run `bandit -r core backend` and `pip-audit` for security regression checks
- [ ] Update `docs/AI_USAGE_LOG.md` with latest automated verification metrics
