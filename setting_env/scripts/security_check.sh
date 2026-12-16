#!/usr/bin/env bash
set -euo pipefail

echo "=== [1/5] Ruff lint ==="
.venv/Scripts/python -m ruff check core backend tests || ruff check core backend tests

echo "=== [2/5] Mypy strict ==="
.venv/Scripts/python -m mypy --strict core backend || mypy --strict core backend

echo "=== [3/5] Bandit SAST ==="
.venv/Scripts/python -m bandit -c pyproject.toml -r core backend || bandit -c pyproject.toml -r core backend

echo "=== [4/5] pip-audit CVE scan ==="
.venv/Scripts/python -m pip_audit || pip-audit

echo "=== [5/5] Secret & PII scan ==="
if command -v gitleaks >/dev/null 2>&1; then
  gitleaks detect --source . --no-git
else
  echo "gitleaks not in PATH; running detect-secrets scan"
  .venv/Scripts/python -m detect_secrets scan --all-files || detect-secrets scan --all-files
fi

echo "All local security checks passed."
