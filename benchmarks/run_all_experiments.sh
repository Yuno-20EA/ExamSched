#!/usr/bin/env bash
set -euo pipefail

SEED="${EXAMSCHED_SEED:-42}"
REPEATS="${EXAMSCHED_REPEATS:-30}"
ILP_LIMIT="${EXAMSCHED_ILP_LIMIT:-600}"

echo "=== ExamSched Reproducible Experiments N1-N4 (seed=${SEED}, repeats=${REPEATS}) ==="
python -c "import platform, sys; print('Python:', sys.version.split()[0], '| Machine:', platform.platform(), platform.processor())"

if [ "${EXAMSCHED_DOWNLOAD:-0}" = "1" ]; then
  python -m benchmarks.download_datasets --data-dir data
fi

python -m benchmarks.run_n1_n4 --data-dir data --seed "${SEED}" --repeats "${REPEATS}" --ilp-limit "${ILP_LIMIT}"
python -m benchmarks.profile_and_compare
echo "=== Completed N1-N4 & R8 profiling; outputs in benchmarks/results/ ==="
