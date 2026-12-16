"""Unit tests for core.exact (T5 ILP Coloring & T6 Column Generation chi_f(G))."""

from __future__ import annotations

import pytest

from benchmarks.generator import generate_edge_case
from core.coloring import bron_kerbosch_pivot, is_proper_coloring
from core.exact import (
    compute_fractional_chromatic_bound,
    solve_ilp_coloring,
    solve_mwis_bnb,
)
from core.models import ConflictGraph, Exam


def _make_c5() -> ConflictGraph:
    exams = [
        Exam(f"E{i}", f"C{i}", f"N{i}", 90, (f"S{i}", f"S{(i - 1) % 5}"))
        for i in range(5)
    ]
    return ConflictGraph.from_exams(exams)


def test_ilp_coloring_cpsat_and_highs() -> None:
    empty = ConflictGraph.from_exams(())
    r_empty = solve_ilp_coloring(empty, solver="cpsat")
    assert r_empty.num_slots_used == 0 and r_empty.is_proven_optimal

    c5 = _make_c5()
    for solver_name in ("cpsat", "highs"):
        res = solve_ilp_coloring(c5, solver=solver_name)  # type: ignore[arg-type]
        assert res.num_slots_used == 3
        assert res.is_proven_optimal
        assert res.gap == 0.0
        assert is_proper_coloring(c5, [res.assignment[eid] for eid in c5.exam_ids])

    # Preassigned F2 with ILP.
    res_pre = solve_ilp_coloring(c5, preassigned={0: 2}, solver="cpsat")
    assert res_pre.assignment["E0"] == 2
    assert res_pre.num_slots_used == 3


def test_column_generation_sandwich_inequality_m7() -> None:
    empty = ConflictGraph.from_exams(())
    f_empty = compute_fractional_chromatic_bound(empty)
    assert f_empty.chi_f == 0.0 and f_empty.ceil_chi_f == 0 and f_empty.is_exact

    # C_5: omega = 2, chi_f = 2.5, ceil(chi_f) = 3 = chi(C_5).
    c5 = _make_c5()
    best_clique, _, _ = bron_kerbosch_pivot(c5)
    omega = len(best_clique)
    frac = compute_fractional_chromatic_bound(c5)
    ilp = solve_ilp_coloring(c5, solver="cpsat")

    assert frac.is_exact is True
    assert frac.chi_f == pytest.approx(2.5, abs=1e-6)
    assert frac.ceil_chi_f == 3
    assert omega <= frac.chi_f <= ilp.num_slots_used

    # K_4: omega = 4 = chi_f = chi.
    k4 = ConflictGraph.from_exams(generate_edge_case("complete", n=4).exams)
    frac_k4 = compute_fractional_chromatic_bound(k4)
    assert frac_k4.chi_f == pytest.approx(4.0, abs=1e-6)
    assert frac_k4.ceil_chi_f == 4

    # MWIS edge cases: zero weights & timeout fallback.
    s0, w0, ub0, exact0 = solve_mwis_bnb(c5, [0.0] * 5)
    assert s0 == [] and w0 == 0.0 and ub0 == 0.0 and exact0
    s_to, w_to, ub_to, _ = solve_mwis_bnb(c5, [1.0] * 5, time_limit_s=0.0)
    assert len(s_to) >= 1 and ub_to >= w_to
