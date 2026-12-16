# ExamSched — One-Command Local Environment Setup (Windows PowerShell)
$ErrorActionPreference = 'Stop'

Write-Host "[1/4] Creating Python 3.12 virtual environment..."
uv venv --python 3.12 .venv
.venv\Scripts\python.exe -m ensurepip --upgrade
.venv\Scripts\python.exe -m pip install --prefer-binary -e ".[dev]" graphifyy

Write-Host "[2/4] Installing Frontend dependencies..."
Push-Location frontend
npm install
Pop-Location

Write-Host "[3/4] Installing pre-commit hooks & building knowledge graph..."
.venv\Scripts\pre-commit.exe install
.venv\Scripts\graphify.exe update .

Write-Host "[4/4] Verifying Lean 4..."
Push-Location lean
lake build
Pop-Location

Write-Host "Environment setup complete!"
