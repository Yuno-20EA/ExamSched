"""Unit tests for core.metaheuristic (T4: Kempe chain, Delta Pi, SA)."""

from __future__ import annotations

import pytest

from core.coloring import dsatur, is_proper_coloring
from core.metaheuristic import (
    apply_kempe_swap,
    compute_delta_penalty,
    compute_toronto_penalty,
    count_consecutive_conflicts,
    find_kempe_chain,
    solve_sa_kempe,
    toronto_weight_penalty,
)
from core.models import ConflictGraph, Exam


def _sample_graph() -> ConflictGraph:
    # 5 exams with varied shared student counts.
    exams = [
        Exam("E0", "C0", "N0", 90, ("S1", "S2", "S3")),
        Exam("E1", "C1", "N1", 90, ("S1", "S4")),
        Exam("E2", "C2", "N2", 90, ("S4", "S5")),
        Exam("E3", "C3", "N3", 90, ("S2", "S5", "S6")),
        Exam("E4", "C4", "N4", 90, ("S3", "S6")),
    ]
    return ConflictGraph.from_exams(exams)


def test_kempe_chain_and_exact_delta_pi() -> None:
    assert toronto_weight_penalty(1) == 16
    assert toronto_weight_penalty(5) == 1
    assert toronto_weight_penalty(6) == 0

    g = _sample_graph()
    colors = dsatur(g)
    assert is_proper_coloring(g, colors)

    # Guard cases for find_kempe_chain.
    assert find_kempe_chain(g, colors, 0, colors[0], colors[0]) is None
    assert find_kempe_chain(g, colors, 0, colors[0] + 1, colors[0]) is None
    assert find_kempe_chain(g, colors, 0, colors[0], 4, fixed_nodes=frozenset({0})) is None

    for start in range(g.num_vertices):
        ca = colors[start]
        for cb in range(5):
            if cb == ca:
                continue
            chain = find_kempe_chain(g, colors, start, ca, cb)
            if chain is None:
                continue
            delta = compute_delta_penalty(g, colors, chain, ca, cb)
            before = compute_toronto_penalty(g, colors)
            new_colors = list(colors)
            apply_kempe_swap(new_colors, chain, ca, cb)
            assert is_proper_coloring(g, new_colors)
            after = compute_toronto_penalty(g, new_colors)
            assert delta == pytest.approx(after - before, abs=1e-12)


def test_sa_kempe_determinism_fixed_nodes_and_f6_same_day() -> None:
    empty = ConflictGraph.from_exams(())
    res_empty = solve_sa_kempe(empty, [])
    assert res_empty.num_slots_used == 0 and res_empty.is_proven_optimal

    g = _sample_graph()
    init = dsatur(g, preassigned={0: 0})
    r1 = solve_sa_kempe(
        g,
        init,
        num_slots=6,
        fixed_nodes=frozenset({0}),
        clique_lower_bound=2,
        seed=42,
        max_iterations=800,
        reheat_patience=200,
    )
    r2 = solve_sa_kempe(
        g,
        init,
        num_slots=6,
        fixed_nodes=frozenset({0}),
        clique_lower_bound=2,
        seed=42,
        max_iterations=800,
        reheat_patience=200,
    )
    assert r1.assignment == r2.assignment
    assert r1.toronto_penalty == r2.toronto_penalty
    assert r1.assignment["E0"] == 0
    assert r1.toronto_penalty <= compute_toronto_penalty(g, init) + 1e-12
    assert r1.consecutive_conflicts == count_consecutive_conflicts(
        g, [r1.assignment[eid] for eid in g.exam_ids]
    )

    # F6 same-day forbidden check: force E0 and E2 onto different days (slots_per_day=2).
    init_f6 = [0, 1, 2, 3, 4]
    r_f6 = solve_sa_kempe(
        g,
        init_f6,
        num_slots=6,
        same_day_forbidden={0: frozenset({2}), 2: frozenset({0})},
        slots_per_day=2,
        seed=7,
        max_iterations=300,
    )
    assert r_f6.assignment["E0"] // 2 != r_f6.assignment["E2"] // 2
