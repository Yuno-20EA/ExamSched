"""Unit tests for core.fast_ext (Numba CSR SA) and core.exact.lovasz_theta."""

from __future__ import annotations

import math

import pytest

from benchmarks.generator import generate_edge_case
from core.coloring import bron_kerbosch_pivot, dsatur, is_proper_coloring
from core.exact import (
    compute_fractional_chromatic_bound,
    compute_lovasz_theta_complement,
    solve_ilp_coloring,
)
from core.fast_ext import csr_sa, solve_sa_kempe_fast
from core.metaheuristic import compute_toronto_penalty, count_consecutive_conflicts
from core.models import ConflictGraph, Exam


def _make_c5() -> ConflictGraph:
    exams = [
        Exam(f"E{i}", f"C{i}", f"N{i}", 90, (f"S{i}", f"S{(i - 1) % 5}"))
        for i in range(5)
    ]
    return ConflictGraph.from_exams(exams)


def test_numba_csr_sa_fast_correctness_and_f2_f6() -> None:
    empty = ConflictGraph.from_exams(())
    r_empty = solve_sa_kempe_fast(empty, [])
    assert r_empty.num_slots_used == 0 and r_empty.is_proven_optimal

    c5 = _make_c5()
    init = dsatur(c5, preassigned={0: 0})
    r1 = solve_sa_kempe_fast(
        c5,
        init,
        num_slots=6,
        fixed_nodes=frozenset({0}),
        clique_lower_bound=2,
        seed=42,
        max_iterations=1000,
        reheat_patience=250,
    )
    r2 = solve_sa_kempe_fast(
        c5,
        init,
        num_slots=6,
        fixed_nodes=frozenset({0}),
        clique_lower_bound=2,
        seed=42,
        max_iterations=1000,
        reheat_patience=250,
    )
    assert r1.assignment == r2.assignment
    assert r1.assignment["E0"] == 0
    colors1 = [r1.assignment[eid] for eid in c5.exam_ids]
    assert is_proper_coloring(c5, colors1)
    assert r1.toronto_penalty == pytest.approx(compute_toronto_penalty(c5, colors1), abs=1e-9)
    assert r1.consecutive_conflicts == count_consecutive_conflicts(c5, colors1)

    # F6 same-day forbidden inside Numba kernel.
    r_f6 = solve_sa_kempe_fast(
        c5,
        [0, 1, 2, 3, 4],
        num_slots=6,
        same_day_forbidden={0: frozenset({2}), 2: frozenset({0})},
        slots_per_day=2,
        seed=9,
        max_iterations=400,
    )
    assert r_f6.assignment["E0"] // 2 != r_f6.assignment["E2"] // 2

    # Zero mutable nodes path.
    r_fixed = solve_sa_kempe_fast(
        c5,
        init,
        fixed_nodes=frozenset(range(5)),
        max_iterations=100,
    )
    assert r_fixed.assignment == {c5.exam_ids[i]: init[i] for i in range(5)}


def test_numba_kernel_python_parity(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify Numba compiled kernel matches .py_func execution bit-for-bit."""
    c5 = _make_c5()
    init = [0, 1, 2, 3, 4]
    compiled = solve_sa_kempe_fast(
        c5,
        init,
        num_slots=6,
        fixed_nodes=frozenset({0}),
        same_day_forbidden={1: frozenset({3}), 3: frozenset({1})},
        slots_per_day=2,
        seed=17,
        max_iterations=600,
        reheat_patience=120,
    )
    monkeypatch.setattr(csr_sa, "_sa_kempe_kernel", csr_sa._sa_kempe_kernel.py_func)
    monkeypatch.setattr(csr_sa, "_xorshift64", csr_sa._xorshift64.py_func)
    monkeypatch.setattr(csr_sa, "_toronto_pi", csr_sa._toronto_pi.py_func)
    py_exec = solve_sa_kempe_fast(
        c5,
        init,
        num_slots=6,
        fixed_nodes=frozenset({0}),
        same_day_forbidden={1: frozenset({3}), 3: frozenset({1})},
        slots_per_day=2,
        seed=17,
        max_iterations=600,
        reheat_patience=120,
    )
    assert py_exec.assignment == compiled.assignment
    assert py_exec.toronto_penalty == pytest.approx(compiled.toronto_penalty, abs=1e-12)


def test_lovasz_theta_sandwich_theorem() -> None:
    assert compute_lovasz_theta_complement(ConflictGraph.from_exams(())).theta_complement == 0.0

    zero = ConflictGraph.from_exams(generate_edge_case("zero_students", n=4).exams)
    assert compute_lovasz_theta_complement(zero).theta_complement == 1.0

    k4 = ConflictGraph.from_exams(generate_edge_case("complete", n=4).exams)
    assert compute_lovasz_theta_complement(k4).theta_complement == pytest.approx(4.0, abs=1e-6)

    # Sandwich Theorem on C_5: omega=2 < theta(C_5_bar)=sqrt(5) < chi_f=2.5 < chi=3.
    c5 = _make_c5()
    omega = len(bron_kerbosch_pivot(c5)[0])
    theta_res = compute_lovasz_theta_complement(c5, max_iterations=500)
    frac_res = compute_fractional_chromatic_bound(c5)
    ilp_res = solve_ilp_coloring(c5, solver="cpsat")

    assert theta_res.theta_complement == pytest.approx(math.sqrt(5.0), abs=1e-3)
    assert omega <= theta_res.theta_complement + 1e-4
    assert theta_res.theta_complement <= frac_res.chi_f + 1e-3
    assert frac_res.chi_f <= ilp_res.num_slots_used + 1e-6
