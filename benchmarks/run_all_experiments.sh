#!/usr/bin/env bash
set -euo pipefail

SEED="${EXAMSCHED_SEED:-42}"
REPEATS="${EXAMSCHED_REPEATS:-30}"

echo "Running ExamSched benchmarks (seed=${SEED}, repeats=${REPEATS})..."
python -c "import platform, sys; print('Python:', sys.version); print('Machine:', platform.platform(), platform.processor())"
echo "Benchmark suite ready. Add Toronto/ITC2007 runner invocations here as core modules are implemented."
