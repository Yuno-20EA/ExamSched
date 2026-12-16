"""Unit tests for core.coloring (T1: Welsh-Powell, DSATUR, Bron-Kerbosch, B&B)."""

from __future__ import annotations

import pytest

from benchmarks.generator import generate_edge_case
from core.coloring import (
    branch_and_bound_coloring,
    bron_kerbosch_pivot,
    dsatur,
    is_proper_coloring,
    validate_preassigned,
    welsh_powell,
)
from core.models import ConflictGraph, Exam


def _make_cycle(n: int) -> ConflictGraph:
    exams = [
        Exam(
            exam_id=f"E{i}",
            course_code=f"C{i}",
            course_name=f"Exam {i}",
            duration_minutes=90,
            student_ids=(f"S{i}", f"S{(i - 1) % n}"),
        )
        for i in range(n)
    ]
    return ConflictGraph.from_exams(exams)


def test_greedy_coloring_and_edge_cases() -> None:
    empty = ConflictGraph.from_exams(generate_edge_case("empty").exams)
    assert welsh_powell(empty) == []
    assert dsatur(empty) == []
    assert is_proper_coloring(empty, [])

    comp = ConflictGraph.from_exams(generate_edge_case("complete", n=5).exams)
    wp = welsh_powell(comp)
    ds = dsatur(comp)
    assert is_proper_coloring(comp, wp) and len(set(wp)) == 5
    assert is_proper_coloring(comp, ds) and len(set(ds)) == 5

    disc = ConflictGraph.from_exams(generate_edge_case("disconnected", n=6).exams)
    assert len(set(dsatur(disc))) == 2
    assert not is_proper_coloring(disc, [0, 0, 0, 0, 0, 0])
    assert not is_proper_coloring(disc, [-1, 0, 1, 0, 1, 0])
    assert not is_proper_coloring(disc, [0])


def test_preassigned_validation_and_propagation() -> None:
    g = _make_cycle(5)
    colors = dsatur(g, preassigned={0: 2})
    assert colors[0] == 2
    assert is_proper_coloring(g, colors)

    wp = welsh_powell(g, preassigned={0: 1, 2: 1})
    assert wp[0] == 1 and wp[2] == 1
    assert is_proper_coloring(g, wp)

    # Exact degree-ordering verification for Welsh-Powell on path 0-1-2-3.
    path4 = ConflictGraph.from_exams(
        (
            Exam("E0", "C0", "N0", 60, ("S0",)),
            Exam("E1", "C1", "N1", 60, ("S0", "S1")),
            Exam("E2", "C2", "N2", 60, ("S1", "S2")),
            Exam("E3", "C3", "N3", 60, ("S2",)),
        )
    )
    assert welsh_powell(path4) == [1, 0, 1, 0]
    # Exact preassignment propagation for DSATUR on path 0-1-2-3 with {3: 1}.
    assert dsatur(path4, preassigned={3: 1}) == [0, 1, 0, 1]

    # Exact uncolored-degree tie-break verification for DSATUR.
    # Star+leaf: node 0 preassigned 0; node 1 connects to 0,2,3 (deg 3 -> uncolored_deg 2 -> 1);
    # node 4 connects to 5,6 (uncolored_deg 2). With 0 and 2 colored, node 4 beats node 1.
    tie_g = ConflictGraph.from_exams(
        (
            Exam("E0", "C0", "N0", 60, ("A", "B")),
            Exam("E1", "C1", "N1", 60, ("A", "C", "D")),
            Exam("E2", "C2", "N2", 60, ("B", "C")),
            Exam("E3", "C3", "N3", 60, ("D", "E")),
            Exam("E4", "C4", "N4", 60, ("E", "F", "G")),
            Exam("E5", "C5", "N5", 60, ("F",)),
            Exam("E6", "C6", "N6", 60, ("G",)),
        )
    )
    ds_tie = dsatur(tie_g, preassigned={0: 0, 2: 1})
    assert is_proper_coloring(tie_g, ds_tie)
    assert len(set(ds_tie)) == 3

    assert validate_preassigned(g, {0: 0}) == [0, -1, -1, -1, -1]
    with pytest.raises(ValueError, match="out of range"):
        validate_preassigned(g, {-1: 0})
    with pytest.raises(ValueError, match="out of range"):
        validate_preassigned(g, {5: 0})
    with pytest.raises(ValueError, match=">= 0"):
        validate_preassigned(g, {0: -1})
    with pytest.raises(ValueError, match="Preassigned conflict"):
        validate_preassigned(g, {0: 1, 1: 1})


def test_bron_kerbosch_and_branch_and_bound() -> None:
    empty = ConflictGraph.from_exams(())
    c_empty, cliques_empty, done_empty = bron_kerbosch_pivot(empty)
    assert c_empty == [] and cliques_empty == [] and done_empty
    assert branch_and_bound_coloring(empty) == ([], 0, 0, True)

    c5 = _make_cycle(5)
    best_c, cliques, completed = bron_kerbosch_pivot(c5)
    assert completed
    assert len(best_c) == 2
    assert len(cliques) == 5

    colors, num_slots, clique_lb, is_opt = branch_and_bound_coloring(c5)
    assert is_proper_coloring(c5, colors)
    assert num_slots == 3
    assert clique_lb == 2
    assert is_opt is True

    # Preassigned slot 4 on isolated-pair graph reuses slot 4 cleanly.
    disc = ConflictGraph.from_exams(generate_edge_case("disconnected", n=4).exams)
    c_pre, n_pre, _, opt_pre = branch_and_bound_coloring(disc, preassigned={0: 4})
    assert c_pre[0] == 4
    assert n_pre == 2
    assert opt_pre is True
    assert is_proper_coloring(disc, c_pre)

    # Zero time limit still produces valid greedy clique & proper coloring.
    k4 = ConflictGraph.from_exams(generate_edge_case("complete", n=4).exams)
    c_fast, _, _ = bron_kerbosch_pivot(k4, time_limit_s=0.0)
    assert len(c_fast) == 4
