"""Unit tests for N1-N4 benchmark runner (benchmarks/run_n1_n4.py)."""

from __future__ import annotations

from pathlib import Path

from benchmarks.generator import generate_random_instance
from benchmarks.run_n1_n4 import (
    run_n1_toronto,
    run_n2_itc2007,
    run_n3_solver_comparison,
    run_n4_vju_benchmark,
)


def test_n1_n2_n3_n4_runner(tmp_path: Path) -> None:
    tor_dir = tmp_path / "toronto"
    tor_dir.mkdir()
    (tor_dir / "hec-s-92.crs").write_text("0001 2\n0002 2\n", encoding="utf-8")
    (tor_dir / "hec-s-92.stu").write_text("0001 0002\n0001\n0002\n", encoding="utf-8")

    n1 = run_n1_toronto(tmp_path, seed=42, sa_iters=100)
    hec_row = next(r for r in n1 if r["dataset"] == "hec-s-92")
    assert hec_row["status"] == "measured"
    assert hec_row["slots_used"] >= 2

    itc_dir = tmp_path / "itc2007"
    itc_dir.mkdir()
    (itc_dir / "exam_comp_set1.exam").write_text(
        "[Exams:2]\n90, 1, 2\n90, 2, 3\n[Periods:2]\n09:00\n14:00\n[Rooms:1]\n20, 0\n",
        encoding="utf-8",
    )
    n2 = run_n2_itc2007(tmp_path, seed=42, sa_iters=100)
    assert n2[0]["status"] == "measured"
    assert n2[0]["zero_hard_feasible"] is True

    n3 = run_n3_solver_comparison([generate_random_instance(8, 25, seed=42)], time_limit_s=2.0)
    assert len(n3) == 1
    assert n3[0]["clique_lb_omega"] <= n3[0]["fractional_lb_ceil"] <= n3[0]["slots_used_ilp"]

    n4 = run_n4_vju_benchmark(seed=42, repeats=2)
    assert n4["all_feasible"] is True
    assert n4["under_5s"] is True
