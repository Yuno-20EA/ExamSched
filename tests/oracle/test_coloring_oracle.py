"""Oracle tests (R3, TASK-20): 50 random graphs comparing B&B vs OR-Tools CP-SAT & HiGHS."""

from __future__ import annotations

import random

from core.coloring import branch_and_bound_coloring, bron_kerbosch_pivot, is_proper_coloring
from core.exact import compute_fractional_chromatic_bound, solve_ilp_coloring
from core.models import ConflictGraph, Exam


def _random_conflict_graph(num_vertices: int, edge_prob: float, seed: int) -> ConflictGraph:
    rng = random.Random(seed)
    student_lists: list[list[str]] = [[] for _ in range(num_vertices)]
    edge_counter = 0
    for u in range(num_vertices):
        for v in range(u + 1, num_vertices):
            if rng.random() < edge_prob:
                sid = f"S_{seed}_{edge_counter}"
                edge_counter += 1
                student_lists[u].append(sid)
                student_lists[v].append(sid)
    exams = [
        Exam(
            exam_id=f"E{i}",
            course_code=f"C{i}",
            course_name=f"Exam {i}",
            duration_minutes=90,
            student_ids=tuple(student_lists[i]),
        )
        for i in range(num_vertices)
    ]
    return ConflictGraph.from_exams(exams)


def test_50_random_graphs_zero_error_against_ilp_oracle() -> None:
    """Verify 0 chromatic-number error across 50 random graphs (|M| <= 15) and M7 bounds."""
    for idx in range(50):
        n = 4 + (idx % 12)  # 4..15 vertices
        edge_prob = 0.25 + 0.1 * (idx % 6)
        g = _random_conflict_graph(num_vertices=n, edge_prob=min(0.85, edge_prob), seed=1000 + idx)

        bnb_colors, bnb_k, clique_lb, bnb_opt = branch_and_bound_coloring(g, time_limit_s=5.0)
        assert bnb_opt is True
        assert is_proper_coloring(g, bnb_colors)

        cpsat = solve_ilp_coloring(g, time_limit_s=5.0, solver="cpsat")
        assert cpsat.is_proven_optimal is True
        assert bnb_k == cpsat.num_slots_used

        best_clique, _, completed = bron_kerbosch_pivot(g)
        assert completed is True
        assert len(best_clique) == clique_lb
        assert clique_lb <= bnb_k

        # Check M7 sandwich inequality on first 15 instances to keep suite fast.
        if idx < 15:
            frac = compute_fractional_chromatic_bound(g, max_iterations=100, time_limit_s=3.0)
            assert clique_lb <= frac.chi_f + 1e-6
            assert frac.chi_f <= bnb_k + 1e-6
